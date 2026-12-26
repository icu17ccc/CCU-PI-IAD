import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  calculateBradenTotal,
  calculatePushAreaScore,
  interpretBradenRisk,
} from '../constants/clinicalData';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AuditAction,
  AuditLog,
  PatientWoundInput,
  PatientWoundRecord,
  PushHistoryEntry,
  WoundStatRecord,
} from '../types/clinical';

const WOUNDS_COLLECTION = 'patients_wounds';
const WOUND_STATS_COLLECTION = 'wound_stats';
const AUDIT_COLLECTION = 'audit_logs';

function clampInt(val: number, min: number, max: number): number {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function clampNum(val: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Number(num.toFixed(2))));
}

const utf8Encoder = new TextEncoder();

function truncateUtf8Bytes(str: string, maxBytes: number): string {
  if (utf8Encoder.encode(str).length <= maxBytes) return str;
  let result = '';
  for (const ch of str) {
    const next = result + ch;
    if (utf8Encoder.encode(next).length > maxBytes) break;
    result = next;
  }
  return result;
}

function sanitizeText(val: string, maxBytes: number, fallback = '-'): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return truncateUtf8Bytes(trimmed, maxBytes) || fallback;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function sanitizeWoundPayload(input: PatientWoundInput): PatientWoundInput {
  const hnClean =
    sanitizeText(input.hn, BLUEPRINT_LIMITS.hnBytesMax, 'UNKNOWN').replace(/[^A-Za-z0-9/._-]/g, '') ||
    'UNKNOWN';
  const widthCm = clampNum(input.widthCm, 0, 200);
  const lengthCm = clampNum(input.lengthCm, 0, 200);
  const areaCm2 = clampNum(widthCm * lengthCm, 0, 10000);
  const sizingDisplay = sanitizeText(
    input.sizingDisplay || `${widthCm} x ${lengthCm} cm (${areaCm2} cm²)`,
    BLUEPRINT_LIMITS.sizingDisplayBytesMax
  );

  const bradenDetails = {
    sensory: clampInt(input.bradenDetails.sensory, 1, 4),
    moisture: clampInt(input.bradenDetails.moisture, 1, 4),
    activity: clampInt(input.bradenDetails.activity, 1, 4),
    mobility: clampInt(input.bradenDetails.mobility, 1, 4),
    nutrition: clampInt(input.bradenDetails.nutrition, 1, 4),
    frictionShear: clampInt(input.bradenDetails.frictionShear, 1, 3),
  };
  const bradenScore = calculateBradenTotal(bradenDetails);
  const bradenAdmissionScore = clampInt(input.bradenAdmissionScore || bradenScore, 6, 23);
  const bradenRiskLevel = sanitizeText(
    interpretBradenRisk(bradenScore).label,
    BLUEPRINT_LIMITS.bradenRiskLevelBytesMax
  );

  const lengthWidthScore = clampInt(
    Number.isFinite(input.pushDetails.lengthWidthScore)
      ? input.pushDetails.lengthWidthScore
      : calculatePushAreaScore(areaCm2),
    0,
    10
  );
  const exudateScore = clampInt(input.pushDetails.exudateScore, 0, 3);
  const tissueScore = clampInt(input.pushDetails.tissueScore, 0, 4);
  const pushScore = clampInt(lengthWidthScore + exudateScore + tissueScore, 0, 17);

  const healedDate =
    input.healedDate && BLUEPRINT_LIMITS.datePattern.test(input.healedDate) ? input.healedDate : '';
  const status = healedDate ? 'healed' : input.status === 'healed' && healedDate ? 'healed' : 'active';

  const admitDate = BLUEPRINT_LIMITS.datePattern.test(input.admitDate)
    ? input.admitDate
    : new Date().toISOString().slice(0, 10);
  const woundDiscoveredDate = BLUEPRINT_LIMITS.datePattern.test(input.woundDiscoveredDate)
    ? input.woundDiscoveredDate
    : admitDate;

  const nurseEmployeeId = sanitizeText(
    input.nurseEmployeeId,
    BLUEPRINT_LIMITS.nurseEmployeeIdBytesMax,
    'STAFF'
  );
  const nurseName = sanitizeText(input.nurseName || '', BLUEPRINT_LIMITS.nurseNameBytesMax, '');

  const sanitizedHistory: PushHistoryEntry[] = (
    input.pushHistory && input.pushHistory.length > 0
      ? input.pushHistory
      : [
          {
            date: woundDiscoveredDate,
            widthCm,
            lengthCm,
            areaCm2,
            lengthWidthScore,
            exudateScore,
            tissueScore,
            totalScore: pushScore,
            assessorId: nurseEmployeeId,
            assessorName: nurseName,
            dressingNote: sanitizeText(input.initialCare, BLUEPRINT_LIMITS.dressingNoteBytesMax),
          },
        ]
  )
    .slice(0, BLUEPRINT_LIMITS.pushHistoryMax)
    .map((entry) => {
      const eWidth = clampNum(entry.widthCm, 0, 200);
      const eLength = clampNum(entry.lengthCm, 0, 200);
      const eArea = clampNum(entry.areaCm2 ?? eWidth * eLength, 0, 10000);
      const lw = clampInt(entry.lengthWidthScore, 0, 10);
      const ex = clampInt(entry.exudateScore, 0, 3);
      const ti = clampInt(entry.tissueScore, 0, 4);
      return {
        date: BLUEPRINT_LIMITS.datePattern.test(entry.date) ? entry.date : woundDiscoveredDate,
        widthCm: eWidth,
        lengthCm: eLength,
        areaCm2: eArea,
        lengthWidthScore: lw,
        exudateScore: ex,
        tissueScore: ti,
        totalScore: clampInt(lw + ex + ti, 0, 17),
        assessorId: sanitizeText(
          entry.assessorId,
          BLUEPRINT_LIMITS.nurseEmployeeIdBytesMax,
          nurseEmployeeId
        ),
        assessorName: sanitizeText(entry.assessorName || '', BLUEPRINT_LIMITS.nurseNameBytesMax, ''),
        dressingNote: sanitizeText(
          entry.dressingNote || '-',
          BLUEPRINT_LIMITS.dressingNoteBytesMax,
          '-'
        ),
      };
    });

  return {
    hn: hnClean,
    patientName: sanitizeText(input.patientName, BLUEPRINT_LIMITS.patientNameBytesMax),
    diagnosis: sanitizeText(input.diagnosis, BLUEPRINT_LIMITS.diagnosisBytesMax),
    age: clampInt(input.age, 0, 130),
    gender: input.gender === 'male' || input.gender === 'female' ? input.gender : '',
    admitDate,
    woundDiscoveredDate,
    woundOriginType:
      input.woundOriginType === 'home' || input.woundOriginType === 'care_center'
        ? input.woundOriginType
        : 'hospital',
    woundOriginDetail: sanitizeText(
      input.woundOriginDetail,
      BLUEPRINT_LIMITS.woundOriginDetailBytesMax
    ),
    woundType: sanitizeText(input.woundType, BLUEPRINT_LIMITS.woundTypeBytesMax),
    anatomicalSite: sanitizeText(input.anatomicalSite, BLUEPRINT_LIMITS.anatomicalSiteBytesMax),
    widthCm,
    lengthCm,
    areaCm2,
    sizingDisplay,
    grading: sanitizeText(input.grading, BLUEPRINT_LIMITS.gradingBytesMax),
    bradenAdmissionScore,
    bradenScore,
    bradenRiskLevel,
    bradenDetails,
    pushScore,
    pushDetails: {
      lengthWidthScore,
      exudateScore,
      tissueScore,
      areaCm2,
    },
    pushHistory: sanitizedHistory,
    initialCare: sanitizeText(input.initialCare, BLUEPRINT_LIMITS.initialCareBytesMax),
    healedDate,
    status,
    nurseEmployeeId,
    nurseName,
  };
}

export function subscribeWoundRecords(
  isAdminAuthorized: boolean,
  onData: (records: PatientWoundRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!user || !isAdminAuthorized || !user.emailVerified) {
    onData([]);
    return () => {};
  }

  const colRef = collection(db, WOUNDS_COLLECTION);
  const q = query(colRef, orderBy('woundDiscoveredDate', 'desc'), limit(1000));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PatientWoundRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PatientWoundRecord, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, WOUNDS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeWoundStats(
  onData: (stats: WoundStatRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!user) {
    onData([]);
    return () => {};
  }

  const colRef = collection(db, WOUND_STATS_COLLECTION);
  const q = query(colRef, orderBy('woundDiscoveredDate', 'desc'), limit(1000));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: WoundStatRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WoundStatRecord, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, WOUND_STATS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function syncMissingWoundStats(
  records: PatientWoundRecord[],
  existingStats: WoundStatRecord[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || records.length === 0) return;

  const statMap = new Map(existingStats.map((s) => [s.id, s]));
  const toCreate: PatientWoundRecord[] = [];
  const toUpdate: PatientWoundRecord[] = [];

  for (const rec of records) {
    const existing = statMap.get(rec.id);
    if (!existing) {
      toCreate.push(rec);
    } else if (
      existing.woundDiscoveredDate !== rec.woundDiscoveredDate ||
      existing.healedDate !== (rec.healedDate || '') ||
      existing.status !== rec.status ||
      existing.woundOriginType !== rec.woundOriginType ||
      existing.bradenScore !== rec.bradenScore ||
      existing.pushScore !== rec.pushScore ||
      existing.grading !== rec.grading ||
      existing.anatomicalSite !== rec.anatomicalSite
    ) {
      toUpdate.push(rec);
    }
  }

  if (toCreate.length === 0 && toUpdate.length === 0) return;

  const chunkSize = 400;
  for (let i = 0; i < toCreate.length; i += chunkSize) {
    const chunk = toCreate.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((rec) => {
      batch.set(doc(db, WOUND_STATS_COLLECTION, rec.id), {
        woundDiscoveredDate: rec.woundDiscoveredDate,
        healedDate: rec.healedDate || '',
        status: rec.status,
        woundOriginType: rec.woundOriginType,
        bradenScore: rec.bradenScore,
        pushScore: rec.pushScore,
        grading: rec.grading,
        anatomicalSite: rec.anatomicalSite,
        createdByUid: rec.createdByUid || user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  for (let i = 0; i < toUpdate.length; i += chunkSize) {
    const chunk = toUpdate.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((rec) => {
      batch.update(doc(db, WOUND_STATS_COLLECTION, rec.id), {
        woundDiscoveredDate: rec.woundDiscoveredDate,
        healedDate: rec.healedDate || '',
        status: rec.status,
        woundOriginType: rec.woundOriginType,
        bradenScore: rec.bradenScore,
        pushScore: rec.pushScore,
        grading: rec.grading,
        anatomicalSite: rec.anatomicalSite,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
}

export function subscribeAuditLogs(
  isAdminAuthorized: boolean,
  onData: (logs: AuditLog[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!user || !isAdminAuthorized || !user.emailVerified) {
    onData([]);
    return () => {};
  }

  const colRef = collection(db, AUDIT_COLLECTION);
  const q = query(colRef, orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AuditLog[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLog, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, AUDIT_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function logAuditEvent(params: {
  action: AuditAction;
  actorRole: 'nurse' | 'admin';
  actorEmployeeId: string;
  recordId: string;
  hn: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = makeDocId('log');
  const path = `${AUDIT_COLLECTION}/${logId}`;
  try {
    await setDoc(doc(db, AUDIT_COLLECTION, logId), {
      action: params.action,
      actorRole: params.actorRole,
      actorEmployeeId: sanitizeText(
        params.actorEmployeeId,
        BLUEPRINT_LIMITS.auditActorEmployeeIdBytesMax,
        'STAFF'
      ),
      recordId: sanitizeText(params.recordId, 128, '-'),
      hn: sanitizeText(params.hn, BLUEPRINT_LIMITS.hnBytesMax, '-'),
      summary: sanitizeText(params.summary, BLUEPRINT_LIMITS.auditSummaryBytesMax, '-'),
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createWoundRecord(
  input: PatientWoundInput,
  actorRole: 'nurse' | 'admin'
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Firebase ก่อนบันทึกข้อมูล');
  }
  const clean = sanitizeWoundPayload(input);
  const recordId = makeDocId('pw');
  const path = `${WOUNDS_COLLECTION}/${recordId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, WOUNDS_COLLECTION, recordId), {
      ...clean,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, WOUND_STATS_COLLECTION, recordId), {
      woundDiscoveredDate: clean.woundDiscoveredDate,
      healedDate: clean.healedDate,
      status: clean.status,
      woundOriginType: clean.woundOriginType,
      bradenScore: clean.bradenScore,
      pushScore: clean.pushScore,
      grading: clean.grading,
      anatomicalSite: clean.anatomicalSite,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logAuditEvent({
      action: 'CREATE_RECORD',
      actorRole,
      actorEmployeeId: clean.nurseEmployeeId,
      recordId,
      hn: clean.hn,
      summary: `บันทึกข้อมูลแผลกดทับ HN ${clean.hn} (${clean.anatomicalSite}, ${clean.grading}, Braden ${clean.bradenScore}, PUSH ${clean.pushScore})`,
    });
    return recordId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, {
      keysCount: Object.keys(clean).length + 3,
      hnBytes: utf8Encoder.encode(clean.hn).length,
      patientNameBytes: utf8Encoder.encode(clean.patientName).length,
      diagnosisBytes: utf8Encoder.encode(clean.diagnosis).length,
      age: clean.age,
      ageIsInt: Number.isInteger(clean.age),
      admitDate: clean.admitDate,
      woundDiscoveredDate: clean.woundDiscoveredDate,
      woundOriginType: clean.woundOriginType,
      woundOriginDetailBytes: utf8Encoder.encode(clean.woundOriginDetail).length,
      woundTypeBytes: utf8Encoder.encode(clean.woundType).length,
      anatomicalSiteBytes: utf8Encoder.encode(clean.anatomicalSite).length,
      widthCm: clean.widthCm,
      lengthCm: clean.lengthCm,
      areaCm2: clean.areaCm2,
      sizingDisplayBytes: utf8Encoder.encode(clean.sizingDisplay).length,
      gradingBytes: utf8Encoder.encode(clean.grading).length,
      bradenAdmissionScore: clean.bradenAdmissionScore,
      bradenScore: clean.bradenScore,
      bradenRiskLevelBytes: utf8Encoder.encode(clean.bradenRiskLevel).length,
      bradenDetails: clean.bradenDetails,
      pushScore: clean.pushScore,
      pushDetails: clean.pushDetails,
      historyLen: clean.pushHistory.length,
      h0Date: clean.pushHistory[0]?.date,
      h0Scores: clean.pushHistory[0]
        ? [
            clean.pushHistory[0].lengthWidthScore,
            clean.pushHistory[0].exudateScore,
            clean.pushHistory[0].tissueScore,
            clean.pushHistory[0].totalScore,
          ]
        : null,
      h0NoteBytes: clean.pushHistory[0]?.dressingNote
        ? utf8Encoder.encode(clean.pushHistory[0].dressingNote).length
        : 0,
      initialCareBytes: utf8Encoder.encode(clean.initialCare).length,
      healedDate: clean.healedDate,
      status: clean.status,
      nurseIdBytes: utf8Encoder.encode(clean.nurseEmployeeId).length,
      nurseNameBytes: utf8Encoder.encode(clean.nurseName).length,
      uidLen: user.uid.length,
    });
  }
}

export async function updateWoundRecord(
  recordId: string,
  input: PatientWoundInput,
  actorRole: 'nurse' | 'admin',
  actorEmployeeId: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Firebase ก่อนแก้ไขข้อมูล');
  }
  const clean = sanitizeWoundPayload(input);
  const path = `${WOUNDS_COLLECTION}/${recordId}`;

  try {
    const statRef = doc(db, WOUND_STATS_COLLECTION, recordId);
    const statSnap = await getDoc(statRef);
    const batch = writeBatch(db);
    batch.update(doc(db, WOUNDS_COLLECTION, recordId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    const statFields = {
      woundDiscoveredDate: clean.woundDiscoveredDate,
      healedDate: clean.healedDate,
      status: clean.status,
      woundOriginType: clean.woundOriginType,
      bradenScore: clean.bradenScore,
      pushScore: clean.pushScore,
      grading: clean.grading,
      anatomicalSite: clean.anatomicalSite,
      updatedAt: serverTimestamp(),
    };
    if (statSnap.exists()) {
      batch.update(statRef, statFields);
    } else {
      batch.set(statRef, {
        ...statFields,
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await logAuditEvent({
      action: clean.status === 'healed' ? 'MARK_HEALED' : 'UPDATE_RECORD',
      actorRole,
      actorEmployeeId,
      recordId,
      hn: clean.hn,
      summary:
        clean.status === 'healed'
          ? `อัปเดตสถานะแผลหายแล้ว HN ${clean.hn} วันที่ ${clean.healedDate}`
          : `แก้ไขข้อมูลแผล HN ${clean.hn} (Braden ${clean.bradenScore}, PUSH ${clean.pushScore})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addPushFollowUp(
  record: PatientWoundRecord,
  entry: PushHistoryEntry,
  actorRole: 'nurse' | 'admin'
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Firebase ก่อนบันทึกการประเมินซ้ำ');
  }

  const widthCm = clampNum(entry.widthCm, 0, 200);
  const lengthCm = clampNum(entry.lengthCm, 0, 200);
  const areaCm2 = clampNum(widthCm * lengthCm, 0, 10000);
  const lengthWidthScore = clampInt(entry.lengthWidthScore, 0, 10);
  const exudateScore = clampInt(entry.exudateScore, 0, 3);
  const tissueScore = clampInt(entry.tissueScore, 0, 4);
  const totalScore = clampInt(lengthWidthScore + exudateScore + tissueScore, 0, 17);

  const normalizedEntry: PushHistoryEntry = {
    date: BLUEPRINT_LIMITS.datePattern.test(entry.date)
      ? entry.date
      : new Date().toISOString().slice(0, 10),
    widthCm,
    lengthCm,
    areaCm2,
    lengthWidthScore,
    exudateScore,
    tissueScore,
    totalScore,
    assessorId: sanitizeText(
      entry.assessorId,
      BLUEPRINT_LIMITS.nurseEmployeeIdBytesMax,
      'STAFF'
    ),
    assessorName: sanitizeText(entry.assessorName || '', BLUEPRINT_LIMITS.nurseNameBytesMax, ''),
    dressingNote: sanitizeText(entry.dressingNote || '-', BLUEPRINT_LIMITS.dressingNoteBytesMax, '-'),
  };

  const nextHistory = [...(record.pushHistory || []), normalizedEntry].slice(
    -BLUEPRINT_LIMITS.pushHistoryMax
  );
  const isClosed = tissueScore === 0 && totalScore === 0;
  const healedDate = isClosed ? normalizedEntry.date : record.healedDate || '';
  const status = healedDate ? 'healed' : record.status;

  const path = `${WOUNDS_COLLECTION}/${record.id}`;
  try {
    const statRef = doc(db, WOUND_STATS_COLLECTION, record.id);
    const statSnap = await getDoc(statRef);
    const batch = writeBatch(db);
    batch.update(doc(db, WOUNDS_COLLECTION, record.id), {
      widthCm,
      lengthCm,
      areaCm2,
      sizingDisplay: sanitizeText(
        `${widthCm} x ${lengthCm} cm (${areaCm2} cm²)`,
        BLUEPRINT_LIMITS.sizingDisplayBytesMax
      ),
      pushScore: totalScore,
      pushDetails: {
        lengthWidthScore,
        exudateScore,
        tissueScore,
        areaCm2,
      },
      pushHistory: nextHistory,
      healedDate,
      status,
      updatedAt: serverTimestamp(),
    });
    if (statSnap.exists()) {
      batch.update(statRef, {
        pushScore: totalScore,
        healedDate,
        status,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(statRef, {
        woundDiscoveredDate: record.woundDiscoveredDate,
        healedDate,
        status,
        woundOriginType: record.woundOriginType,
        bradenScore: record.bradenScore,
        pushScore: totalScore,
        grading: record.grading,
        anatomicalSite: record.anatomicalSite,
        createdByUid: record.createdByUid || user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await logAuditEvent({
      action: isClosed ? 'MARK_HEALED' : 'ADD_PUSH_FOLLOWUP',
      actorRole,
      actorEmployeeId: normalizedEntry.assessorId,
      recordId: record.id,
      hn: record.hn,
      summary: `ประเมินซ้ำ PUSH Tool 3.0 HN ${record.hn} วันที่ ${normalizedEntry.date}: คะแนนรวม ${totalScore}/17`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWoundRecord(
  record: PatientWoundRecord,
  actorRole: 'nurse' | 'admin',
  actorEmployeeId: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Firebase ก่อนลบข้อมูล');
  }
  const path = `${WOUNDS_COLLECTION}/${record.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, WOUNDS_COLLECTION, record.id));
    batch.delete(doc(db, WOUND_STATS_COLLECTION, record.id));
    await batch.commit();

    await logAuditEvent({
      action: 'DELETE_RECORD',
      actorRole,
      actorEmployeeId,
      recordId: record.id,
      hn: record.hn,
      summary: `ลบรายการทะเบียนแผล HN ${record.hn} (${record.anatomicalSite})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllWoundRecords(
  records: PatientWoundRecord[],
  actorRole: 'nurse' | 'admin',
  actorEmployeeId: string
): Promise<number> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Firebase ก่อนลบข้อมูล');
  }
  if (records.length === 0) return 0;

  let deletedCount = 0;
  const chunkSize = 200;
  try {
    for (let i = 0; i < records.length; i += chunkSize) {
      const chunk = records.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((rec) => {
        batch.delete(doc(db, WOUNDS_COLLECTION, rec.id));
        batch.delete(doc(db, WOUND_STATS_COLLECTION, rec.id));
      });
      await batch.commit();
      deletedCount += chunk.length;
    }

    await logAuditEvent({
      action: 'DELETE_RECORD',
      actorRole,
      actorEmployeeId,
      recordId: 'BULK_CLEAR',
      hn: '-',
      summary: `ล้างข้อมูลทะเบียนแผลเดิมทั้งหมดจำนวน ${deletedCount} รายการ`,
    });
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, WOUNDS_COLLECTION);
  }
}
