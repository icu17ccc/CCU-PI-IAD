import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL, GRADING_OPTIONS } from '../constants/clinicalData';
import { signInAsGoogleAdmin } from '../lib/firebase';
import { logAuditEvent } from '../services/woundService';
import type {
  AuditLog,
  PatientWoundRecord,
  StaffSession,
  WoundOriginType,
} from '../types/clinical';

interface AdminConsoleViewProps {
  session: StaffSession;
  firebaseAdminVerified: boolean;
  adminPromptReason?: string;
  records: PatientWoundRecord[];
  auditLogs: AuditLog[];
  onUpgradeToAdmin: (
    adminToken: string | undefined,
    adminExpiresAt: number | undefined,
    username: string,
    firebaseAdminVerified: boolean
  ) => void;
  onInspectRecord: (record: PatientWoundRecord) => void;
  onExportCsv: (filtered: PatientWoundRecord[], label: string) => void;
  onOpenGoogleSheetsSync: (filtered: PatientWoundRecord[], label: string) => void;
  onDeleteAllRecords: () => Promise<void>;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  session,
  firebaseAdminVerified,
  adminPromptReason,
  records,
  auditLogs,
  onUpgradeToAdmin,
  onInspectRecord,
  onExportCsv,
  onOpenGoogleSheetsSync,
  onDeleteAllRecords,
}) => {
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [tokenValid, setTokenValid] = useState(false);
  const [authError, setAuthError] = useState('');

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [nurseIdQuery, setNurseIdQuery] = useState('');
  const [hnQuery, setHnQuery] = useState('');
  const [gradingFilter, setGradingFilter] = useState('all');
  const [originFilter, setOriginFilter] = useState<'all' | WoundOriginType>('all');
  const [activeSubTab, setActiveSubTab] = useState<'records' | 'audit'>('records');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function checkAdminToken() {
      if (session.role !== 'admin') {
        setTokenValid(false);
        return;
      }
      if (!session.adminToken) {
        setTokenValid(firebaseAdminVerified);
        return;
      }
      try {
        const res = await fetch('/api/admin/verify', {
          headers: { Authorization: `Bearer ${session.adminToken}` },
        });
        if (!cancelled) {
          setTokenValid(res.ok || firebaseAdminVerified);
        }
      } catch {
        if (!cancelled) setTokenValid(firebaseAdminVerified);
      }
    }
    checkAdminToken();
    return () => {
      cancelled = true;
    };
  }, [session.role, session.adminToken, firebaseAdminVerified]);

  const handleGoogleAdminUnlock = async () => {
    setAuthError('');
    setVerifying(true);
    try {
      const adminUserObj = await signInAsGoogleAdmin();
      const adminId = adminUserObj.email || session.employeeId || 'admin';
      await logAuditEvent({
        action: 'ADMIN_LOGIN',
        actorRole: 'admin',
        actorEmployeeId: `ADMIN:${adminId}`,
        recordId: '-',
        hn: '-',
        summary: `ปลดล็อกสิทธิ์ผู้ดูแลระบบ (${adminId}) สำหรับดึงข้อมูลย้อนหลัง`,
      });
      onUpgradeToAdmin(session.adminToken, session.adminExpiresAt, adminId, true);
      setTokenValid(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ไม่สามารถยืนยันสิทธิ์ Google Admin ได้');
    } finally {
      setVerifying(false);
    }
  };

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setVerifying(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: adminUser.trim(),
          password: adminPass,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        expiresAt?: number;
        username?: string;
        error?: string;
      };

      if (!res.ok || !data.token || !data.expiresAt) {
        setAuthError(data.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        return;
      }

      if (!firebaseAdminVerified) {
        onUpgradeToAdmin(data.token, data.expiresAt, data.username || 'admin', false);
        setTokenValid(true);
        setAdminPass('');
        return;
      }

      await logAuditEvent({
        action: 'ADMIN_LOGIN',
        actorRole: 'admin',
        actorEmployeeId: `ADMIN:${data.username || 'admin'}`,
        recordId: '-',
        hn: '-',
        summary: `ปลดล็อกสิทธิ์ผู้ดูแลระบบ (${data.username || 'admin'}) สำหรับดึงข้อมูลย้อนหลัง`,
      });

      onUpgradeToAdmin(data.token, data.expiresAt, data.username || 'admin', true);
      setTokenValid(true);
      setAdminPass('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการยืนยันตัวตน');
    } finally {
      setVerifying(false);
    }
  };

  const historicalRecords = useMemo(() => {
    return records.filter((r) => {
      if (fromDate && r.woundDiscoveredDate < fromDate) return false;
      if (toDate && r.woundDiscoveredDate > toDate) return false;
      if (
        nurseIdQuery.trim() &&
        !r.nurseEmployeeId.toLowerCase().includes(nurseIdQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (hnQuery.trim() && !r.hn.toLowerCase().includes(hnQuery.trim().toLowerCase())) {
        return false;
      }
      if (gradingFilter !== 'all') {
        const g = r.grading || '';
        const matched =
          gradingFilter === 'Deep Tissue Injury / DTI'
            ? g.includes('Deep Tissue Injury') || g.includes('DTPI') || g.includes('DTI')
            : g.includes(gradingFilter);
        if (!matched) return false;
      }
      if (originFilter !== 'all' && r.woundOriginType !== originFilter) return false;
      return true;
    });
  }, [records, fromDate, toDate, nurseIdQuery, hnQuery, gradingFilter, originFilter]);

  if (session.role !== 'admin' || !firebaseAdminVerified || !tokenValid) {
    return (
      <div className="max-w-md mx-auto my-8 bg-white border border-[#DCE4EC] rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#EDF2F5] text-[#0F2942]">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F2942]">ระบบผู้ดูแลระบบ (Admin Console)</h2>
            <p className="text-xs text-[#627D98]">
              การดึงข้อมูลเป็นไฟล์สรุปแยกและดูรายชื่อผู้ป่วยย้อนหลังจำกัดสิทธิ์เฉพาะ Admin เท่านั้น
            </p>
          </div>
        </div>

        {adminPromptReason && (
          <div className="p-3 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] text-xs text-[#0F2942]">
            กรุณายืนยันสิทธิ์ผู้ดูแลระบบ (Admin) เพื่อ <span className="font-semibold">{adminPromptReason}</span>
          </div>
        )}

        {session.role === 'admin' && !firebaseAdminVerified && (
          <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] leading-relaxed">
            ตรวจสอบรหัสผ่าน Admin ถูกต้องแล้ว · กรุณากดยืนยันบัญชี Google Admin ({BOOTSTRAPPED_ADMIN_EMAIL}) ด้านล่างเพื่อเปิดสิทธิ์ดึงไฟล์ข้อมูลผู้ป่วย
          </div>
        )}

        <button
          type="button"
          disabled={verifying}
          onClick={handleGoogleAdminUnlock}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] disabled:opacity-50 min-h-[44px]"
        >
          <ShieldCheck className="w-4 h-4" />
          {verifying
            ? 'กำลังยืนยันสิทธิ์ Google Admin...'
            : `ยืนยันสิทธิ์ Admin ด้วย Google (${BOOTSTRAPPED_ADMIN_EMAIL})`}
        </button>

        {session.role !== 'admin' && (
          <>
            <div className="relative flex py-0.5 items-center">
              <div className="flex-grow border-t border-[#E2E8F0]" />
              <span className="shrink mx-3 text-[11px] text-[#829AB1]">หรือตรวจสอบรหัสผ่าน</span>
              <div className="flex-grow border-t border-[#E2E8F0]" />
            </div>

            <form onSubmit={handleAdminUnlock} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#334E68] mb-1">Username</label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="admin"
                  className="w-full px-3 py-2.5 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334E68] mb-1">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2.5 text-sm font-mono border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={verifying}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#193B5C] disabled:opacity-50 min-h-[44px]"
              >
                <KeyRound className="w-4 h-4" />
                {verifying ? 'กำลังตรวจสอบสิทธิ์...' : 'ตรวจสอบรหัสผ่าน Admin'}
              </button>
            </form>
          </>
        )}

        {authError && (
          <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {authError}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Admin Header */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#EBF5F7] text-[#0E5A6D]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#0F2942]">ศูนย์ดึงข้อมูลย้อนหลัง & ผู้ดูแลระบบ</h2>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                <Unlock className="w-3.5 h-3.5" />
                สิทธิ์ผู้ดูแลระบบยืนยันแล้ว
              </span>
            </div>
            <p className="text-xs text-[#627D98]">
              ดึงข้อมูลผู้ป่วยย้อนหลัง ตรวจสอบประวัติการประเมินโดยพยาบาล และส่งออกรายงานผู้บริหาร (CSV)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#EDF2F5] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubTab('records')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'records'
                  ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                  : 'text-[#486581]'
              }`}
            >
              ดึงข้อมูลย้อนหลัง ({historicalRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('audit')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeSubTab === 'audit'
                  ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                  : 'text-[#486581]'
              }`}
            >
              ประวัติการใช้งาน ({auditLogs.length})
            </button>
          </div>
          {records.length > 0 && !confirmClearAll && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              ล้างข้อมูลทั้งหมด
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
            onClick={() => onExportCsv(historicalRecords, 'ccu_executive_historical_report')}
            disabled={historicalRecords.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#193B5C] disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            ส่งออกรายงานผู้บริหาร CSV
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenGoogleSheetsSync(historicalRecords, 'รายงานผู้บริหาร (ข้อมูลย้อนหลัง CCU)')
            }
            disabled={historicalRecords.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            บันทึกลง Google Sheet ({historicalRecords.length})
          </button>
        </div>
      </div>

      {activeSubTab === 'records' ? (
        <>
          {/* Historical Filter Panel */}
          <div className="bg-white border border-[#DCE4EC] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">ตั้งแต่วันที่พบแผล</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">ถึงวันที่พบแผล</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">ค้นหา HN</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#829AB1] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={hnQuery}
                  onChange={(e) => setHnQuery(e.target.value)}
                  placeholder="HN ผู้ป่วย"
                  className="w-full pl-8 pr-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">รหัสพนักงานพยาบาล</label>
              <input
                type="text"
                value={nurseIdQuery}
                onChange={(e) => setNurseIdQuery(e.target.value)}
                placeholder="เช่น RN-1042"
                className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">Grading</label>
              <select
                value={gradingFilter}
                onChange={(e) => setGradingFilter(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="all">ทุก Stage</option>
                {GRADING_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#627D98] mb-1">แหล่งที่เกิด</label>
              <select
                value={originFilter}
                onChange={(e) => setOriginFilter(e.target.value as 'all' | WoundOriginType)}
                className="w-full px-2.5 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="all">ทั้งหมด</option>
                <option value="hospital">โรงพยาบาล</option>
                <option value="care_center">ศูนย์ดูแลผู้ป่วย</option>
                <option value="home">บ้าน</option>
              </select>
            </div>
          </div>

          {/* Historical Results Table */}
          <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto clinical-scroll">
              <table className="w-full text-left border-collapse min-w-[1100px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#DCE4EC] text-[11px] font-semibold text-[#334E68]">
                    <th className="py-3.5 px-3 text-center w-12">ลำดับ</th>
                    <th className="py-3.5 px-3">HN</th>
                    <th className="py-3.5 px-3">ชื่อผู้ป่วย</th>
                    <th className="py-3.5 px-3">วันที่พบแผล</th>
                    <th className="py-3.5 px-3">แหล่งเกิดแผล</th>
                    <th className="py-3.5 px-3">ตำแหน่ง · Grading</th>
                    <th className="py-3.5 px-3 text-right">Braden</th>
                    <th className="py-3.5 px-3 text-right">PUSH 3.0</th>
                    <th className="py-3.5 px-3">รหัสพยาบาลผู้บันทึก</th>
                    <th className="py-3.5 px-3">วันที่แผลหาย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F5] text-xs text-[#243B53]">
                  {historicalRecords.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-[#829AB1]">
                        ไม่พบข้อมูลย้อนหลังตามเงื่อนไขที่กำหนด
                      </td>
                    </tr>
                  ) : (
                    historicalRecords.map((rec, i) => (
                      <tr
                        key={rec.id}
                        onClick={() => onInspectRecord(rec)}
                        className="even:bg-[#FAFCFD] hover:bg-[#EBF5F7]/65 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 text-center font-mono text-[#627D98] tabular-nums">
                          {i + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-[#0E5A6D] tabular-nums">
                          {rec.hn}
                        </td>
                        <td className="py-3 px-3 font-medium text-[#102A43]">{rec.patientName}</td>
                        <td className="py-3 px-3 font-mono tabular-nums">
                          {rec.woundDiscoveredDate}
                        </td>
                        <td className="py-3 px-3">{rec.woundOriginDetail}</td>
                        <td className="py-3 px-3">
                          {rec.anatomicalSite} · {rec.grading}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                          {rec.bradenScore}/23
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-[#0E5A6D] tabular-nums">
                          {rec.pushScore}/17
                        </td>
                        <td className="py-3 px-3 font-mono text-[#486581]">{rec.nurseEmployeeId}</td>
                        <td className="py-3 px-3 font-mono tabular-nums">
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
        </>
      ) : (
        /* Audit Trail */
        <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE4EC] bg-[#F8FAFC] flex items-center gap-2 text-xs font-semibold text-[#334E68]">
            <History className="w-4 h-4 text-[#0E5A6D]" />
            <span>บันทึกประวัติการใช้งาน การแก้ไข และการส่งออกรายงาน (Audit Trail)</span>
          </div>
          <div className="divide-y divide-[#EDF2F5]">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#829AB1]">ยังไม่มีประวัติกิจกรรมในระบบ</div>
            ) : (
              auditLogs.slice(0, 100).map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-[#102A43]">{log.summary}</div>
                    <div className="text-[#627D98] font-mono">
                      {log.action} · ผู้ปฏิบัติงาน: {log.actorEmployeeId} ({log.actorRole})
                    </div>
                  </div>
                  <div className="text-[#829AB1] font-mono tabular-nums">
                    {log.createdAt &&
                    typeof (log.createdAt as { toDate?: () => Date }).toDate === 'function'
                      ? (log.createdAt as { toDate: () => Date }).toDate().toLocaleString('th-TH')
                      : 'เพิ่งบันทึก'}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
