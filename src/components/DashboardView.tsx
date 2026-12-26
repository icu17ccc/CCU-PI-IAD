import React, { useMemo, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Shield,
  TrendingDown,
  Users,
} from 'lucide-react';
import { GRADING_OPTIONS } from '../constants/clinicalData';
import type { DashboardPeriod, PatientWoundRecord, WoundStatRecord } from '../types/clinical';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface DashboardViewProps {
  statsRecords: WoundStatRecord[];
  records: PatientWoundRecord[];
  loading: boolean;
  isAdminActive: boolean;
  onAddNew: () => void;
  onOpenRegistry: () => void;
  onExportCsv: (filtered: PatientWoundRecord[], label: string) => void;
  onOpenGoogleSheetsSync: (filtered: PatientWoundRecord[], label: string) => void;
  onInspectRecord: (record: PatientWoundRecord) => void;
  onRequireAdmin: (reason: string) => void;
}

const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  statsRecords,
  records,
  loading,
  isAdminActive,
  onAddNew,
  onOpenRegistry,
  onExportCsv,
  onOpenGoogleSheetsSync,
  onInspectRecord,
  onRequireAdmin,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [period, setPeriod] = useState<DashboardPeriod>('monthly');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedMonth, setSelectedMonth] = useState<string>(todayIso.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(todayIso.slice(0, 4));
  const [showAllTime, setShowAllTime] = useState<boolean>(false);

  const availableYears = useMemo(() => {
    const years = new Set<string>([todayIso.slice(0, 4)]);
    statsRecords.forEach((r) => {
      if (r.woundDiscoveredDate) years.add(r.woundDiscoveredDate.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [statsRecords, todayIso]);

  const filteredStats = useMemo(() => {
    if (showAllTime) return statsRecords;
    return statsRecords.filter((r) => {
      const d = r.woundDiscoveredDate || '';
      if (period === 'daily') return d === selectedDate;
      if (period === 'monthly') return d.startsWith(selectedMonth);
      return d.startsWith(selectedYear);
    });
  }, [statsRecords, period, selectedDate, selectedMonth, selectedYear, showAllTime]);

  const filteredRecords = useMemo(() => {
    if (!isAdminActive) return [];
    if (showAllTime) return records;
    return records.filter((r) => {
      const d = r.woundDiscoveredDate || '';
      if (period === 'daily') return d === selectedDate;
      if (period === 'monthly') return d.startsWith(selectedMonth);
      return d.startsWith(selectedYear);
    });
  }, [isAdminActive, records, period, selectedDate, selectedMonth, selectedYear, showAllTime]);

  const kpis = useMemo(() => {
    const total = filteredStats.length;
    const healed = filteredStats.filter((r) => r.status === 'healed').length;
    const active = total - healed;
    const hospitalAcquired = filteredStats.filter((r) => r.woundOriginType === 'hospital').length;
    const careCenterOrigin = filteredStats.filter((r) => r.woundOriginType === 'care_center').length;
    const homeOrigin = filteredStats.filter((r) => r.woundOriginType === 'home').length;
    const highRiskCount = filteredStats.filter((r) => r.bradenScore <= 12).length;
    const avgBraden =
      total > 0
        ? (filteredStats.reduce((acc, r) => acc + r.bradenScore, 0) / total).toFixed(1)
        : '-';
    const avgPush =
      total > 0
        ? (filteredStats.reduce((acc, r) => acc + r.pushScore, 0) / total).toFixed(1)
        : '-';
    const healingRate = total > 0 ? Math.round((healed / total) * 100) : 0;

    return {
      total,
      active,
      healed,
      hospitalAcquired,
      careCenterOrigin,
      homeOrigin,
      highRiskCount,
      avgBraden,
      avgPush,
      healingRate,
    };
  }, [filteredStats]);

  // Trend Chart Dataset (Chart.js — Formal CCU Teal & Sage)
  const trendData = useMemo(() => {
    if (period === 'daily') {
      const end = new Date(selectedDate + 'T00:00:00');
      const labels: string[] = [];
      const keys: string[] = [];
      for (let i = 13; i >= 0; i--) {
        const dt = new Date(end);
        dt.setDate(end.getDate() - i);
        const iso = dt.toISOString().slice(0, 10);
        keys.push(iso);
        labels.push(`${dt.getDate()}/${dt.getMonth() + 1}`);
      }
      const discoveredCounts = keys.map(
        (k) => statsRecords.filter((r) => r.woundDiscoveredDate === k).length
      );
      const healedCounts = keys.map((k) => statsRecords.filter((r) => r.healedDate === k).length);
      return {
        labels,
        datasets: [
          {
            label: 'พบแผลใหม่ (ราย)',
            data: discoveredCounts,
            backgroundColor: '#0E5A6D',
            borderRadius: 4,
          },
          {
            label: 'แผลหาย (ราย)',
            data: healedCounts,
            backgroundColor: '#2E8B57',
            borderRadius: 4,
          },
        ],
      };
    }

    if (period === 'monthly') {
      const [yStr, mStr] = selectedMonth.split('-');
      const year = Number(yStr);
      const month = Number(mStr);
      const daysInMonth = new Date(year, month, 0).getDate();
      const labels: string[] = [];
      const discoveredCounts: number[] = [];
      const healedCounts: number[] = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const dayStr = String(day).padStart(2, '0');
        const iso = `${selectedMonth}-${dayStr}`;
        labels.push(String(day));
        discoveredCounts.push(statsRecords.filter((r) => r.woundDiscoveredDate === iso).length);
        healedCounts.push(statsRecords.filter((r) => r.healedDate === iso).length);
      }

      return {
        labels,
        datasets: [
          {
            label: 'พบแผลใหม่รายวัน',
            data: discoveredCounts,
            backgroundColor: '#0E5A6D',
            borderRadius: 3,
          },
          {
            label: 'แผลหายรายวัน',
            data: healedCounts,
            backgroundColor: '#2E8B57',
            borderRadius: 3,
          },
        ],
      };
    }

    const discoveredByMonth = THAI_MONTHS.map((_, idx) => {
      const prefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      return statsRecords.filter((r) => r.woundDiscoveredDate.startsWith(prefix)).length;
    });
    const healedByMonth = THAI_MONTHS.map((_, idx) => {
      const prefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      return statsRecords.filter((r) => r.healedDate && r.healedDate.startsWith(prefix)).length;
    });

    return {
      labels: THAI_MONTHS,
      datasets: [
        {
          label: 'พบแผลใหม่รายเดือน',
          data: discoveredByMonth,
          backgroundColor: '#0E5A6D',
          borderRadius: 4,
        },
        {
          label: 'แผลหายรายเดือน',
          data: healedByMonth,
          backgroundColor: '#2E8B57',
          borderRadius: 4,
        },
      ],
    };
  }, [statsRecords, period, selectedDate, selectedMonth, selectedYear]);

  // Grading Doughnut Chart (Muted Clinical Palette for PI Stages & IAD Categories)
  const gradingData = useMemo(() => {
    const matchesGrading = (raw: string, stage: string) => {
      if (!raw) return false;
      if (stage === 'Deep Tissue Injury / DTI') {
        return raw.includes('Deep Tissue Injury') || raw.includes('DTPI') || raw.includes('DTI');
      }
      return raw.includes(stage);
    };
    const counts = GRADING_OPTIONS.map(
      (stage) => filteredStats.filter((r) => matchesGrading(r.grading || '', stage)).length
    );
    return {
      labels: GRADING_OPTIONS,
      datasets: [
        {
          data: counts,
          backgroundColor: [
            '#3B82A6',
            '#0E5A6D',
            '#D97706',
            '#B91C1C',
            '#6B4C9A',
            '#9F1239',
            '#2E8B57',
            '#14B8A6',
            '#0284C7',
          ],
          borderWidth: 2,
          borderColor: '#FFFFFF',
        },
      ],
    };
  }, [filteredStats]);

  // Top Anatomical Sites Bar Chart (splits multi-select values cleanly)
  const siteData = useMemo(() => {
    const map = new Map<string, number>();
    filteredStats.forEach((r) => {
      const sites = (r.anatomicalSite || '')
        .split(/[,|]/)
        .map((s) => s.trim().replace(/^(PI|IAD):\s*/i, '').split(' (')[0])
        .filter(Boolean);
      sites.forEach((siteName) => {
        map.set(siteName, (map.get(siteName) || 0) + 1);
      });
    });
    const sorted = Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);

    return {
      labels: sorted.map(([k]) => k),
      datasets: [
        {
          label: 'จำนวนแผลตามตำแหน่ง',
          data: sorted.map(([, v]) => v),
          backgroundColor: '#1E4E68',
          borderRadius: 4,
        },
      ],
    };
  }, [filteredStats]);

  // Braden Risk Distribution
  const bradenDistData = useMemo(() => {
    const buckets = [
      { label: 'สูงมาก (6-9)', test: (s: number) => s <= 9, color: '#991B1B' },
      { label: 'สูง (10-12)', test: (s: number) => s >= 10 && s <= 12, color: '#C2410C' },
      { label: 'ปานกลาง (13-14)', test: (s: number) => s >= 13 && s <= 14, color: '#B45309' },
      { label: 'เริ่มเสี่ยง (15-18)', test: (s: number) => s >= 15 && s <= 18, color: '#0E5A6D' },
      { label: 'ไม่เสี่ยง (19-23)', test: (s: number) => s >= 19, color: '#15803D' },
    ];
    return {
      labels: buckets.map((b) => b.label),
      datasets: [
        {
          label: 'จำนวนผู้ป่วย (ราย)',
          data: buckets.map((b) => filteredStats.filter((r) => b.test(r.bradenScore)).length),
          borderColor: '#0E5A6D',
          backgroundColor: 'rgba(14, 90, 109, 0.1)',
          fill: true,
          tension: 0.3,
          pointBackgroundColor: buckets.map((b) => b.color),
          pointRadius: 5,
        },
      ],
    };
  }, [filteredStats]);

  const periodLabel = showAllTime
    ? 'ข้อมูลทั้งหมดทุกช่วงเวลา'
    : period === 'daily'
    ? `รายวัน (${selectedDate})`
    : period === 'monthly'
    ? `รายเดือน (${selectedMonth})`
    : `รายปี (${selectedYear})`;

  return (
    <div className="space-y-6">
      {/* Control Toolbar — Clear & Easy Period Selection */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#EDF2F5] rounded-lg">
            {(
              [
                { id: 'daily', label: 'รายวัน' },
                { id: 'monthly', label: 'รายเดือน' },
                { id: 'yearly', label: 'รายปี' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPeriod(tab.id);
                  setShowAllTime(false);
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  !showAllTime && period === tab.id
                    ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                    : 'text-[#486581] hover:text-[#102A43]'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowAllTime(true)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                showAllTime
                  ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                  : 'text-[#486581] hover:text-[#102A43]'
              }`}
            >
              ทั้งหมด
            </button>
          </div>

          {!showAllTime && (
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="w-4 h-4 text-[#627D98]" />
              {period === 'daily' && (
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg min-h-[38px]"
                />
              )}
              {period === 'monthly' && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg min-h-[38px]"
                />
              )}
              {period === 'yearly' && (
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="px-3 py-1.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg min-h-[38px]"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      ปี {yr}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              isAdminActive ? onOpenRegistry() : onRequireAdmin('ดูทะเบียนรายชื่อผู้ป่วย 16 ช่อง')
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg hover:bg-[#EDF2F5] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {isAdminActive ? (
              <ClipboardList className="w-3.5 h-3.5 text-[#0E5A6D]" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[#627D98]" />
            )}
            ดูทะเบียน 16 ช่อง
          </button>
          <button
            type="button"
            onClick={() =>
              isAdminActive
                ? onExportCsv(filteredRecords, `ccu_dashboard_${period}`)
                : onRequireAdmin('ดึงข้อมูลเป็นไฟล์สรุปแยก (CSV)')
            }
            disabled={isAdminActive && filteredRecords.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {isAdminActive ? (
              <Download className="w-3.5 h-3.5 text-[#486581]" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[#627D98]" />
            )}
            {isAdminActive ? `ส่งออก CSV (${filteredRecords.length})` : 'ส่งออก CSV (Admin)'}
          </button>
          <button
            type="button"
            onClick={() =>
              isAdminActive
                ? onOpenGoogleSheetsSync(filteredRecords, `แดชบอร์ดสถิติ (${periodLabel})`)
                : onRequireAdmin('ดึงข้อมูลเป็นไฟล์สรุปแยก (Google Sheet)')
            }
            disabled={isAdminActive && filteredRecords.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {isAdminActive ? (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            {isAdminActive
              ? `บันทึกลง Google Sheet (${filteredRecords.length})`
              : 'Google Sheet (Admin)'}
          </button>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            บันทึกเคสใหม่
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white border border-[#DCE4EC] rounded-xl p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#486581]">
              <span>ผู้ป่วยแผลกดทับ ({periodLabel})</span>
              <Users className="w-4 h-4 text-[#0E5A6D]" />
            </div>
            <div className="text-3xl font-bold text-[#0F2942] tabular-nums">{kpis.total}</div>
            <div className="text-xs text-[#627D98] tabular-nums">
              กำลังดูแล {kpis.active} ราย · หายแล้ว {kpis.healed} ราย
            </div>
          </div>

          <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#486581]">
              <span>แหล่งที่เกิดแผล (รพ. / ศูนย์ฯ / บ้าน)</span>
              <AlertCircle className="w-4 h-4 text-[#B45309]" />
            </div>
            <div className="text-3xl font-bold text-[#0F2942] tabular-nums">
              {kpis.hospitalAcquired}
              <span className="text-base font-normal text-[#627D98] ml-1.5">ราย (รพ.)</span>
            </div>
            <div className="text-xs text-[#627D98] tabular-nums">
              บ้าน {kpis.homeOrigin} · ศูนย์ดูแลผู้ป่วย {kpis.careCenterOrigin} · รพ.{' '}
              {kpis.total > 0 ? Math.round((kpis.hospitalAcquired / kpis.total) * 100) : 0}%
            </div>
          </div>

          <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#486581]">
              <span>Braden Scale เฉลี่ย</span>
              <TrendingDown className="w-4 h-4 text-[#B91C1C]" />
            </div>
            <div className="text-3xl font-bold text-[#0F2942] tabular-nums">
              {kpis.avgBraden}
              <span className="text-base font-normal text-[#627D98] ml-1">/ 23</span>
            </div>
            <div className="text-xs text-[#B91C1C] font-medium tabular-nums">
              กลุ่มเสี่ยงสูง/สูงมาก (≤12): {kpis.highRiskCount} ราย
            </div>
          </div>

          <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#486581]">
              <span>PUSH Tool 3.0 เฉลี่ย & อัตราหาย</span>
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
            </div>
            <div className="text-3xl font-bold text-[#0F2942] tabular-nums">
              {kpis.avgPush}
              <span className="text-base font-normal text-[#627D98] ml-1">/ 17</span>
            </div>
            <div className="text-xs text-[#15803D] font-medium tabular-nums">
              อัตราแผลหายในกลุ่มนี้: {kpis.healingRate}%
            </div>
          </div>
        </div>
      )}

      {/* Charts Grid */}
      {statsRecords.length === 0 && !loading ? (
        <div className="bg-white border border-[#DCE4EC] rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-[#0F2942]">
            ยังไม่มีข้อมูลทะเบียนแผลกดทับในระบบ CCU
          </h3>
          <p className="text-sm text-[#486581] max-w-md mx-auto leading-relaxed">
            เริ่มต้นบันทึกข้อมูลผู้ป่วยรายแรกด้วยแบบประเมิน Braden Scale และ PUSH Tool 3.0
            ระบบจะคำนวณสถิติและแสดงกราฟให้อัตโนมัติ
          </p>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            บันทึกข้อมูลผู้ป่วยรายแรก
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Trend Chart */}
          <div className="lg:col-span-8 bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">
                แนวโน้มอุบัติการณ์แผลกดทับและจำนวนแผลหาย (
                {period === 'daily'
                  ? '14 วันย้อนหลัง'
                  : period === 'monthly'
                  ? `รายวันเดือน ${selectedMonth}`
                  : `รายเดือนปี ${selectedYear}`}
                )
              </h3>
              <p className="text-xs text-[#627D98]">
                เปรียบเทียบจำนวนผู้ป่วยพบแผลใหม่กับผู้ป่วยที่แผลปิด/หายแล้ว
              </p>
            </div>
            <div className="h-72">
              <Bar
                data={trendData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'top', align: 'end' },
                  },
                  scales: {
                    y: {
                      beginAtZero: true,
                      ticks: { stepSize: 1, precision: 0 },
                      grid: { color: '#EDF2F5' },
                    },
                    x: {
                      grid: { display: false },
                    },
                  },
                }}
              />
            </div>
          </div>

          {/* Grading Doughnut */}
          <div className="lg:col-span-4 bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">สัดส่วนระดับความรุนแรง (Grading)</h3>
              <p className="text-xs text-[#627D98]">{periodLabel}</p>
            </div>
            <div className="h-72 flex items-center justify-center">
              {filteredStats.length === 0 ? (
                <p className="text-xs text-[#829AB1]">ไม่มีเคสในช่วงเวลาที่เลือก</p>
              ) : (
                <Doughnut
                  data={gradingData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '64%',
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { boxWidth: 10, font: { size: 11 } },
                      },
                    },
                  }}
                />
              )}
            </div>
          </div>

          {/* Top Sites Horizontal Bar */}
          <div className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">ตำแหน่งที่พบแผลกดทับบ่อยที่สุด</h3>
              <p className="text-xs text-[#627D98]">จำแนกตามตำแหน่งกายวิภาค ({periodLabel})</p>
            </div>
            <div className="h-64">
              {filteredStats.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#829AB1]">
                  ไม่มีเคสในช่วงเวลาที่เลือก
                </div>
              ) : (
                <Bar
                  data={siteData}
                  options={{
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      x: {
                        beginAtZero: true,
                        ticks: { stepSize: 1, precision: 0 },
                        grid: { color: '#EDF2F5' },
                      },
                      y: { grid: { display: false } },
                    },
                  }}
                />
              )}
            </div>
          </div>

          {/* Braden Risk Distribution */}
          <div className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">
                การกระจายระดับความเสี่ยง Braden Scale
              </h3>
              <p className="text-xs text-[#627D98]">คะแนนยิ่งต่ำ ความเสี่ยงต่อการเกิดแผลกดทับยิ่งสูง</p>
            </div>
            <div className="h-64">
              {filteredStats.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#829AB1]">
                  ไม่มีเคสในช่วงเวลาที่เลือก
                </div>
              ) : (
                <Line
                  data={bradenDistData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      y: {
                        beginAtZero: true,
                        ticks: { stepSize: 1, precision: 0 },
                        grid: { color: '#EDF2F5' },
                      },
                      x: { grid: { display: false } },
                    },
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Non-admin note for summary file export */}
      {!isAdminActive && (
        <div className="bg-white border border-[#DCE4EC] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-[#486581]">
            <Lock className="w-4 h-4 text-[#0E5A6D] shrink-0" />
            <span>
              แผนภูมิภาพรวมสถิติแสดงผลรวมทั้งหมดโดยไม่เปิดเผยรายชื่อผู้ป่วย · การดูทะเบียนรายชื่อ (HN) หรือดึงข้อมูลเป็นไฟล์สรุปแยก (CSV / Google Sheet) ต้องยืนยันสิทธิ์ผู้ดูแลระบบ (Admin)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onRequireAdmin('ดึงข้อมูลไฟล์สรุปแยกและดูรายชื่อผู้ป่วย')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2942] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg hover:bg-[#EDF2F5] whitespace-nowrap shrink-0"
          >
            <Shield className="w-3.5 h-3.5 text-[#0E5A6D]" />
            เข้าสู่ระบบ Admin เพื่อดึงไฟล์สรุป
          </button>
        </div>
      )}

      {/* High-Priority Active Watchlist (Admin Only — contains patient HN & name) */}
      {isAdminActive && filteredRecords.filter((r) => r.status === 'active').length > 0 && (
        <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE4EC] bg-[#F8FAFC] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">
                ผู้ป่วยที่กำลังติดตามดูแลแผลอยู่ในช่วงเวลาที่เลือก
              </h3>
              <p className="text-xs text-[#627D98]">
                คลิกที่รายชื่อเพื่อประเมินซ้ำ PUSH Tool 3.0 หรือบันทึกวันแผลหาย
              </p>
            </div>
            <span className="text-xs font-mono text-[#486581] tabular-nums">
              {filteredRecords.filter((r) => r.status === 'active').length} เคส
            </span>
          </div>
          <div className="divide-y divide-[#EDF2F5]">
            {filteredRecords
              .filter((r) => r.status === 'active')
              .slice(0, 6)
              .map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onInspectRecord(rec)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#F3F8FA] transition-colors flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#102A43]">
                      <span className="font-mono text-[#0E5A6D] font-semibold tabular-nums">
                        {rec.hn}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{rec.patientName}</span>
                    </div>
                    <div className="text-xs text-[#627D98] truncate">
                      {rec.anatomicalSite} · {rec.grading} · พบแผล {rec.woundDiscoveredDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-6 text-xs tabular-nums shrink-0">
                    <div className="text-right">
                      <div className="text-[#829AB1]">Braden</div>
                      <div
                        className={`font-semibold ${
                          rec.bradenScore <= 12 ? 'text-[#B91C1C]' : 'text-[#102A43]'
                        }`}
                      >
                        {rec.bradenScore}/23
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[#829AB1]">PUSH 3.0</div>
                      <div className="font-semibold text-[#0E5A6D]">{rec.pushScore}/17</div>
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
