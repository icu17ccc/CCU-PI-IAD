import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Save, X } from 'lucide-react';
import {
  ANATOMICAL_SITE_OPTIONS,
  BLUEPRINT_LIMITS,
  BRADEN_CRITERIA,
  BRADEN_SCHEDULE_NOTES,
  calculateBradenTotal,
  calculatePushAreaScore,
  IAD_GRADING_OPTIONS,
  interpretBradenRisk,
  PI_GRADING_OPTIONS,
  PREVENTION_BUNDLE_OPTIONS,
  PUSH_AREA_SCALE,
  PUSH_EXUDATE_OPTIONS,
  PUSH_TISSUE_OPTIONS,
  WOUND_MANAGEMENT_OPTIONS,
  WOUND_ORIGIN_LABELS,
  WOUND_TYPE_IAD,
  WOUND_TYPE_OPTIONS,
  WOUND_TYPE_PI,
  type CareChecklistItem,
} from '../constants/clinicalData';
import type {
  BradenDetails,
  PatientGender,
  PatientWoundInput,
  PatientWoundRecord,
  StaffSession,
  WoundOriginType,
} from '../types/clinical';

interface AssessmentFormModalProps {
  isOpen: boolean;
  editingRecord: PatientWoundRecord | null;
  session: StaffSession;
  onClose: () => void;
  onSave: (payload: PatientWoundInput, editingId?: string) => Promise<void>;
}

type NullableBradenDetails = Record<keyof BradenDetails, number | null>;

const EMPTY_BRADEN: NullableBradenDetails = {
  sensory: null,
  moisture: null,
  activity: null,
  mobility: null,
  nutrition: null,
  frictionShear: null,
};

function parseWoundTypesFromRecord(rawValue: string | undefined): string[] {
  if (!rawValue || !rawValue.trim()) return [];
  const lower = rawValue.toLowerCase();
  const result: string[] = [];
  if (lower.includes('pressure') || lower.includes('(pi)') || lower.includes('แผลกดทับ')) {
    result.push(WOUND_TYPE_PI);
  }
  if (lower.includes('incontinence') || lower.includes('iad')) {
    result.push(WOUND_TYPE_IAD);
  }
  return result;
}

function parseGradingsFromRecord(
  rawGrading: string | undefined,
  woundTypes: string[]
): { piGrading: string; iadGrading: string } {
  const raw = (rawGrading || '').trim();
  let piGrading = '';
  let iadGrading = '';

  if (raw) {
    if (raw.includes('DTPI') || raw.includes('Deep Tissue Injury')) {
      piGrading = 'Deep Tissue Injury / DTI';
    } else {
      const piMatch = PI_GRADING_OPTIONS.find((opt) => raw.includes(opt.value));
      if (piMatch) piGrading = piMatch.value;
    }

    const iadMatch = IAD_GRADING_OPTIONS.find((opt) => raw.includes(opt.value));
    if (iadMatch) iadGrading = iadMatch.value;

    // Fallback for legacy single PI record labels like "Mucosal Membrane PI"
    if (!piGrading && !iadGrading && woundTypes.includes(WOUND_TYPE_PI)) {
      piGrading = PI_GRADING_OPTIONS[0].value;
    }
  }

  return { piGrading, iadGrading };
}

function parseMultiSelection(
  rawValue: string | undefined,
  knownOptions: string[]
): { selected: string[]; otherText: string } {
  if (!rawValue || !rawValue.trim()) {
    return { selected: [], otherText: '' };
  }
  const parts = rawValue
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const selected: string[] = [];
  const otherParts: string[] = [];

  parts.forEach((part) => {
    if (knownOptions.includes(part) && part !== 'อื่นๆ') {
      if (!selected.includes(part)) selected.push(part);
    } else if (part.startsWith('อื่นๆ:')) {
      if (!selected.includes('อื่นๆ')) selected.push('อื่นๆ');
      const custom = part.slice('อื่นๆ:'.length).trim();
      if (custom) otherParts.push(custom);
    } else if (part === 'อื่นๆ') {
      if (!selected.includes('อื่นๆ')) selected.push('อื่นๆ');
    } else {
      if (!selected.includes('อื่นๆ')) selected.push('อื่นๆ');
      otherParts.push(part);
    }
  });

  return { selected, otherText: otherParts.join(', ') };
}

function serializeMultiSelection(selected: string[], otherText: string): string {
  return selected
    .map((item) => {
      if (item === 'อื่นๆ') {
        const cleanOther = otherText.trim();
        return cleanOther ? `อื่นๆ: ${cleanOther}` : 'อื่นๆ';
      }
      return item;
    })
    .join(', ');
}

function parseSitesByType(
  rawSite: string | undefined,
  woundTypes: string[]
): {
  piSites: string[];
  piOtherSiteText: string;
  iadSites: string[];
  iadOtherSiteText: string;
} {
  const raw = (rawSite || '').trim();
  const hasPI = woundTypes.includes(WOUND_TYPE_PI);
  const hasIAD = woundTypes.includes(WOUND_TYPE_IAD);

  if (raw.includes('|') || /^(PI|IAD):/i.test(raw)) {
    let piParsed = { selected: [] as string[], otherText: '' };
    let iadParsed = { selected: [] as string[], otherText: '' };

    raw.split('|').forEach((part) => {
      const trimmed = part.trim();
      if (/^PI:/i.test(trimmed)) {
        piParsed = parseMultiSelection(trimmed.replace(/^PI:\s*/i, ''), ANATOMICAL_SITE_OPTIONS);
      } else if (/^IAD:/i.test(trimmed)) {
        iadParsed = parseMultiSelection(trimmed.replace(/^IAD:\s*/i, ''), ANATOMICAL_SITE_OPTIONS);
      }
    });

    return {
      piSites: piParsed.selected,
      piOtherSiteText: piParsed.otherText,
      iadSites: iadParsed.selected,
      iadOtherSiteText: iadParsed.otherText,
    };
  }

  const legacyParsed = parseMultiSelection(raw, ANATOMICAL_SITE_OPTIONS);
  return {
    piSites: hasPI ? legacyParsed.selected : [],
    piOtherSiteText: hasPI ? legacyParsed.otherText : '',
    iadSites: hasIAD ? legacyParsed.selected : [],
    iadOtherSiteText: hasIAD ? legacyParsed.otherText : '',
  };
}

function parseSizesByType(
  rawSizing: string | undefined,
  fallbackWidth: number,
  fallbackLength: number,
  woundTypes: string[]
): {
  piWidthCm: string;
  piLengthCm: string;
  iadWidthCm: string;
  iadLengthCm: string;
} {
  const raw = (rawSizing || '').trim();
  const hasPI = woundTypes.includes(WOUND_TYPE_PI);
  const hasIAD = woundTypes.includes(WOUND_TYPE_IAD);

  if (raw.includes('|') || /\b(PI|IAD):/i.test(raw)) {
    const piMatch = raw.match(/\bPI:\s*([\d.]+)\s*x\s*([\d.]+)/i);
    const iadMatch = raw.match(/\bIAD:\s*([\d.]+)\s*x\s*([\d.]+)/i);
    return {
      piWidthCm: piMatch ? piMatch[1] : hasPI ? String(fallbackWidth) : '',
      piLengthCm: piMatch ? piMatch[2] : hasPI ? String(fallbackLength) : '',
      iadWidthCm: iadMatch ? iadMatch[1] : hasIAD ? String(fallbackWidth) : '',
      iadLengthCm: iadMatch ? iadMatch[2] : hasIAD ? String(fallbackLength) : '',
    };
  }

  return {
    piWidthCm: hasPI ? String(fallbackWidth) : '',
    piLengthCm: hasPI ? String(fallbackLength) : '',
    iadWidthCm: hasIAD ? String(fallbackWidth) : '',
    iadLengthCm: hasIAD ? String(fallbackLength) : '',
  };
}

function getAllChecklistEntries(items: CareChecklistItem[]): { id: string; text: string }[] {
  const flat: { id: string; text: string }[] = [];
  items.forEach((item) => {
    if (item.subItems && item.subItems.length > 0) {
      item.subItems.forEach((sub) => flat.push({ id: sub.id, text: sub.text }));
    } else {
      flat.push({ id: item.id, text: item.text });
    }
  });
  return flat;
}

const ALL_PREVENTION_ENTRIES = getAllChecklistEntries(PREVENTION_BUNDLE_OPTIONS);
const ALL_MANAGEMENT_ENTRIES = getAllChecklistEntries(WOUND_MANAGEMENT_OPTIONS);

function formatCareChecklistText(
  preventionIds: string[],
  managementIds: string[]
): string {
  const lines: string[] = [];
  const prevTexts = ALL_PREVENTION_ENTRIES.filter((e) => preventionIds.includes(e.id)).map(
    (e) => `- ${e.text}`
  );
  if (prevTexts.length > 0) {
    lines.push('Prevention Bundle:');
    lines.push(...prevTexts);
  }
  const mgmtTexts = ALL_MANAGEMENT_ENTRIES.filter((e) => managementIds.includes(e.id)).map(
    (e) => `- ${e.text}`
  );
  if (mgmtTexts.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('Wound Management:');
    lines.push(...mgmtTexts);
  }
  return lines.join('\n');
}

export const AssessmentFormModal: React.FC<AssessmentFormModalProps> = ({
  isOpen,
  editingRecord,
  session,
  onClose,
  onSave,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [hn, setHn] = useState('');
  const [patientName, setPatientName] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [age, setAge] = useState<string>('');
  const [gender, setGender] = useState<PatientGender>('');
  const [admitDate, setAdmitDate] = useState(todayIso);
  const [woundDiscoveredDate, setWoundDiscoveredDate] = useState(todayIso);
  const [woundOriginType, setWoundOriginType] = useState<WoundOriginType>('hospital');
  const [woundOriginDetail, setWoundOriginDetail] = useState('');
  const [selectedWoundTypes, setSelectedWoundTypes] = useState<string[]>([]);
  const [piSites, setPiSites] = useState<string[]>([]);
  const [piOtherSiteText, setPiOtherSiteText] = useState('');
  const [piGrading, setPiGrading] = useState<string>('');
  const [piWidthCm, setPiWidthCm] = useState<string>('');
  const [piLengthCm, setPiLengthCm] = useState<string>('');

  const [iadSites, setIadSites] = useState<string[]>([]);
  const [iadOtherSiteText, setIadOtherSiteText] = useState('');
  const [iadGrading, setIadGrading] = useState<string>('');
  const [iadWidthCm, setIadWidthCm] = useState<string>('');
  const [iadLengthCm, setIadLengthCm] = useState<string>('');

  const [bradenDetails, setBradenDetails] = useState<NullableBradenDetails>(EMPTY_BRADEN);
  const [bradenAdmissionScore, setBradenAdmissionScore] = useState<string>('');

  const [exudateScore, setExudateScore] = useState<number | null>(null);
  const [tissueScore, setTissueScore] = useState<number | null>(null);
  const [manualAreaScoreOverride, setManualAreaScoreOverride] = useState<number | null>(null);

  const [selectedPreventionIds, setSelectedPreventionIds] = useState<string[]>([]);
  const [selectedManagementIds, setSelectedManagementIds] = useState<string[]>([]);
  const [initialCare, setInitialCare] = useState('');
  const [healedDate, setHealedDate] = useState('');
  const [nurseEmployeeId, setNurseEmployeeId] = useState(session.employeeId);
  const [nurseName, setNurseName] = useState(session.displayName);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingRecord) {
      const parsedTypes = parseWoundTypesFromRecord(editingRecord.woundType);
      const parsedSites = parseSitesByType(editingRecord.anatomicalSite, parsedTypes);
      const parsedSizes = parseSizesByType(
        editingRecord.sizingDisplay,
        editingRecord.widthCm,
        editingRecord.lengthCm,
        parsedTypes
      );
      const parsedGrades = parseGradingsFromRecord(editingRecord.grading, parsedTypes);
      const existingCareText = editingRecord.initialCare || '';

      setHn(editingRecord.hn);
      setPatientName(editingRecord.patientName);
      setDiagnosis(editingRecord.diagnosis);
      setAge(
        editingRecord.age !== undefined && editingRecord.age !== null
          ? String(editingRecord.age)
          : ''
      );
      setGender(
        editingRecord.gender === 'male' || editingRecord.gender === 'female'
          ? editingRecord.gender
          : ''
      );
      setAdmitDate(editingRecord.admitDate);
      setWoundDiscoveredDate(editingRecord.woundDiscoveredDate);
      setWoundOriginType(editingRecord.woundOriginType);
      setWoundOriginDetail(editingRecord.woundOriginDetail || '');
      setSelectedWoundTypes(parsedTypes);
      setPiSites(parsedSites.piSites);
      setPiOtherSiteText(parsedSites.piOtherSiteText);
      setPiGrading(parsedGrades.piGrading);
      setPiWidthCm(parsedSizes.piWidthCm);
      setPiLengthCm(parsedSizes.piLengthCm);
      setIadSites(parsedSites.iadSites);
      setIadOtherSiteText(parsedSites.iadOtherSiteText);
      setIadGrading(parsedGrades.iadGrading);
      setIadWidthCm(parsedSizes.iadWidthCm);
      setIadLengthCm(parsedSizes.iadLengthCm);
      setBradenDetails(editingRecord.bradenDetails);
      setBradenAdmissionScore(String(editingRecord.bradenAdmissionScore));
      setExudateScore(editingRecord.pushDetails.exudateScore);
      setTissueScore(editingRecord.pushDetails.tissueScore);
      setManualAreaScoreOverride(editingRecord.pushDetails.lengthWidthScore);
      setSelectedPreventionIds(
        ALL_PREVENTION_ENTRIES.filter((entry) => existingCareText.includes(entry.text)).map(
          (e) => e.id
        )
      );
      setSelectedManagementIds(
        ALL_MANAGEMENT_ENTRIES.filter((entry) => existingCareText.includes(entry.text)).map(
          (e) => e.id
        )
      );
      setInitialCare(existingCareText);
      setHealedDate(editingRecord.healedDate || '');
      setNurseEmployeeId(editingRecord.nurseEmployeeId);
      setNurseName(editingRecord.nurseName || '');
    } else {
      setHn('');
      setPatientName('');
      setDiagnosis('');
      setAge('');
      setGender('');
      setAdmitDate(todayIso);
      setWoundDiscoveredDate(todayIso);
      setWoundOriginType('hospital');
      setWoundOriginDetail('');
      setSelectedWoundTypes([]);
      setPiSites([]);
      setPiOtherSiteText('');
      setPiGrading('');
      setPiWidthCm('');
      setPiLengthCm('');
      setIadSites([]);
      setIadOtherSiteText('');
      setIadGrading('');
      setIadWidthCm('');
      setIadLengthCm('');
      setBradenDetails(EMPTY_BRADEN);
      setBradenAdmissionScore('');
      setExudateScore(null);
      setTissueScore(null);
      setManualAreaScoreOverride(null);
      setSelectedPreventionIds([]);
      setSelectedManagementIds([]);
      setInitialCare('');
      setHealedDate('');
      setNurseEmployeeId(session.employeeId);
      setNurseName(session.displayName);
    }
  }, [isOpen, editingRecord, session, todayIso]);

  const hasPI = selectedWoundTypes.includes(WOUND_TYPE_PI);
  const hasIAD = selectedWoundTypes.includes(WOUND_TYPE_IAD);

  const hasPiSize = useMemo(() => {
    const w = parseFloat(piWidthCm);
    const l = parseFloat(piLengthCm);
    return piWidthCm.trim() !== '' && piLengthCm.trim() !== '' && Number.isFinite(w) && Number.isFinite(l) && w >= 0 && l >= 0;
  }, [piWidthCm, piLengthCm]);

  const hasIadSize = useMemo(() => {
    const w = parseFloat(iadWidthCm);
    const l = parseFloat(iadLengthCm);
    return iadWidthCm.trim() !== '' && iadLengthCm.trim() !== '' && Number.isFinite(w) && Number.isFinite(l) && w >= 0 && l >= 0;
  }, [iadWidthCm, iadLengthCm]);

  const piNumericWidth = useMemo(() => (hasPiSize ? Math.max(0, parseFloat(piWidthCm)) : 0), [hasPiSize, piWidthCm]);
  const piNumericLength = useMemo(() => (hasPiSize ? Math.max(0, parseFloat(piLengthCm)) : 0), [hasPiSize, piLengthCm]);
  const piAreaCm2 = useMemo(
    () => (hasPiSize ? Number((piNumericWidth * piNumericLength).toFixed(2)) : 0),
    [hasPiSize, piNumericWidth, piNumericLength]
  );

  const iadNumericWidth = useMemo(() => (hasIadSize ? Math.max(0, parseFloat(iadWidthCm)) : 0), [hasIadSize, iadWidthCm]);
  const iadNumericLength = useMemo(() => (hasIadSize ? Math.max(0, parseFloat(iadLengthCm)) : 0), [hasIadSize, iadLengthCm]);
  const iadAreaCm2 = useMemo(
    () => (hasIadSize ? Number((iadNumericWidth * iadNumericLength).toFixed(2)) : 0),
    [hasIadSize, iadNumericWidth, iadNumericLength]
  );

  const hasAnySizeInput = (hasPI && hasPiSize) || (hasIAD && hasIadSize);
  const primaryDimensions = useMemo(() => {
    if (hasPI && hasPiSize && hasIAD && hasIadSize) {
      return piAreaCm2 >= iadAreaCm2
        ? { widthCm: piNumericWidth, lengthCm: piNumericLength, areaCm2: piAreaCm2 }
        : { widthCm: iadNumericWidth, lengthCm: iadNumericLength, areaCm2: iadAreaCm2 };
    }
    if (hasPI && hasPiSize) {
      return { widthCm: piNumericWidth, lengthCm: piNumericLength, areaCm2: piAreaCm2 };
    }
    if (hasIAD && hasIadSize) {
      return { widthCm: iadNumericWidth, lengthCm: iadNumericLength, areaCm2: iadAreaCm2 };
    }
    return { widthCm: 0, lengthCm: 0, areaCm2: 0 };
  }, [hasPI, hasPiSize, hasIAD, hasIadSize, piAreaCm2, iadAreaCm2, piNumericWidth, piNumericLength, iadNumericWidth, iadNumericLength]);

  const computedAreaScore = useMemo(
    () => (hasAnySizeInput ? calculatePushAreaScore(primaryDimensions.areaCm2) : null),
    [hasAnySizeInput, primaryDimensions.areaCm2]
  );
  const activeAreaScore =
    manualAreaScoreOverride !== null ? manualAreaScoreOverride : computedAreaScore;
  const isPushComplete =
    activeAreaScore !== null && exudateScore !== null && tissueScore !== null;
  const pushTotal = isPushComplete ? activeAreaScore + exudateScore + tissueScore : null;

  const bradenAnsweredCount = useMemo(
    () => BRADEN_CRITERIA.filter((c) => bradenDetails[c.key] !== null).length,
    [bradenDetails]
  );
  const isBradenComplete = bradenAnsweredCount === BRADEN_CRITERIA.length;
  const bradenTotal = useMemo(
    () => (isBradenComplete ? calculateBradenTotal(bradenDetails as BradenDetails) : null),
    [isBradenComplete, bradenDetails]
  );
  const bradenRisk = useMemo(
    () => (bradenTotal !== null ? interpretBradenRisk(bradenTotal) : null),
    [bradenTotal]
  );

  const combinedGrading = useMemo(() => {
    if (hasPI && hasIAD && piGrading && iadGrading) {
      return `PI: ${piGrading}, IAD: ${iadGrading}`;
    }
    if (hasPI && piGrading) return piGrading;
    if (hasIAD && iadGrading) return iadGrading;
    return '';
  }, [hasPI, hasIAD, piGrading, iadGrading]);

  const toggleWoundType = (opt: string) => {
    setSelectedWoundTypes((prev) => {
      const exists = prev.includes(opt);
      const next = exists ? prev.filter((item) => item !== opt) : [...prev, opt];
      if (exists && opt === WOUND_TYPE_PI) {
        setPiSites([]);
        setPiOtherSiteText('');
        setPiGrading('');
        setPiWidthCm('');
        setPiLengthCm('');
        setManualAreaScoreOverride(null);
      }
      if (exists && opt === WOUND_TYPE_IAD) {
        setIadSites([]);
        setIadOtherSiteText('');
        setIadGrading('');
        setIadWidthCm('');
        setIadLengthCm('');
        setManualAreaScoreOverride(null);
      }
      return next;
    });
  };

  const togglePiSite = (site: string) => {
    setPiSites((prev) =>
      prev.includes(site) ? prev.filter((item) => item !== site) : [...prev, site]
    );
  };

  const toggleIadSite = (site: string) => {
    setIadSites((prev) =>
      prev.includes(site) ? prev.filter((item) => item !== site) : [...prev, site]
    );
  };

  const togglePreventionItem = (id: string) => {
    setSelectedPreventionIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      setInitialCare(formatCareChecklistText(next, selectedManagementIds));
      return next;
    });
  };

  const toggleManagementItem = (id: string) => {
    setSelectedManagementIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      setInitialCare(formatCareChecklistText(selectedPreventionIds, next));
      return next;
    });
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const hnClean = hn.trim();
    if (!hnClean || !BLUEPRINT_LIMITS.hnPattern.test(hnClean)) {
      setError('กรุณากรอก HN ให้ถูกต้อง (ตัวอักษรภาษาอังกฤษ ตัวเลข เครื่องหมาย - หรือ / เท่านั้น)');
      return;
    }
    if (!patientName.trim() || !diagnosis.trim()) {
      setError('กรุณากรอกชื่อผู้ป่วยและ Diagnosis ให้ครบถ้วน');
      return;
    }
    const parsedAge = Number(age);
    if (age.trim() === '' || !Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      setError('กรุณากรอกอายุผู้ป่วยให้ถูกต้อง (0-130 ปี)');
      return;
    }
    if (!editingRecord && gender !== 'male' && gender !== 'female') {
      setError('กรุณาเลือกเพศผู้ป่วย (ชาย / หญิง)');
      return;
    }
    if (selectedWoundTypes.length === 0) {
      setError('กรุณาเลือกชนิดของแผลอย่างน้อย 1 ตัวเลือก');
      return;
    }

    if (hasPI) {
      if (piSites.length === 0) {
        setError('กรุณาเลือกตำแหน่งแผลสำหรับ Pressure injury (PI) อย่างน้อย 1 ตำแหน่ง');
        return;
      }
      if (piSites.includes('อื่นๆ') && !piOtherSiteText.trim()) {
        setError('กรุณาระบุรายละเอียดตำแหน่งแผลอื่นๆ ของ Pressure injury (PI)');
        return;
      }
      if (!piGrading) {
        setError('กรุณาเลือกระดับ Grading / Stage สำหรับ Pressure injury (PI)');
        return;
      }
      if (!hasPiSize || piNumericWidth > 200 || piNumericLength > 200) {
        setError('กรุณากรอกขนาดแผล (กว้าง × ยาว) ของ Pressure injury (PI) ให้ถูกต้อง (0-200 cm.)');
        return;
      }
    }

    if (hasIAD) {
      if (iadSites.length === 0) {
        setError('กรุณาเลือกตำแหน่งแผลสำหรับ Incontinence-Associated Dermatitis (IAD) อย่างน้อย 1 ตำแหน่ง');
        return;
      }
      if (iadSites.includes('อื่นๆ') && !iadOtherSiteText.trim()) {
        setError('กรุณาระบุรายละเอียดตำแหน่งแผลอื่นๆ ของ IAD');
        return;
      }
      if (!iadGrading) {
        setError('กรุณาเลือกระดับ Category สำหรับ Incontinence-Associated Dermatitis (IAD)');
        return;
      }
      if (!hasIadSize || iadNumericWidth > 200 || iadNumericLength > 200) {
        setError('กรุณากรอกขนาดแผล (กว้าง × ยาว) ของ IAD ให้ถูกต้อง (0-200 cm.)');
        return;
      }
    }

    if (!isBradenComplete || bradenTotal === null || !bradenRisk) {
      setError(`กรุณาเลือกประเมิน Braden Scale ให้ครบทั้ง 6 ข้อ (เลือกแล้ว ${bradenAnsweredCount}/6 ข้อ)`);
      return;
    }

    if (
      !isPushComplete ||
      activeAreaScore === null ||
      exudateScore === null ||
      tissueScore === null ||
      pushTotal === null
    ) {
      setError('กรุณาเลือกประเมิน PUSH Tool 3.0 ให้ครบทั้ง 3 หัวข้อ (ขนาดพื้นที่, สารคัดหลั่ง, ลักษณะพื้นแผล)');
      return;
    }

    if (!initialCare.trim()) {
      setError('กรุณาเลือกหรือกรอกแนวทางการดูแล/การจัดการแผลเบื้องต้น');
      return;
    }
    if (!nurseEmployeeId.trim()) {
      setError('กรุณาระบุรหัสพนักงานผู้ประเมิน');
      return;
    }

    const admissionScoreNum = Math.min(
      23,
      Math.max(6, parseInt(bradenAdmissionScore, 10) || bradenTotal)
    );
    const piSiteSerialized = serializeMultiSelection(piSites, piOtherSiteText);
    const iadSiteSerialized = serializeMultiSelection(iadSites, iadOtherSiteText);

    const serializedSite =
      hasPI && hasIAD
        ? `PI: ${piSiteSerialized} | IAD: ${iadSiteSerialized}`
        : hasPI
        ? piSiteSerialized
        : iadSiteSerialized;

    const sizingDisplayRaw =
      hasPI && hasIAD
        ? `PI: ${piNumericWidth}x${piNumericLength} (${piAreaCm2} cm²) | IAD: ${iadNumericWidth}x${iadNumericLength} (${iadAreaCm2} cm²)`
        : hasPI
        ? `${piNumericWidth} x ${piNumericLength} cm (${piAreaCm2} cm²)`
        : `${iadNumericWidth} x ${iadNumericLength} cm (${iadAreaCm2} cm²)`;
    const sizingDisplay = sizingDisplayRaw.slice(0, BLUEPRINT_LIMITS.sizingDisplayMax);

    const status = healedDate ? 'healed' : 'active';
    const serializedWoundType = selectedWoundTypes.join(', ');
    const originDetailClean = (
      woundOriginDetail.trim() || WOUND_ORIGIN_LABELS[woundOriginType]
    ).slice(0, BLUEPRINT_LIMITS.woundOriginDetailMax);

    const finalBradenDetails = bradenDetails as BradenDetails;

    const newEntry = {
      date: woundDiscoveredDate,
      widthCm: primaryDimensions.widthCm,
      lengthCm: primaryDimensions.lengthCm,
      areaCm2: primaryDimensions.areaCm2,
      lengthWidthScore: activeAreaScore,
      exudateScore,
      tissueScore,
      totalScore: pushTotal,
      assessorId: nurseEmployeeId.trim(),
      assessorName: nurseName.trim(),
      dressingNote: initialCare.trim().slice(0, BLUEPRINT_LIMITS.dressingNoteMax),
    };

    const existingHistory = editingRecord?.pushHistory || [];
    const pushHistory = editingRecord ? existingHistory : [newEntry];

    const payload: PatientWoundInput = {
      hn: hnClean,
      patientName: patientName.trim().slice(0, BLUEPRINT_LIMITS.patientNameMax),
      diagnosis: diagnosis.trim().slice(0, BLUEPRINT_LIMITS.diagnosisMax),
      age: Math.min(130, Math.max(0, Math.round(parsedAge))),
      gender,
      admitDate,
      woundDiscoveredDate,
      woundOriginType,
      woundOriginDetail: originDetailClean,
      woundType: serializedWoundType.slice(0, BLUEPRINT_LIMITS.woundTypeMax),
      anatomicalSite: serializedSite.slice(0, BLUEPRINT_LIMITS.anatomicalSiteMax),
      widthCm: primaryDimensions.widthCm,
      lengthCm: primaryDimensions.lengthCm,
      areaCm2: primaryDimensions.areaCm2,
      sizingDisplay,
      grading: combinedGrading,
      bradenAdmissionScore: admissionScoreNum,
      bradenScore: bradenTotal,
      bradenRiskLevel: bradenRisk.label,
      bradenDetails: finalBradenDetails,
      pushScore: pushTotal,
      pushDetails: {
        lengthWidthScore: activeAreaScore,
        exudateScore,
        tissueScore,
        areaCm2: primaryDimensions.areaCm2,
      },
      pushHistory: pushHistory.length > 0 ? pushHistory : [newEntry],
      initialCare: initialCare.trim().slice(0, BLUEPRINT_LIMITS.initialCareMax),
      healedDate: healedDate || '',
      status,
      nurseEmployeeId: nurseEmployeeId.trim().slice(0, BLUEPRINT_LIMITS.nurseEmployeeIdMax),
      nurseName: nurseName.trim().slice(0, BLUEPRINT_LIMITS.nurseNameMax),
    };

    setSaving(true);
    try {
      await onSave(payload, editingRecord?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลง Firebase ได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2942]/45 backdrop-blur-[1px] flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="bg-white border border-[#DCE4EC] rounded-2xl w-full max-w-5xl my-2 overflow-hidden shadow-lg">
        {/* Sticky Modal Header + Live Score Summary */}
        <div className="px-6 py-4 border-b border-[#DCE4EC] bg-[#F8FAFC] sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0F2942]">
              {editingRecord
                ? `แก้ไขทะเบียนติดตามแผล · HN ${editingRecord.hn}`
                : 'บันทึกผู้ป่วยแผลกดทับรายใหม่ (Braden Scale & PUSH Tool 3.0)'}
            </h2>
            <p className="text-xs text-[#627D98]">
              ทะเบียนติดตามแผล และแผลกดทับในหอผู้ป่วยวิกฤตโรคหัวใจและหลอดเลือด
            </p>
          </div>

          <div className="flex items-center gap-5">
            <div className="hidden sm:flex items-center gap-4 text-xs tabular-nums border-r border-[#DCE4EC] pr-4">
              <div>
                <div className="text-[#627D98]">Braden ล่าสุด</div>
                <div
                  className={`font-mono font-bold text-sm ${
                    !bradenRisk
                      ? 'text-[#627D98]'
                      : bradenRisk.tier === 'very-high' || bradenRisk.tier === 'high'
                      ? 'text-[#B91C1C]'
                      : bradenRisk.tier === 'moderate'
                      ? 'text-[#B45309]'
                      : 'text-[#15803D]'
                  }`}
                >
                  {bradenTotal !== null ? `${bradenTotal}/23` : '-/23'}
                </div>
              </div>
              <div>
                <div className="text-[#627D98]">PUSH 3.0</div>
                <div
                  className={`font-mono font-bold text-sm ${
                    pushTotal !== null ? 'text-[#0E5A6D]' : 'text-[#627D98]'
                  }`}
                >
                  {pushTotal !== null ? `${pushTotal}/17` : '-/17'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#627D98] hover:text-[#102A43] rounded-lg hover:bg-[#EDF2F5] transition-colors"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-8">
          {/* Section 1: Patient & Wound Registry Details */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-[#0F2942] border-b border-[#DCE4EC] pb-2">
              01. ข้อมูลผู้ป่วยและรายละเอียดแผล
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  HN <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={hn}
                  onChange={(e) => setHn(e.target.value)}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
                  placeholder="เช่น 67-001425"
                  maxLength={BLUEPRINT_LIMITS.hnMax}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-5">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  ชื่อผู้ป่วย <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
                  placeholder="ชื่อ-นามสกุล ผู้ป่วย"
                  maxLength={BLUEPRINT_LIMITS.patientNameMax}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  เพศ <span className="text-[#B91C1C]">*</span>
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#EDF2F5] rounded-lg">
                  {(
                    [
                      { id: 'male', label: 'ชาย' },
                      { id: 'female', label: 'หญิง' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(editingRecord && session.role !== 'admin')}
                      onClick={() => setGender(opt.id)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                        gender === opt.id
                          ? 'bg-white text-[#0E5A6D] shadow-xs font-semibold ring-1 ring-[#0E5A6D]/25'
                          : 'text-[#486581] hover:text-[#102A43]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  อายุ (ปี) <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={130}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
                  placeholder="อายุ (ปี)"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-6">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  Diagnosis <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="เช่น Acute STEMI s/p PCI, Cardiogenic Shock"
                  maxLength={BLUEPRINT_LIMITS.diagnosisMax}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  วันที่ Admit <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={admitDate}
                  onChange={(e) => setAdmitDate(e.target.value)}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  วันที่พบแผล <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={woundDiscoveredDate}
                  onChange={(e) => setWoundDiscoveredDate(e.target.value)}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-6">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  สถานที่เกิดแผล <span className="text-[#B91C1C]">*</span>
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#EDF2F5] rounded-lg">
                  {(
                    [
                      { id: 'home', label: 'บ้าน' },
                      { id: 'care_center', label: 'ศูนย์ดูแลผู้ป่วย' },
                      { id: 'hospital', label: 'โรงพยาบาล' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWoundOriginType(opt.id)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        woundOriginType === opt.id
                          ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                          : 'text-[#486581] hover:text-[#102A43]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-6">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  ระบุหน่วยงานที่เกิดแผล
                </label>
                <input
                  type="text"
                  value={woundOriginDetail}
                  onChange={(e) => setWoundOriginDetail(e.target.value)}
                  placeholder="ระบุชื่อหน่วยงาน / สถานที่ (เว้นว่างได้)"
                  maxLength={BLUEPRINT_LIMITS.woundOriginDetailMax}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              {/* Part 1: Choose Wound Type(s) */}
              <div className="sm:col-span-2 lg:col-span-12 rounded-xl border border-[#DCE4EC] bg-[#F8FAFC]/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    ส่วนที่ 1 · ชนิดของแผล (เลือกได้หลายตัวเลือก){' '}
                    <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                    เลือกแล้ว {selectedWoundTypes.length} ชนิด
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {WOUND_TYPE_OPTIONS.map((t) => {
                    const checked = selectedWoundTypes.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleWoundType(t)}
                        className={`px-3.5 py-2.5 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                          checked
                            ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                            : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="leading-snug">{t}</span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#0E5A6D] border-[#0E5A6D] text-white'
                              : 'border-[#CBD5E1] bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Part 2: Separated PI and IAD Wound Site / Grading / Sizing Panels */}
              <div className="sm:col-span-2 lg:col-span-12 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#0F2942]">
                    ส่วนที่ 2 · ตำแหน่งแผล ระดับ (Stage/Category) และขนาดแผลแยกตามชนิด{' '}
                    <span className="text-[#B91C1C]">*</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#627D98]">
                    {selectedWoundTypes.length === 0
                      ? 'รอเลือกชนิดแผล'
                      : `แสดง ${selectedWoundTypes.length} ส่วน`}
                  </span>
                </div>

                {selectedWoundTypes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC]/40 p-5 text-center">
                    <p className="text-xs text-[#627D98]">
                      กรุณาเลือกชนิดของแผลในส่วนที่ 1 ก่อน เพื่อแสดงฟอร์มตำแหน่งแผล ระดับ และขนาดแผลแยกสำหรับ PI และ IAD
                    </p>
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-1 gap-4 ${hasPI && hasIAD ? 'lg:grid-cols-2' : ''}`}
                  >
                    {hasPI && (
                      <div className="rounded-xl border border-[#B8D7DF] bg-[#F8FCFD] p-4 space-y-4">
                        <div className="flex items-center justify-between gap-2 border-b border-[#DCE4EC] pb-2">
                          <div>
                            <h4 className="text-xs font-bold text-[#0B4858]">
                              Pressure injury (PI)
                            </h4>
                            <p className="text-[11px] text-[#627D98]">
                              ระบุตำแหน่ง ระดับ Stage และขนาดแผลกดทับ
                            </p>
                          </div>
                          <span className="text-[11px] font-mono font-semibold text-[#0E5A6D] bg-[#EBF5F7] px-2 py-0.5 rounded">
                            {piGrading || 'ยังไม่เลือกระดับ'}
                          </span>
                        </div>

                        {/* PI Anatomical Site */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-[#0F2942]">
                              1. ตำแหน่งแผล PI (เลือกได้หลายตัวเลือก){' '}
                              <span className="text-[#B91C1C]">*</span>
                            </label>
                            <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                              เลือกแล้ว {piSites.length} ตำแหน่ง
                            </span>
                          </div>
                          <div
                            className={`grid grid-cols-2 gap-1.5 ${
                              hasIAD ? 'sm:grid-cols-2' : 'sm:grid-cols-3 lg:grid-cols-4'
                            }`}
                          >
                            {ANATOMICAL_SITE_OPTIONS.map((site) => {
                              const checked = piSites.includes(site);
                              return (
                                <button
                                  key={`pi-${site}`}
                                  type="button"
                                  onClick={() => togglePiSite(site)}
                                  className={`px-2.5 py-2 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-1.5 ${
                                    checked
                                      ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                                      : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <span className="truncate">{site}</span>
                                  <span
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                      checked
                                        ? 'bg-[#0E5A6D] border-[#0E5A6D] text-white'
                                        : 'border-[#CBD5E1] bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {piSites.includes('อื่นๆ') && (
                            <input
                              type="text"
                              value={piOtherSiteText}
                              onChange={(e) => setPiOtherSiteText(e.target.value)}
                              placeholder="โปรดระบุตำแหน่งแผล PI อื่นๆ..."
                              maxLength={120}
                              className="w-full px-3 py-2 text-sm border border-[#0E5A6D] bg-white rounded-lg"
                            />
                          )}
                        </div>

                        {/* PI Grading */}
                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-[#0F2942]">
                            2. Grading / Stage (PI) <span className="text-[#B91C1C]">*</span>
                          </label>
                          <div className="space-y-1.5">
                            {PI_GRADING_OPTIONS.map((opt) => {
                              const selected = piGrading === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setPiGrading(opt.value)}
                                  className={`w-full px-3 py-2 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                                    selected
                                      ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                                      : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <span className="leading-snug">{opt.label}</span>
                                  {selected && (
                                    <Check className="w-4 h-4 text-[#0E5A6D] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* PI Sizing */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-[#0F2942]">
                              3. ขนาดแผล PI (Sizing) <span className="text-[#B91C1C]">*</span>
                            </label>
                            <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                              {hasPiSize ? `พื้นที่ ${piAreaCm2} cm²` : 'ยังไม่ระบุขนาด'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] text-[#486581] mb-1">
                                กว้าง (cm.)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={200}
                                placeholder="เช่น 2.0"
                                value={piWidthCm}
                                onChange={(e) => {
                                  setPiWidthCm(e.target.value);
                                  setManualAreaScoreOverride(null);
                                }}
                                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#486581] mb-1">
                                ยาว (cm.)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={200}
                                placeholder="เช่น 2.5"
                                value={piLengthCm}
                                onChange={(e) => {
                                  setPiLengthCm(e.target.value);
                                  setManualAreaScoreOverride(null);
                                }}
                                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {hasIAD && (
                      <div className="rounded-xl border border-[#C6E0D6] bg-[#F7FCFA] p-4 space-y-4">
                        <div className="flex items-center justify-between gap-2 border-b border-[#DCE4EC] pb-2">
                          <div>
                            <h4 className="text-xs font-bold text-[#1B5E4A]">
                              Incontinence-Associated Dermatitis (IAD)
                            </h4>
                            <p className="text-[11px] text-[#627D98]">
                              ระบุตำแหน่ง ระดับ Category และขนาดรอยแผล IAD
                            </p>
                          </div>
                          <span className="text-[11px] font-mono font-semibold text-[#1B5E4A] bg-[#E8F6F0] px-2 py-0.5 rounded">
                            {iadGrading || 'ยังไม่เลือกระดับ'}
                          </span>
                        </div>

                        {/* IAD Anatomical Site */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-[#0F2942]">
                              1. ตำแหน่งแผล IAD (เลือกได้หลายตัวเลือก){' '}
                              <span className="text-[#B91C1C]">*</span>
                            </label>
                            <span className="text-[11px] font-mono text-[#1B5E4A] tabular-nums">
                              เลือกแล้ว {iadSites.length} ตำแหน่ง
                            </span>
                          </div>
                          <div
                            className={`grid grid-cols-2 gap-1.5 ${
                              hasPI ? 'sm:grid-cols-2' : 'sm:grid-cols-3 lg:grid-cols-4'
                            }`}
                          >
                            {ANATOMICAL_SITE_OPTIONS.map((site) => {
                              const checked = iadSites.includes(site);
                              return (
                                <button
                                  key={`iad-${site}`}
                                  type="button"
                                  onClick={() => toggleIadSite(site)}
                                  className={`px-2.5 py-2 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-1.5 ${
                                    checked
                                      ? 'bg-[#E8F6F0] border-[#1B5E4A] text-[#144738] font-semibold'
                                      : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <span className="truncate">{site}</span>
                                  <span
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                      checked
                                        ? 'bg-[#1B5E4A] border-[#1B5E4A] text-white'
                                        : 'border-[#CBD5E1] bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {iadSites.includes('อื่นๆ') && (
                            <input
                              type="text"
                              value={iadOtherSiteText}
                              onChange={(e) => setIadOtherSiteText(e.target.value)}
                              placeholder="โปรดระบุตำแหน่งแผล IAD อื่นๆ..."
                              maxLength={120}
                              className="w-full px-3 py-2 text-sm border border-[#1B5E4A] bg-white rounded-lg"
                            />
                          )}
                        </div>

                        {/* IAD Grading */}
                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-[#0F2942]">
                            2. Category (IAD) <span className="text-[#B91C1C]">*</span>
                          </label>
                          <div className="space-y-1.5">
                            {IAD_GRADING_OPTIONS.map((opt) => {
                              const selected = iadGrading === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setIadGrading(opt.value)}
                                  className={`w-full px-3 py-2 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                                    selected
                                      ? 'bg-[#E8F6F0] border-[#1B5E4A] text-[#144738] font-semibold'
                                      : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <span className="leading-snug">{opt.label}</span>
                                  {selected && (
                                    <Check className="w-4 h-4 text-[#1B5E4A] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* IAD Sizing */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-[#0F2942]">
                              3. ขนาดแผล IAD (Sizing) <span className="text-[#B91C1C]">*</span>
                            </label>
                            <span className="text-[11px] font-mono text-[#1B5E4A] tabular-nums">
                              {hasIadSize ? `พื้นที่ ${iadAreaCm2} cm²` : 'ยังไม่ระบุขนาด'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] text-[#486581] mb-1">
                                กว้าง (cm.)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={200}
                                placeholder="เช่น 3.0"
                                value={iadWidthCm}
                                onChange={(e) => {
                                  setIadWidthCm(e.target.value);
                                  setManualAreaScoreOverride(null);
                                }}
                                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#486581] mb-1">
                                ยาว (cm.)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                max={200}
                                placeholder="เช่น 4.0"
                                value={iadLengthCm}
                                onChange={(e) => {
                                  setIadLengthCm(e.target.value);
                                  setManualAreaScoreOverride(null);
                                }}
                                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Healed Date */}
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  วันที่แผลหาย (ถ้าหายแล้ว)
                </label>
                <input
                  type="date"
                  value={healedDate}
                  onChange={(e) => setHealedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Interactive Braden Scale */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE4EC] pb-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F2942]">
                  02. แบบประเมินความเสี่ยงของการเกิดแผลกดทับ (Braden Scale)
                </h3>
                <p className="text-xs text-[#627D98]">
                  คลิกเลือกเกณฑ์ทั้ง 6 ปัจจัยเสี่ยงตามแบบประเมินโรงพยาบาลจุฬาภรณ์
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-end gap-2">
                  <div>
                    <label className="block text-[11px] text-[#627D98] mb-0.5">
                      Braden แรกรับ (6-23)
                    </label>
                    <input
                      type="number"
                      min={6}
                      max={23}
                      placeholder="6-23"
                      value={bradenAdmissionScore}
                      onChange={(e) => setBradenAdmissionScore(e.target.value)}
                      className="w-20 px-2.5 py-1 text-sm font-mono border border-[#CBD5E1] rounded-md"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={bradenTotal === null}
                    onClick={() => {
                      if (bradenTotal !== null) {
                        setBradenAdmissionScore(String(bradenTotal));
                      }
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#0E5A6D] bg-[#EBF5F7] rounded-md hover:bg-[#D9EEF2] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    ใช้ค่าวันนี้
                  </button>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#627D98]">คะแนนรวมวันที่พบแผล</div>
                  <div className="flex items-center justify-end gap-2">
                    <span
                      className={`text-xl font-bold font-mono tabular-nums ${
                        bradenTotal !== null ? 'text-[#0F2942]' : 'text-[#627D98]'
                      }`}
                    >
                      {bradenTotal !== null ? `${bradenTotal} / 23` : '- / 23'}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        !bradenRisk
                          ? 'text-[#627D98]'
                          : bradenRisk.tier === 'very-high' || bradenRisk.tier === 'high'
                          ? 'text-[#B91C1C]'
                          : bradenRisk.tier === 'moderate'
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {bradenRisk
                        ? bradenRisk.label
                        : `เลือกแล้ว ${bradenAnsweredCount}/6 ข้อ`}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {BRADEN_CRITERIA.map((criterion) => (
                <div
                  key={criterion.key}
                  className="border border-[#DCE4EC] rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#DCE4EC] flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-[#0F2942]">{criterion.title}</span>
                      <span className="text-xs text-[#627D98] ml-2 hidden sm:inline">
                        {criterion.subtitle}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        bradenDetails[criterion.key] !== null ? 'text-[#0E5A6D]' : 'text-[#B45309]'
                      }`}
                    >
                      {bradenDetails[criterion.key] !== null
                        ? `เลือก: ${bradenDetails[criterion.key]} คะแนน`
                        : 'ยังไม่เลือก'}
                    </span>
                  </div>
                  <div
                    className={`grid grid-cols-1 ${
                      criterion.options.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
                    } divide-y sm:divide-y-0 sm:divide-x divide-[#DCE4EC]`}
                  >
                    {criterion.options.map((opt) => {
                      const selected = bradenDetails[criterion.key] === opt.score;
                      return (
                        <button
                          key={opt.score}
                          type="button"
                          onClick={() =>
                            setBradenDetails((prev) => ({
                              ...prev,
                              [criterion.key]: opt.score,
                            }))
                          }
                          className={`p-3.5 text-left transition-colors flex flex-col justify-between gap-2 ${
                            selected
                              ? 'bg-[#EBF5F7] text-[#0F2942] ring-1 ring-inset ring-[#0E5A6D]'
                              : 'bg-white hover:bg-[#F8FAFC] text-[#334E68]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold font-mono">{opt.label}</span>
                            {selected && <Check className="w-4 h-4 text-[#0E5A6D]" />}
                          </div>
                          <p className="text-xs leading-relaxed text-[#486581]">{opt.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 bg-[#F8FAFC] border border-[#DCE4EC] rounded-xl text-xs text-[#486581] flex flex-wrap gap-x-6 gap-y-1">
              {BRADEN_SCHEDULE_NOTES.map((note) => (
                <span key={note}>{note}</span>
              ))}
            </div>
          </section>

          {/* Section 3: Interactive PUSH Tool 3.0 */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE4EC] pb-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F2942]">
                  03. แบบประเมินการหายของแผลกดทับ (PUSH Tool version 3.0)
                </h3>
                <p className="text-xs text-[#627D98]">
                  {hasAnySizeInput
                    ? `คำนวณพื้นที่แผลอัตโนมัติจากขนาด กว้าง × ยาว (${primaryDimensions.areaCm2} cm²) และเลือกสารคัดหลั่ง/ลักษณะพื้นแผล`
                    : 'กรอกขนาดแผลด้านบนหรือคลิกเลือกช่วงพื้นที่แผล และเลือกสารคัดหลั่ง/ลักษณะพื้นแผล'}
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#627D98]">คะแนนรวม PUSH Tool 3.0 (0-17)</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    pushTotal !== null ? 'text-[#0E5A6D]' : 'text-[#627D98]'
                  }`}
                >
                  {pushTotal !== null ? `${pushTotal} / 17 คะแนน` : '- / 17 คะแนน'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* 1. Length x Width */}
              <div className="border border-[#DCE4EC] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F2942]">1. ขนาดพื้นที่แผล (cm²)</span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${
                      activeAreaScore !== null ? 'text-[#0E5A6D]' : 'text-[#B45309]'
                    }`}
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    {activeAreaScore !== null
                      ? hasAnySizeInput
                        ? `${primaryDimensions.areaCm2} cm² = ${activeAreaScore} คะแนน`
                        : `${activeAreaScore} คะแนน`
                      : 'ยังไม่เลือก'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PUSH_AREA_SCALE.map((item) => {
                    const isSelected = activeAreaScore === item.score;
                    return (
                      <button
                        key={item.score}
                        type="button"
                        onClick={() => setManualAreaScoreOverride(item.score)}
                        className={`px-2.5 py-2 text-left text-xs rounded-lg border transition-colors font-mono tabular-nums ${
                          isSelected
                            ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                            : 'bg-white border-[#DCE4EC] text-[#486581] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {item.rangeLabel} = {item.score}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Exudate */}
              <div className="border border-[#DCE4EC] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F2942]">2. ปริมาณสารคัดหลั่ง</span>
                  <span
                    className={`text-xs font-mono font-semibold ${
                      exudateScore !== null ? 'text-[#0E5A6D]' : 'text-[#B45309]'
                    }`}
                  >
                    {exudateScore !== null ? `${exudateScore} คะแนน` : 'ยังไม่เลือก'}
                  </span>
                </div>
                <div className="space-y-2">
                  {PUSH_EXUDATE_OPTIONS.map((opt) => (
                    <button
                      key={opt.score}
                      type="button"
                      onClick={() => setExudateScore(opt.score)}
                      className={`w-full px-3 py-2.5 text-left text-xs rounded-lg border transition-colors ${
                        exudateScore === opt.score
                          ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                          : 'bg-white border-[#DCE4EC] text-[#334E68] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Tissue Type */}
              <div className="border border-[#DCE4EC] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F2942]">3. ลักษณะของพื้นแผล</span>
                  <span
                    className={`text-xs font-mono font-semibold ${
                      tissueScore !== null ? 'text-[#0E5A6D]' : 'text-[#B45309]'
                    }`}
                  >
                    {tissueScore !== null ? `${tissueScore} คะแนน` : 'ยังไม่เลือก'}
                  </span>
                </div>
                <div className="space-y-2">
                  {PUSH_TISSUE_OPTIONS.map((opt) => (
                    <button
                      key={opt.score}
                      type="button"
                      onClick={() => setTissueScore(opt.score)}
                      className={`w-full px-3 py-2.5 text-left text-xs rounded-lg border transition-colors ${
                        tissueScore === opt.score
                          ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                          : 'bg-white border-[#DCE4EC] text-[#334E68] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Initial Care & Assessor with Quick Presets */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-[#0F2942] border-b border-[#DCE4EC] pb-2">
              04. การดูแล/การจัดการแผลเบื้องต้น และผู้บันทึกข้อมูล
            </h3>

            {/* 2-Column Care Checklist: Prevention Bundle & Wound Management */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-[#334E68]">
                  เลือกแนวทางดูแลแผลที่ใช้บ่อยใน CCU (เลือกได้หลายตัวเลือกทั้ง 2 ฝั่ง · คลิกเพื่อกรอกข้อความอัตโนมัติ):
                </div>
                {(selectedPreventionIds.length > 0 || selectedManagementIds.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPreventionIds([]);
                      setSelectedManagementIds([]);
                      setInitialCare('');
                    }}
                    className="text-[11px] font-medium text-[#B91C1C] hover:underline"
                  >
                    ล้างตัวเลือกที่เลือก
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left Column: 1. Prevention Bundle */}
                <div className="rounded-xl border border-[#DCE4EC] bg-[#F8FAFC] p-4 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#DCE4EC] pb-2">
                    <h4 className="text-xs font-bold text-[#0F2942]">1. Prevention Bundle</h4>
                    <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                      เลือกแล้ว {selectedPreventionIds.length} รายการ
                    </span>
                  </div>
                  <div className="space-y-2">
                    {PREVENTION_BUNDLE_OPTIONS.map((item) => {
                      const checked = selectedPreventionIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => togglePreventionItem(item.id)}
                          className={`w-full px-3 py-2.5 text-xs text-left rounded-lg border transition-colors flex items-start gap-2.5 ${
                            checked
                              ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-medium'
                              : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0E5A6D] border-[#0E5A6D] text-white'
                                : 'border-[#CBD5E1] bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="leading-relaxed">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: 2. Wound Management */}
                <div className="rounded-xl border border-[#DCE4EC] bg-[#F8FAFC] p-4 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#DCE4EC] pb-2">
                    <h4 className="text-xs font-bold text-[#0F2942]">2. Wound Management</h4>
                    <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                      เลือกแล้ว {selectedManagementIds.length} รายการ
                    </span>
                  </div>
                  <div className="space-y-2">
                    {WOUND_MANAGEMENT_OPTIONS.map((item) => {
                      if (item.subItems && item.subItems.length > 0) {
                        return (
                          <div
                            key={item.id}
                            className="rounded-lg border border-[#CBD5E1] bg-white p-3 space-y-2"
                          >
                            <div className="text-xs font-semibold text-[#0F2942]">
                              {item.label}
                            </div>
                            <div className="space-y-1.5 pl-1">
                              {item.subItems.map((sub) => {
                                const subChecked = selectedManagementIds.includes(sub.id);
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => toggleManagementItem(sub.id)}
                                    className={`w-full px-2.5 py-2 text-xs text-left rounded-md border transition-colors flex items-start gap-2 ${
                                      subChecked
                                        ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-medium'
                                        : 'bg-[#F8FAFC] border-[#DCE4EC] text-[#334E68] hover:bg-[#EDF2F5]'
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                                        subChecked
                                          ? 'bg-[#0E5A6D] border-[#0E5A6D] text-white'
                                          : 'border-[#CBD5E1] bg-white'
                                      }`}
                                    >
                                      {subChecked && <Check className="w-3 h-3" />}
                                    </span>
                                    <span className="leading-relaxed">• {sub.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      const checked = selectedManagementIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleManagementItem(item.id)}
                          className={`w-full px-3 py-2.5 text-xs text-left rounded-lg border transition-colors flex items-start gap-2.5 ${
                            checked
                              ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-medium'
                              : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0E5A6D] border-[#0E5A6D] text-white'
                                : 'border-[#CBD5E1] bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="leading-relaxed">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8">
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  การดูแล/ การจัดการแผลเบื้องต้น (วิธีทำแผล วัสดุปิดแผล และการป้องกันแรงกด){' '}
                  <span className="text-[#B91C1C]">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  value={initialCare}
                  onChange={(e) => setInitialCare(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.initialCareMax}
                  placeholder="คลิกเลือกจาก Prevention Bundle / Wound Management ด้านบน หรือพิมพ์รายละเอียดเพิ่มเติม"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="lg:col-span-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#334E68] mb-1">
                    รหัสพนักงานผู้ประเมิน <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={nurseEmployeeId}
                    onChange={(e) => setNurseEmployeeId(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.nurseEmployeeIdMax}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334E68] mb-1">
                    ชื่อผู้ประเมิน
                  </label>
                  <input
                    type="text"
                    value={nurseName}
                    onChange={(e) => setNurseName(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.nurseNameMax}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
            </div>
          </section>

          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#DCE4EC] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-[#334E68] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] transition-colors min-h-[42px]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors disabled:opacity-50 min-h-[42px]"
            >
              <Save className="w-4 h-4" />
              {saving
                ? 'กำลังบันทึกข้อมูล...'
                : editingRecord
                ? 'บันทึกการแก้ไข'
                : 'บันทึกลงฐานข้อมูล Firebase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
