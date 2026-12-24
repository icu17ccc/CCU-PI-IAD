import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Save, X } from 'lucide-react';
import {
  ANATOMICAL_SITE_OPTIONS,
  BLUEPRINT_LIMITS,
  BRADEN_CRITERIA,
  BRADEN_SCHEDULE_NOTES,
  calculateBradenTotal,
  calculatePushAreaScore,
  GRADING_OPTIONS,
  interpretBradenRisk,
  PUSH_AREA_SCALE,
  PUSH_EXUDATE_OPTIONS,
  PUSH_TISSUE_OPTIONS,
  WOUND_ORIGIN_LABELS,
  WOUND_TYPE_OPTIONS,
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

const QUICK_CARE_TEMPLATES = [
  'ทำความสะอาดแผลด้วย 0.9% NSS, ปิดด้วย Foam dressing, พลิกตะแคงตัวทุก 2 ชั่วโมง',
  'ทำความสะอาด 0.9% NSS, ปิด Hydrocolloid dressing, ใช้เบาะลมสลับแรงดันและรองส้นเท้า',
  'ทำความสะอาดผิวหนังอย่างอ่อนโยน, ทา Barrier cream ป้องกันความอับชื้น, ดูแลความสะอาดหลังขับถ่ายทันที',
  'ดูแลจุดกดทับจากอุปกรณ์การแพทย์ (MDRPI), รองด้วย Soft silicone foam และปรับตำแหน่งยึดสาย',
];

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
  const [age, setAge] = useState<number>(65);
  const [admitDate, setAdmitDate] = useState(todayIso);
  const [woundDiscoveredDate, setWoundDiscoveredDate] = useState(todayIso);
  const [woundOriginType, setWoundOriginType] = useState<WoundOriginType>('hospital');
  const [woundOriginDetail, setWoundOriginDetail] = useState('');
  const [selectedWoundTypes, setSelectedWoundTypes] = useState<string[]>([WOUND_TYPE_OPTIONS[0]]);
  const [otherWoundTypeText, setOtherWoundTypeText] = useState('');
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [otherSiteText, setOtherSiteText] = useState('');
  const [widthCm, setWidthCm] = useState<string>('2.0');
  const [lengthCm, setLengthCm] = useState<string>('2.5');
  const [grading, setGrading] = useState(GRADING_OPTIONS[1]);

  const [bradenDetails, setBradenDetails] = useState<BradenDetails>(DEFAULT_BRADEN);
  const [bradenAdmissionScore, setBradenAdmissionScore] = useState<string>('12');

  const [exudateScore, setExudateScore] = useState<number>(1);
  const [tissueScore, setTissueScore] = useState<number>(2);
  const [manualAreaScoreOverride, setManualAreaScoreOverride] = useState<number | null>(null);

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
      const parsedTypes = parseMultiSelection(editingRecord.woundType, WOUND_TYPE_OPTIONS);
      const parsedSites = parseMultiSelection(editingRecord.anatomicalSite, ANATOMICAL_SITE_OPTIONS);

      setHn(editingRecord.hn);
      setPatientName(editingRecord.patientName);
      setDiagnosis(editingRecord.diagnosis);
      setAge(editingRecord.age);
      setAdmitDate(editingRecord.admitDate);
      setWoundDiscoveredDate(editingRecord.woundDiscoveredDate);
      setWoundOriginType(editingRecord.woundOriginType);
      setWoundOriginDetail(editingRecord.woundOriginDetail || '');
      setSelectedWoundTypes(
        parsedTypes.selected.length > 0 ? parsedTypes.selected : [WOUND_TYPE_OPTIONS[0]]
      );
      setOtherWoundTypeText(parsedTypes.otherText);
      setSelectedSites(parsedSites.selected);
      setOtherSiteText(parsedSites.otherText);
      setWidthCm(String(editingRecord.widthCm));
      setLengthCm(String(editingRecord.lengthCm));
      setGrading(editingRecord.grading);
      setBradenDetails(editingRecord.bradenDetails);
      setBradenAdmissionScore(String(editingRecord.bradenAdmissionScore));
      setExudateScore(editingRecord.pushDetails.exudateScore);
      setTissueScore(editingRecord.pushDetails.tissueScore);
      setManualAreaScoreOverride(editingRecord.pushDetails.lengthWidthScore);
      setInitialCare(editingRecord.initialCare);
      setHealedDate(editingRecord.healedDate || '');
      setNurseEmployeeId(editingRecord.nurseEmployeeId);
      setNurseName(editingRecord.nurseName || '');
    } else {
      setHn('');
      setPatientName('');
      setDiagnosis('');
      setAge(65);
      setAdmitDate(todayIso);
      setWoundDiscoveredDate(todayIso);
      setWoundOriginType('hospital');
      setWoundOriginDetail('');
      setSelectedWoundTypes([WOUND_TYPE_OPTIONS[0]]);
      setOtherWoundTypeText('');
      setSelectedSites([]);
      setOtherSiteText('');
      setWidthCm('2.0');
      setLengthCm('2.5');
      setGrading(GRADING_OPTIONS[1]);
      setBradenDetails(DEFAULT_BRADEN);
      setBradenAdmissionScore('13');
      setExudateScore(1);
      setTissueScore(2);
      setManualAreaScoreOverride(null);
      setInitialCare(QUICK_CARE_TEMPLATES[0]);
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

  const toggleWoundType = (opt: string) => {
    setSelectedWoundTypes((prev) =>
      prev.includes(opt) ? prev.filter((item) => item !== opt) : [...prev, opt]
    );
  };

  const toggleSite = (site: string) => {
    setSelectedSites((prev) =>
      prev.includes(site) ? prev.filter((item) => item !== site) : [...prev, site]
    );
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
    if (selectedWoundTypes.length === 0) {
      setError('กรุณาเลือกชนิดของแผลอย่างน้อย 1 ตัวเลือก');
      return;
    }
    if (selectedWoundTypes.includes('อื่นๆ') && !otherWoundTypeText.trim()) {
      setError('กรุณาระบุรายละเอียดชนิดของแผล (อื่นๆ)');
      return;
    }
    if (selectedSites.length === 0) {
      setError('กรุณาเลือกตำแหน่งแผลอย่างน้อย 1 ตำแหน่ง');
      return;
    }
    if (selectedSites.includes('อื่นๆ') && !otherSiteText.trim()) {
      setError('กรุณาระบุรายละเอียดตำแหน่งแผล (อื่นๆ)');
      return;
    }
    if (!nurseEmployeeId.trim()) {
      setError('กรุณาระบุรหัสพนักงานผู้ประเมิน');
      return;
    }

    const admissionScoreNum = Math.min(23, Math.max(6, parseInt(bradenAdmissionScore, 10) || bradenTotal));
    const sizingDisplay = `${numericWidth} x ${numericLength} cm (${areaCm2} cm²)`;
    const status = healedDate ? 'healed' : 'active';
    const serializedWoundType = serializeMultiSelection(selectedWoundTypes, otherWoundTypeText);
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
      age: Math.min(130, Math.max(0, Math.round(Number(age) || 0))),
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
      grading,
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
                  onChange={(e) => setAge(Number(e.target.value))}
                  disabled={Boolean(editingRecord && session.role !== 'admin')}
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

              <div className="sm:col-span-2 lg:col-span-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[#334E68]">
                    ชนิดของแผล (เลือกได้หลายตัวเลือก) <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                    เลือกแล้ว {selectedWoundTypes.length} รายการ
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {WOUND_TYPE_OPTIONS.map((t) => {
                    const checked = selectedWoundTypes.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleWoundType(t)}
                        className={`px-3 py-2 text-xs text-left rounded-lg border transition-colors flex items-center justify-between gap-2 ${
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
                {selectedWoundTypes.includes('อื่นๆ') && (
                  <div className="pt-1">
                    <input
                      type="text"
                      required
                      value={otherWoundTypeText}
                      onChange={(e) => setOtherWoundTypeText(e.target.value)}
                      placeholder="โปรดระบุชนิดของแผลอื่นๆ..."
                      maxLength={120}
                      className="w-full px-3 py-2 text-sm border border-[#0E5A6D] bg-[#F8FCFD] rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 lg:col-span-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[#334E68]">
                    ตำแหน่งแผล (เลือกได้หลายตัวเลือก) <span className="text-[#B91C1C]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-[#0E5A6D] tabular-nums">
                    เลือกแล้ว {selectedSites.length} ตำแหน่ง
                  </span>
                </div>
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
              </div>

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
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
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
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  Grading / Stage ของแผล <span className="text-[#B91C1C]">*</span>
                </label>
                <select
                  value={grading}
                  onChange={(e) => setGrading(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {GRADING_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#334E68] mb-1">
                  วันที่แผลหาย (ถ้าหายแล้ว)
                </label>
                <input
                  type="date"
                  value={healedDate}
                  onChange={(e) => setHealedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-lg"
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

            {/* Quick Care Preset Buttons for Nurse Convenience */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#627D98]">
                เลือกแนวทางดูแลแผลที่ใช้บ่อยใน CCU (คลิกเพื่อกรอกข้อความอัตโนมัติ):
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_CARE_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setInitialCare(tpl)}
                    className="px-3 py-1.5 text-xs text-[#243B53] bg-[#F3F6F8] border border-[#DCE4EC] rounded-lg hover:bg-[#EBF5F7] hover:border-[#0E5A6D] transition-colors text-left"
                  >
                    + {tpl.slice(0, 46)}...
                  </button>
                ))}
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
                  rows={3}
                  value={initialCare}
                  onChange={(e) => setInitialCare(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.initialCareMax}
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
