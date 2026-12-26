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

const DEFAULT_BRADEN: BradenDetails = {
  sensory: 3,
  moisture: 3,
  activity: 1,
  mobility: 2,
  nutrition: 2,
  frictionShear: 2,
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
  const [admitDate, setAdmitDate] = useState(todayIso);
  const [woundDiscoveredDate, setWoundDiscoveredDate] = useState(todayIso);
  const [woundOriginType, setWoundOriginType] = useState<WoundOriginType>('hospital');
  const [woundOriginDetail, setWoundOriginDetail] = useState('');
  const [selectedWoundTypes, setSelectedWoundTypes] = useState<string[]>([]);
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [otherSiteText, setOtherSiteText] = useState('');
  const [piGrading, setPiGrading] = useState<string>('');
  const [iadGrading, setIadGrading] = useState<string>('');
  const [widthCm, setWidthCm] = useState<string>('2.0');
  const [lengthCm, setLengthCm] = useState<string>('2.5');

  const [bradenDetails, setBradenDetails] = useState<BradenDetails>(DEFAULT_BRADEN);
  const [bradenAdmissionScore, setBradenAdmissionScore] = useState<string>('12');

  const [exudateScore, setExudateScore] = useState<number>(1);
  const [tissueScore, setTissueScore] = useState<number>(2);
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
      const parsedSites = parseMultiSelection(editingRecord.anatomicalSite, ANATOMICAL_SITE_OPTIONS);
      const parsedGrades = parseGradingsFromRecord(editingRecord.grading, parsedTypes);
      const existingCareText = editingRecord.initialCare || '';

      setHn(editingRecord.hn);
      setPatientName(editingRecord.patientName);
      setDiagnosis(editingRecord.diagnosis);
      setAge(editingRecord.age !== undefined && editingRecord.age !== null ? String(editingRecord.age) : '');
      setAdmitDate(editingRecord.admitDate);
      setWoundDiscoveredDate(editingRecord.woundDiscoveredDate);
      setWoundOriginType(editingRecord.woundOriginType);
      setWoundOriginDetail(editingRecord.woundOriginDetail || '');
      setSelectedWoundTypes(parsedTypes);
      setSelectedSites(parsedSites.selected);
      setOtherSiteText(parsedSites.otherText);
      setPiGrading(parsedGrades.piGrading);
      setIadGrading(parsedGrades.iadGrading);
      setWidthCm(String(editingRecord.widthCm));
      setLengthCm(String(editingRecord.lengthCm));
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
      setAdmitDate(todayIso);
      setWoundDiscoveredDate(todayIso);
      setWoundOriginType('hospital');
      setWoundOriginDetail('');
      setSelectedWoundTypes([]);
      setSelectedSites([]);
      setOtherSiteText('');
      setPiGrading('');
      setIadGrading('');
      setWidthCm('2.0');
      setLengthCm('2.5');
      setBradenDetails(DEFAULT_BRADEN);
      setBradenAdmissionScore('13');
      setExudateScore(1);
      setTissueScore(2);
      setManualAreaScoreOverride(null);
      setSelectedPreventionIds([]);
      setSelectedManagementIds([]);
      setInitialCare('');
      setHealedDate('');
      setNurseEmployeeId(session.employeeId);
      setNurseName(session.displayName);
    }
  }, [isOpen, editingRecord, session, todayIso]);

  const numericWidth = useMemo(() => Math.max(0, parseFloat(widthCm) || 0), [widthCm]);
  const numericLength = useMemo(() => Math.max(0, parseFloat(lengthCm) || 0), [lengthCm]);
  const areaCm2 = useMemo(
    () => Number((numericWidth * numericLength).toFixed(2)),
    [numericWidth, numericLength]
  );

  const computedAreaScore = useMemo(() => calculatePushAreaScore(areaCm2), [areaCm2]);
  const activeAreaScore = manualAreaScoreOverride !== null ? manualAreaScoreOverride : computedAreaScore;
  const pushTotal = activeAreaScore + exudateScore + tissueScore;

  const bradenTotal = useMemo(() => calculateBradenTotal(bradenDetails), [bradenDetails]);
  const bradenRisk = useMemo(() => interpretBradenRisk(bradenTotal), [bradenTotal]);

  const hasPI = selectedWoundTypes.includes(WOUND_TYPE_PI);
  const hasIAD = selectedWoundTypes.includes(WOUND_TYPE_IAD);
  const isStep2Unlocked = selectedWoundTypes.length > 0;
  const isStep3Unlocked = isStep2Unlocked && selectedSites.length > 0;
  const isGradingComplete =
    isStep3Unlocked && (!hasPI || Boolean(piGrading)) && (!hasIAD || Boolean(iadGrading));
  const isStep4Unlocked = isGradingComplete;

  const combinedGrading = useMemo(() => {
    if (hasPI && hasIAD) {
      return `PI: ${piGrading}, IAD: ${iadGrading}`;
    }
    if (hasPI) return piGrading;
    if (hasIAD) return iadGrading;
    return '';
  }, [hasPI, hasIAD, piGrading, iadGrading]);

  const toggleWoundType = (opt: string) => {
    setSelectedWoundTypes((prev) => {
      const exists = prev.includes(opt);
      const next = exists ? prev.filter((item) => item !== opt) : [...prev, opt];
      if (exists && opt === WOUND_TYPE_PI) setPiGrading('');
      if (exists && opt === WOUND_TYPE_IAD) setIadGrading('');
      return next;
    });
  };

  const toggleSite = (site: string) => {
    setSelectedSites((prev) =>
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
    if (selectedWoundTypes.length === 0) {
      setError('กรุณาเลือกชนิดของแผลอย่างน้อย 1 ตัวเลือก (ขั้นที่ 1)');
      return;
    }
    if (selectedSites.length === 0) {
      setError('กรุณาเลือกตำแหน่งแผลอย่างน้อย 1 ตำแหน่ง (ขั้นที่ 2)');
      return;
    }
    if (selectedSites.includes('อื่นๆ') && !otherSiteText.trim()) {
      setError('กรุณาระบุรายละเอียดตำแหน่งแผล (อื่นๆ)');
      return;
    }
    if (hasPI && !piGrading) {
      setError('กรุณาเลือกระดับ Grading / Stage สำหรับ Pressure injury (PI)');
      return;
    }
    if (hasIAD && !iadGrading) {
      setError('กรุณาเลือกระดับ Category สำหรับ Incontinence-Associated Dermatitis (IAD)');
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

    const admissionScoreNum = Math.min(23, Math.max(6, parseInt(bradenAdmissionScore, 10) || bradenTotal));
    const sizingDisplay = `${numericWidth} x ${numericLength} cm (${areaCm2} cm²)`;
    const status = healedDate ? 'healed' : 'active';
    const serializedWoundType = selectedWoundTypes.join(', ');
    const serializedSite = serializeMultiSelection(selectedSites, otherSiteText);
    const originDetailClean = (
      woundOriginDetail.trim() || WOUND_ORIGIN_LABELS[woundOriginType]
    ).slice(0, BLUEPRINT_LIMITS.woundOriginDetailMax);

    const newEntry = {
      date: woundDiscoveredDate,
      widthCm: numericWidth,
      lengthCm: numericLength,
      areaCm2,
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
      admitDate,
      woundDiscoveredDate,
      woundOriginType,
      woundOriginDetail: originDetailClean,
      woundType: serializedWoundType.slice(0, BLUEPRINT_LIMITS.woundTypeMax),
      anatomicalSite: serializedSite.slice(0, BLUEPRINT_LIMITS.anatomicalSiteMax),
      widthCm: numericWidth,
      lengthCm: numericLength,
      areaCm2,
      sizingDisplay,
      grading: combinedGrading,
      bradenAdmissionScore: admissionScoreNum,
      bradenScore: bradenTotal,
      bradenRiskLevel: bradenRisk.label,
      bradenDetails,
      pushScore: pushTotal,
      pushDetails: {
        lengthWidthScore: activeAreaScore,
        exudateScore,
        tissueScore,
        areaCm2,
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
                    bradenRisk.tier === 'very-high' || bradenRisk.tier === 'high'
                      ? 'text-[#B91C1C]'
                      : bradenRisk.tier === 'moderate'
                      ? 'text-[#B45309]'
                      : 'text-[#15803D]'
                  }`}
                >
                  {bradenTotal}/23
                </div>
              </div>
              <div>
                <div className="text-[#627D98]">PUSH 3.0</div>
                <div className="font-mono font-bold text-sm text-[#0E5A6D]">{pushTotal}/17</div>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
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

              <div className="sm:col-span-2">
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

              <div>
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

              <div className="sm:col-span-2">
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

              <div>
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

              <div>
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

              <div className="sm:col-span-2">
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

              <div className="sm:col-span-2">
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

              {/* Step 1: Wound Type */}
              <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-[#DCE4EC] bg-[#F8FAFC]/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    ขั้นที่ 1 · ชนิดของแผล (เลือกได้หลายตัวเลือก){' '}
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

              {/* Step 2: Anatomical Site */}
              <div
                className={`sm:col-span-2 lg:col-span-4 rounded-xl border p-4 space-y-2.5 transition-colors ${
                  isStep2Unlocked
                    ? 'border-[#DCE4EC] bg-[#F8FAFC]/60'
                    : 'border-dashed border-[#CBD5E1] bg-[#F8FAFC]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    ขั้นที่ 2 · ตำแหน่งแผล (เลือกได้หลายตัวเลือก){' '}
                    <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                    {isStep2Unlocked ? `เลือกแล้ว ${selectedSites.length} ตำแหน่ง` : 'รอเลือกชนิดแผล'}
                  </span>
                </div>
                {!isStep2Unlocked ? (
                  <p className="text-xs text-[#627D98] py-2">
                    กรุณาเลือกชนิดของแผลในขั้นที่ 1 ก่อน เพื่อแสดงตัวเลือกตำแหน่งแผล
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {ANATOMICAL_SITE_OPTIONS.map((site) => {
                        const checked = selectedSites.includes(site);
                        return (
                          <button
                            key={site}
                            type="button"
                            onClick={() => toggleSite(site)}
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
                    {selectedSites.includes('อื่นๆ') && (
                      <div className="pt-1">
                        <input
                          type="text"
                          required
                          value={otherSiteText}
                          onChange={(e) => setOtherSiteText(e.target.value)}
                          placeholder="โปรดระบุตำแหน่งแผลอื่นๆ..."
                          maxLength={120}
                          className="w-full px-3 py-2 text-sm border border-[#0E5A6D] bg-[#F8FCFD] rounded-lg"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Step 3: Grading / Stage */}
              <div
                className={`sm:col-span-2 lg:col-span-4 rounded-xl border p-4 space-y-3 transition-colors ${
                  isStep3Unlocked
                    ? 'border-[#DCE4EC] bg-[#F8FAFC]/60'
                    : 'border-dashed border-[#CBD5E1] bg-[#F8FAFC]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    ขั้นที่ 3 · ระดับ / Grading / Stage ของแผล{' '}
                    <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D]">
                    {combinedGrading || (isStep3Unlocked ? 'กรุณาเลือกระดับแผล' : 'รอเลือกตำแหน่งแผล')}
                  </span>
                </div>
                {!isStep3Unlocked ? (
                  <p className="text-xs text-[#627D98] py-2">
                    กรุณาเลือกตำแหน่งแผลในขั้นที่ 2 ก่อน เพื่อระบุระดับความรุนแรงของแผล
                  </p>
                ) : (
                  <div
                    className={`grid grid-cols-1 gap-4 ${hasPI && hasIAD ? 'lg:grid-cols-2' : ''}`}
                  >
                    {hasPI && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#0B4858]">
                          Pressure injury (PI) — Grading / Stage
                        </div>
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
                                {selected && <Check className="w-4 h-4 text-[#0E5A6D] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {hasIAD && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#0B4858]">
                          Incontinence-Associated Dermatitis (IAD) — Category
                        </div>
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
                                    ? 'bg-[#EBF5F7] border-[#0E5A6D] text-[#0B4858] font-semibold'
                                    : 'bg-white border-[#CBD5E1] text-[#334E68] hover:bg-[#F8FAFC]'
                                }`}
                              >
                                <span className="leading-snug">{opt.label}</span>
                                {selected && <Check className="w-4 h-4 text-[#0E5A6D] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Step 4: Sizing & Healed Date */}
              <div
                className={`sm:col-span-2 lg:col-span-4 rounded-xl border p-4 space-y-3 transition-colors ${
                  isStep4Unlocked
                    ? 'border-[#DCE4EC] bg-[#F8FAFC]/60'
                    : 'border-dashed border-[#CBD5E1] bg-[#F8FAFC]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    ขั้นที่ 4 · ขนาดแผล (Sizing) และวันที่แผลหาย{' '}
                    <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                    {isStep4Unlocked
                      ? `พื้นที่แผล ${areaCm2} cm²`
                      : 'รอเลือกระดับแผล'}
                  </span>
                </div>
                {!isStep4Unlocked ? (
                  <p className="text-xs text-[#627D98] py-2">
                    กรุณาเลือกระดับของแผลในขั้นที่ 3 ก่อน เพื่อกรอกขนาดแผล (กว้าง × ยาว)
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#334E68] mb-1">
                        Sizing กว้าง (cm.) <span className="text-[#B91C1C]">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={200}
                        required
                        value={widthCm}
                        onChange={(e) => {
                          setWidthCm(e.target.value);
                          setManualAreaScoreOverride(null);
                        }}
                        className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#334E68] mb-1">
                        Sizing ยาว (cm.) <span className="text-[#B91C1C]">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={200}
                        required
                        value={lengthCm}
                        onChange={(e) => {
                          setLengthCm(e.target.value);
                          setManualAreaScoreOverride(null);
                        }}
                        className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] bg-white rounded-lg"
                      />
                    </div>
                    <div>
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
                )}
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
                      value={bradenAdmissionScore}
                      onChange={(e) => setBradenAdmissionScore(e.target.value)}
                      className="w-20 px-2.5 py-1 text-sm font-mono border border-[#CBD5E1] rounded-md"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setBradenAdmissionScore(String(bradenTotal))}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#0E5A6D] bg-[#EBF5F7] rounded-md hover:bg-[#D9EEF2] transition-colors"
                  >
                    ใช้ค่าวันนี้
                  </button>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#627D98]">คะแนนรวมวันที่พบแผล</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-bold font-mono tabular-nums text-[#0F2942]">
                      {bradenTotal} / 23
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        bradenRisk.tier === 'very-high' || bradenRisk.tier === 'high'
                          ? 'text-[#B91C1C]'
                          : bradenRisk.tier === 'moderate'
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      {bradenRisk.label}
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
                    <span className="text-xs font-mono font-semibold text-[#0E5A6D] tabular-nums">
                      เลือก: {bradenDetails[criterion.key]} คะแนน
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
                  คำนวณพื้นที่แผลอัตโนมัติจากขนาด กว้าง × ยาว ({areaCm2} cm²) และเลือกสารคัดหลั่ง/ลักษณะพื้นแผล
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#627D98]">คะแนนรวม PUSH Tool 3.0 (0-17)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0E5A6D]">
                  {pushTotal} / 17 คะแนน
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* 1. Length x Width */}
              <div className="border border-[#DCE4EC] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F2942]">1. ขนาดพื้นที่แผล (cm²)</span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-[#0E5A6D] font-semibold">
                    <Calculator className="w-3.5 h-3.5" />
                    {areaCm2} cm² = {activeAreaScore} คะแนน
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
                  <span className="text-xs font-mono font-semibold text-[#0E5A6D]">
                    {exudateScore} คะแนน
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
                  <span className="text-xs font-mono font-semibold text-[#0E5A6D]">
                    {tissueScore} คะแนน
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
