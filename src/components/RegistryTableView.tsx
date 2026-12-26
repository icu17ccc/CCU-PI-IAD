import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { GENDER_LABELS } from '../constants/clinicalData';
import type { PatientWoundRecord, WoundOriginType } from '../types/clinical';

interface RegistryTableViewProps {
  records: PatientWoundRecord[];
  loading: boolean;
  onAddNew: () => void;
  onInspectRecord: (record: PatientWoundRecord) => void;
  onExportCsv: (filtered: PatientWoundRecord[], label: string) => void;
  onOpenGoogleSheetsSync: (filtered: PatientWoundRecord[], label: string) => void;
  onDeleteAllRecords: () => Promise<void>;
}

export const RegistryTableView: React.FC<RegistryTableViewProps> = ({
  records,
  loading,
  onAddNew,
  onInspectRecord,
  onExportCsv,
  onOpenGoogleSheetsSync,
  onDeleteAllRecords,
}) => {
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'healed'>('all');
  const [originFilter, setOriginFilter] = useState<'all' | WoundOriginType>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const hasFilters =
    searchText !== '' ||
    statusFilter !== 'all' ||
    originFilter !== 'all' ||
    startDate !== '' ||
    endDate !== '';

  const resetFilters = () => {
    setSearchText('');
    setStatusFilter('all');
    setOriginFilter('all');
    setStartDate('');
    setEndDate('');
  };

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return records.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (originFilter !== 'all' && rec.woundOriginType !== originFilter) return false;
      if (startDate && rec.woundDiscoveredDate < startDate) return false;
      if (endDate && rec.woundDiscoveredDate > endDate) return false;
      if (q) {
        const haystack = [
          rec.hn,
          rec.patientName,
          rec.diagnosis,
          rec.gender ? GENDER_LABELS[rec.gender] : '',
          rec.anatomicalSite,
          rec.grading,
          rec.woundOriginDetail,
          rec.nurseEmployeeId,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, searchText, statusFilter, originFilter, startDate, endDate]);

  return (
    <div className="space-y-4">
      {/* Search & Filter Bar */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F2942]">
              ทะเบียนติดตามแผล และแผลกดทับในหอผู้ป่วยวิกฤตโรคหัวใจและหลอดเลือด
            </h2>
            <p className="text-xs text-[#627D98]">
              คลิกที่แถวข้อมูลเพื่อดูรายละเอียดคะแนน Braden / PUSH หรือบันทึกการประเมินซ้ำทุก 5-7 วัน
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#486581] bg-[#F8FAFC] border border-[#DCE4EC] rounded-lg hover:bg-[#EDF2F5] whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                ล้างตัวกรอง
              </button>
            )}
            {records.length > 0 && !confirmClearAll && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                ลบข้อมูลเดิมทั้งหมด
              </button>
            )}
            {confirmClearAll && (
              <div className="flex items-center gap-1.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1 min-h-[40px]">
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={async () => {
                    setClearingAll(true);
                    try {
                      await onDeleteAllRecords();
                      setConfirmClearAll(false);
                    } finally {
                      setClearingAll(false);
                    }
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-[#B91C1C] rounded hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap"
                >
                  {clearingAll ? 'กำลังลบ...' : `ยืนยันลบทั้งหมด (${records.length})`}
                </button>
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2 py-1 text-xs text-[#486581] hover:text-[#102A43]"
                >
                  ยกเลิก
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => onExportCsv(filtered, 'ccu_wound_registry')}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด CSV ({filtered.length})
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenGoogleSheetsSync(filtered, 'ทะเบียนติดตามแผล CCU')
              }
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              บันทึกลง Google Sheet ({filtered.length})
            </button>
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มรายการใหม่
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-[#EDF2F5]">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#829AB1] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ค้นหา HN, ชื่อผู้ป่วย, Diagnosis, ตำแหน่ง, รหัสพนักงาน..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'healed')}
            className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
          >
            <option value="all">สถานะ: ทั้งหมด</option>
            <option value="active">กำลังติดตามดูแล</option>
            <option value="healed">แผลหายแล้ว</option>
          </select>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | WoundOriginType)}
            className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
          >
            <option value="all">แหล่งเกิดแผล: ทั้งหมด</option>
            <option value="hospital">โรงพยาบาล</option>
            <option value="care_center">ศูนย์ดูแลผู้ป่วย</option>
            <option value="home">บ้าน</option>
          </select>

          <input
            type="date"
            aria-label="ตั้งแต่วันที่พบแผล"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg"
          />

          <input
            type="date"
            aria-label="ถึงวันที่พบแผล"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg"
          />
        </div>
      </div>

      {/* 17-Column Registry Table */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto clinical-scroll">
          <table className="w-full text-left border-collapse min-w-[1710px]">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#DCE4EC] text-[11px] font-semibold text-[#334E68]">
                <th className="py-3.5 px-3 text-center w-14">ลำดับ</th>
                <th className="py-3.5 px-3">HN</th>
                <th className="py-3.5 px-3 min-w-[150px]">ชื่อผู้ป่วย</th>
                <th className="py-3.5 px-3 min-w-[180px]">Diagnosis</th>
                <th className="py-3.5 px-3 text-center">เพศ</th>
                <th className="py-3.5 px-3 text-right">อายุ</th>
                <th className="py-3.5 px-3">วันที่ admit</th>
                <th className="py-3.5 px-3">วันที่พบแผล</th>
                <th className="py-3.5 px-3 min-w-[140px]">สถานที่เกิดแผล</th>
                <th className="py-3.5 px-3 min-w-[140px]">ชนิดของแผล</th>
                <th className="py-3.5 px-3 min-w-[130px]">ตำแหน่ง</th>
                <th className="py-3.5 px-3 min-w-[130px]">Sizing (cm.)</th>
                <th className="py-3.5 px-3">Grading</th>
                <th className="py-3.5 px-3 text-right">PUSH tool scale</th>
                <th className="py-3.5 px-3 text-right">Braden&apos;s scale</th>
                <th className="py-3.5 px-3 min-w-[220px]">การดูแล/ การจัดการแผลเบื้องต้น</th>
                <th className="py-3.5 px-3">วันที่แผลหาย</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F5] text-xs text-[#243B53]">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={17} className="py-3.5 px-4">
                      <div className="h-4 bg-[#F1F5F9] rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-sm text-[#627D98]">
                    ไม่พบข้อมูลผู้ป่วยที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filtered.map((rec, index) => (
                  <tr
                    key={rec.id}
                    onClick={() => onInspectRecord(rec)}
                    className="even:bg-[#FAFCFD] hover:bg-[#EBF5F7]/65 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-3 text-center font-mono text-[#627D98] tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-[#0E5A6D] tabular-nums whitespace-nowrap">
                      {rec.hn}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#102A43]">{rec.patientName}</td>
                    <td
                      className="py-3 px-3 text-[#486581] max-w-[220px] truncate"
                      title={rec.diagnosis}
                    >
                      {rec.diagnosis}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {GENDER_LABELS[rec.gender || '']}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{rec.age}</td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.admitDate}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.woundDiscoveredDate}
                    </td>
                    <td className="py-3 px-3">{rec.woundOriginDetail}</td>
                    <td className="py-3 px-3">{rec.woundType}</td>
                    <td className="py-3 px-3">{rec.anatomicalSite}</td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.sizingDisplay}
                    </td>
                    <td className="py-3 px-3 font-medium whitespace-nowrap">{rec.grading}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-[#0E5A6D] tabular-nums">
                      {rec.pushScore}/17
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                        rec.bradenScore <= 12
                          ? 'text-[#B91C1C]'
                          : rec.bradenScore <= 14
                          ? 'text-[#B45309]'
                          : 'text-[#102A43]'
                      }`}
                    >
                      {rec.bradenScore}/23
                    </td>
                    <td className="py-3 px-3 max-w-[260px] truncate" title={rec.initialCare}>
                      {rec.initialCare}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.healedDate ? (
                        <span className="text-[#15803D] font-medium">{rec.healedDate}</span>
                      ) : (
                        <span className="text-[#829AB1]">กำลังดูแล</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
