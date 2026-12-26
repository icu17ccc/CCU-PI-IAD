import React, { useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { CheckCircle2, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  calculatePushAreaScore,
  GENDER_LABELS,
  PUSH_EXUDATE_OPTIONS,
  PUSH_TISSUE_OPTIONS,
} from '../constants/clinicalData';
import { auth } from '../lib/firebase';
import type { PatientWoundRecord, PushHistoryEntry, StaffSession } from '../types/clinical';

interface WoundDetailDrawerProps {
  record: PatientWoundRecord | null;
  session: StaffSession;
  onClose: () => void;
  onEdit: (record: PatientWoundRecord) => void;
  onDelete: (record: PatientWoundRecord) => Promise<void>;
  onAddPushFollowUp: (record: PatientWoundRecord, entry: PushHistoryEntry) => Promise<void>;
}

export const WoundDetailDrawer: React.FC<WoundDetailDrawerProps> = ({
  record,
  session,
  onClose,
  onEdit,
  onDelete,
  onAddPushFollowUp,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [followDate, setFollowDate] = useState(todayIso);
  const [followWidth, setFollowWidth] = useState('1.5');
  const [followLength, setFollowLength] = useState('2.0');
  const [followExudate, setFollowExudate] = useState<number>(1);
  const [followTissue, setFollowTissue] = useState<number>(2);
  const [dressingNote, setDressingNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const followArea = useMemo(() => {
    const w = Math.max(0, parseFloat(followWidth) || 0);
    const l = Math.max(0, parseFloat(followLength) || 0);
    return Number((w * l).toFixed(2));
  }, [followWidth, followLength]);

  const followAreaScore = useMemo(() => calculatePushAreaScore(followArea), [followArea]);
  const followTotalScore = followAreaScore + followExudate + followTissue;

  const trajectoryChartData = useMemo(() => {
    if (!record) return null;
    const history = record.pushHistory || [];
    return {
      labels: history.map((h) => h.date),
      datasets: [
        {
          label: 'คะแนน PUSH Tool 3.0 (0-17)',
          data: history.map((h) => h.totalScore),
          borderColor: '#0E5A6D',
          backgroundColor: 'rgba(14, 90, 109, 0.1)',
          fill: true,
          tension: 0.25,
          pointRadius: 4,
          pointBackgroundColor: '#0E5A6D',
        },
      ],
    };
  }, [record]);

  if (!record) return null;

  const canEdit = session.role === 'admin' || record.status === 'active';

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onAddPushFollowUp(record, {
        date: followDate,
        widthCm: Math.max(0, parseFloat(followWidth) || 0),
        lengthCm: Math.max(0, parseFloat(followLength) || 0),
        areaCm2: followArea,
        lengthWidthScore: followAreaScore,
        exudateScore: followExudate,
        tissueScore: followTissue,
        totalScore: followTotalScore,
        assessorId: session.employeeId,
        assessorName: session.displayName,
        dressingNote: dressingNote.trim() || 'ทำแผลตามแผนการพยาบาล',
      });
      setDressingNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการประเมินซ้ำได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setSubmitting(true);
    try {
      await onDelete(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2942]/45 flex justify-end">
      <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-[#DCE4EC] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#DCE4EC] flex items-center justify-between sticky top-0 bg-[#F8FAFC] z-10">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#627D98] font-mono tabular-nums">
              <span className="text-[#0E5A6D] font-semibold">HN {record.hn}</span>
              <span aria-hidden="true">·</span>
              <span>Admit {record.admitDate}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  record.status === 'healed'
                    ? 'text-[#15803D] font-semibold'
                    : 'text-[#B45309] font-semibold'
                }
              >
                {record.status === 'healed'
                  ? `แผลหายแล้ว (${record.healedDate})`
                  : 'กำลังติดตามดูแล'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-[#0F2942] mt-0.5">{record.patientName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#627D98] hover:text-[#102A43] rounded-lg hover:bg-[#EDF2F5]"
            aria-label="ปิดรายละเอียด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#627D98]">
              ผู้บันทึก: <span className="font-mono text-[#102A43]">{record.nurseEmployeeId}</span>{' '}
              {record.nurseName ? `(${record.nurseName})` : ''}
            </div>
            <div className="flex items-center gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(record)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  แก้ไขข้อมูล
                </button>
              )}
              {(session.role === 'admin' || auth.currentUser?.uid === record.createdByUid) && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ลบรายการ
                </button>
              )}
              {confirmDelete && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDelete}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg hover:bg-[#991B1B]"
                  >
                    ยืนยันการลบ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-2 text-xs text-[#486581] hover:text-[#102A43]"
                  >
                    ยกเลิก
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Clinical summary grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-[#F8FAFC] border border-[#DCE4EC] rounded-xl text-xs">
            <div>
              <div className="text-[#627D98]">Diagnosis</div>
              <div className="font-medium text-[#102A43] mt-0.5">{record.diagnosis}</div>
            </div>
            <div>
              <div className="text-[#627D98]">เพศ / อายุ / วันที่พบแผล</div>
              <div className="font-medium text-[#102A43] mt-0.5 tabular-nums">
                {record.gender ? `${GENDER_LABELS[record.gender]} · ` : ''}
                {record.age} ปี · {record.woundDiscoveredDate}
              </div>
            </div>
            <div>
              <div className="text-[#627D98]">สถานที่เกิดแผล</div>
              <div className="font-medium text-[#102A43] mt-0.5">{record.woundOriginDetail}</div>
            </div>
            <div>
              <div className="text-[#627D98]">ชนิด / ตำแหน่งแผล</div>
              <div className="font-medium text-[#102A43] mt-0.5">
                {record.woundType} · {record.anatomicalSite}
              </div>
            </div>
            <div>
              <div className="text-[#627D98]">Sizing / Grading</div>
              <div className="font-medium text-[#102A43] mt-0.5 tabular-nums">
                {record.sizingDisplay} · {record.grading}
              </div>
            </div>
            <div>
              <div className="text-[#627D98]">Braden / PUSH ล่าสุด</div>
              <div className="font-semibold text-[#0E5A6D] mt-0.5 tabular-nums">
                Braden {record.bradenScore}/23 · PUSH {record.pushScore}/17
              </div>
            </div>
          </div>

          {/* Initial Care */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-[#334E68]">การดูแล/ การจัดการแผลเบื้องต้น</h3>
            <p className="text-sm text-[#243B53] bg-white border border-[#DCE4EC] rounded-xl p-3.5 leading-relaxed whitespace-pre-line">
              {record.initialCare}
            </p>
          </div>

          {/* Braden Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#334E68]">รายละเอียดคะแนน Braden Scale</h3>
              <span className="text-xs font-medium text-[#486581]">{record.bradenRiskLevel}</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                { label: 'รับความรู้สึก', val: record.bradenDetails.sensory },
                { label: 'ความชื้น', val: record.bradenDetails.moisture },
                { label: 'กิจกรรม', val: record.bradenDetails.activity },
                { label: 'เคลื่อนไหว', val: record.bradenDetails.mobility },
                { label: 'โภชนาการ', val: record.bradenDetails.nutrition },
                { label: 'เสียดสี', val: record.bradenDetails.frictionShear },
              ].map((b) => (
                <div key={b.label} className="border border-[#DCE4EC] rounded-lg p-2.5 bg-[#F8FAFC]">
                  <div className="text-[11px] text-[#627D98]">{b.label}</div>
                  <div className="text-base font-bold font-mono text-[#0F2942] tabular-nums">
                    {b.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PUSH Tool 3.0 Healing Trajectory Chart */}
          {trajectoryChartData && record.pushHistory && record.pushHistory.length > 0 && (
            <div className="space-y-3 border border-[#DCE4EC] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#0F2942]">
                  กราฟติดตามการหายของแผล (PUSH Tool 3.0 · ประเมินทุก 5-7 วัน)
                </h3>
                <span className="text-xs font-mono text-[#627D98]">
                  {record.pushHistory.length} ครั้ง
                </span>
              </div>
              <div className="h-44">
                <Line
                  data={trajectoryChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      y: { min: 0, max: 17, ticks: { stepSize: 3 }, grid: { color: '#EDF2F5' } },
                      x: { grid: { display: false } },
                    },
                  }}
                />
              </div>

              <div className="divide-y divide-[#EDF2F5] border-t border-[#DCE4EC] pt-2">
                {record.pushHistory.map((h, i) => (
                  <div
                    key={`${h.date}-${i}`}
                    className="py-2 text-xs flex items-start justify-between gap-4"
                  >
                    <div>
                      <div className="font-mono font-medium text-[#102A43] tabular-nums">
                        {h.date} · {h.widthCm}×{h.lengthCm} cm ({h.areaCm2} cm²)
                      </div>
                      <div className="text-[#627D98] mt-0.5">
                        {h.dressingNote || '-'} · ผู้ประเมิน: {h.assessorId}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-[#0E5A6D] shrink-0 tabular-nums">
                      {h.totalScore}/17
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add PUSH Follow-up Form */}
          {canEdit ? (
            <form
              onSubmit={handleFollowUpSubmit}
              className="border border-[#DCE4EC] rounded-xl p-4 space-y-4 bg-[#F8FAFC]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#0F2942]">
                  บันทึกการประเมินซ้ำ PUSH Tool 3.0
                </h3>
                <span className="text-xs font-mono font-bold text-[#0E5A6D] tabular-nums">
                  คะแนนรอบนี้: {followTotalScore}/17
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-[#486581] mb-1">วันที่ประเมิน</label>
                  <input
                    type="date"
                    required
                    value={followDate}
                    onChange={(e) => setFollowDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#486581] mb-1">กว้าง (cm.)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    required
                    value={followWidth}
                    onChange={(e) => setFollowWidth(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#486581] mb-1">ยาว (cm.)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    required
                    value={followLength}
                    onChange={(e) => setFollowLength(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#486581] mb-1">สารคัดหลั่ง</label>
                  <select
                    value={followExudate}
                    onChange={(e) => setFollowExudate(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    {PUSH_EXUDATE_OPTIONS.map((opt) => (
                      <option key={opt.score} value={opt.score}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#486581] mb-1">ลักษณะพื้นแผล</label>
                  <select
                    value={followTissue}
                    onChange={(e) => setFollowTissue(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    {PUSH_TISSUE_OPTIONS.map((opt) => (
                      <option key={opt.score} value={opt.score}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#486581] mb-1">
                  การทำแผลที่ใช้อยู่ / หมายเหตุ
                </label>
                <input
                  type="text"
                  value={dressingNote}
                  onChange={(e) => setDressingNote(e.target.value)}
                  placeholder="ระบุชนิดวัสดุทำแผลและการเปลี่ยนแปลงของแผล"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>

              {error && <div className="text-xs text-[#B91C1C]">{error}</div>}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-[#627D98]">
                  พื้นที่ {followArea} cm² = {followAreaScore} คะแนน (หากแผลปิด 0/17 ระบบจะบันทึกวันหายอัตโนมัติ)
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] shrink-0 disabled:opacity-50 min-h-[38px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {submitting ? 'กำลังบันทึก...' : 'บันทึกผลประเมินซ้ำ'}
                </button>
              </div>
            </form>
          ) : (
            <div className="p-3.5 bg-[#F1FAF6] border border-[#BCE3D4] rounded-xl flex items-center gap-2.5 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
              <span>แผลนี้ปิดและหายแล้ว (เฉพาะ Admin เท่านั้นที่สามารถแก้ไขข้อมูลย้อนหลังได้)</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
