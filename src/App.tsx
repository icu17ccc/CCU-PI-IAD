import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Lock,
  LogOut,
  Menu,
  Plus,
  Shield,
  X,
} from 'lucide-react';
import { AccessGate } from './components/AccessGate';
import { AdminConsoleView } from './components/AdminConsoleView';
import { AssessmentFormModal } from './components/AssessmentFormModal';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  GoogleSheetsSyncModal,
  type GoogleSheetsSyncResult,
} from './components/GoogleSheetsSyncModal';
import { ReferenceGuidesView } from './components/ReferenceGuidesView';
import { RegistryTableView } from './components/RegistryTableView';
import { WoundDetailDrawer } from './components/WoundDetailDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  auth,
  checkIsFirebaseAdmin,
  clearSheetsAccessToken,
  testConnection,
} from './lib/firebase';
import {
  addPushFollowUp,
  createWoundRecord,
  deleteAllWoundRecords,
  deleteWoundRecord,
  logAuditEvent,
  subscribeAuditLogs,
  subscribeWoundRecords,
  subscribeWoundStats,
  syncMissingWoundStats,
  updateWoundRecord,
} from './services/woundService';
import type {
  AuditLog,
  PatientWoundInput,
  PatientWoundRecord,
  PushHistoryEntry,
  StaffSession,
  WoundStatRecord,
} from './types/clinical';
import { exportRegistryToCsv } from './utils/csvExport';

type NavTab = 'dashboard' | 'registry' | 'reference' | 'admin';

interface ShiftSubmittedItem {
  hn: string;
  patientName: string;
  grading: string;
  bradenScore: number;
  pushScore: number;
  savedAt: string;
}

function MainApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseAdminVerified, setFirebaseAdminVerified] = useState(false);
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [connectionWarning, setConnectionWarning] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [records, setRecords] = useState<PatientWoundRecord[]>([]);
  const [woundStats, setWoundStats] = useState<WoundStatRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [shiftSubmittedCases, setShiftSubmittedCases] = useState<ShiftSubmittedItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [adminPromptReason, setAdminPromptReason] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PatientWoundRecord | null>(null);
  const [inspectingRecord, setInspectingRecord] = useState<PatientWoundRecord | null>(null);
  const [sheetsSyncTarget, setSheetsSyncTarget] = useState<{
    records: PatientWoundRecord[];
    label: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState('');

  const isAdminActive = Boolean(staffSession?.role === 'admin' && firebaseAdminVerified);

  useEffect(() => {
    testConnection().then((res) => {
      if (!res.ok && res.error) {
        setConnectionWarning(res.error);
      }
    });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setFirebaseAdminVerified(false);
        setStaffSession(null);
        setRecords([]);
        setWoundStats([]);
        setAuditLogs([]);
        setShiftSubmittedCases([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!firebaseUser) {
      setFirebaseAdminVerified(false);
      return;
    }
    checkIsFirebaseAdmin(firebaseUser).then((ok) => {
      if (!cancelled) {
        setFirebaseAdminVerified(ok);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setWoundStats([]);
      setStatsLoading(false);
      return;
    }

    setStatsLoading(true);
    const unsubStats = subscribeWoundStats(
      (items) => {
        setWoundStats(items);
        setStatsLoading(false);
      },
      () => {
        setStatsLoading(false);
      }
    );

    return () => {
      unsubStats();
    };
  }, [authReady, firebaseUser]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdminActive) {
      setRecords([]);
      setAuditLogs([]);
      setDataError('');
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    setDataError('');

    const unsubWounds = subscribeWoundRecords(
      true,
      (items) => {
        setRecords(items);
        setDataLoading(false);
        setInspectingRecord((prev) =>
          prev ? items.find((item) => item.id === prev.id) || null : null
        );
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );

    const unsubAudit = subscribeAuditLogs(
      true,
      (logs) => {
        setAuditLogs(logs);
      },
      () => {}
    );

    return () => {
      unsubWounds();
      unsubAudit();
    };
  }, [authReady, firebaseUser, isAdminActive]);

  useEffect(() => {
    if (!isAdminActive || records.length === 0 || statsLoading) return;
    syncMissingWoundStats(records, woundStats).catch(() => {});
  }, [isAdminActive, records, woundStats, statsLoading]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? '' : curr));
    }, 3500);
  };

  const handleSaveRecord = async (payload: PatientWoundInput, editingId?: string) => {
    if (!staffSession) return;
    if (editingId) {
      await updateWoundRecord(editingId, payload, staffSession.role, staffSession.employeeId);
      showToast(`อัปเดตข้อมูล HN ${payload.hn} เรียบร้อยแล้ว`);
    } else {
      await createWoundRecord(payload, staffSession.role);
      setShiftSubmittedCases((prev) => [
        {
          hn: payload.hn,
          patientName: payload.patientName,
          grading: payload.grading,
          bradenScore: payload.bradenScore,
          pushScore: payload.pushScore,
          savedAt: new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
        ...prev,
      ]);
      showToast(`บันทึกทะเบียนแผล HN ${payload.hn} ลงฐานข้อมูล Firebase แล้ว`);
    }
  };

  const handleAddPushFollowUp = async (record: PatientWoundRecord, entry: PushHistoryEntry) => {
    if (!staffSession) return;
    await addPushFollowUp(record, entry, staffSession.role);
    showToast(`บันทึกผลประเมิน PUSH Tool 3.0 (${entry.totalScore}/17) สำหรับ HN ${record.hn} แล้ว`);
  };

  const handleDeleteRecord = async (record: PatientWoundRecord) => {
    if (!staffSession) return;
    await deleteWoundRecord(record, staffSession.role, staffSession.employeeId);
    showToast(`ลบรายการ HN ${record.hn} เรียบร้อยแล้ว`);
  };

  const handleDeleteAllRecords = async () => {
    if (!staffSession || records.length === 0) return;
    const count = await deleteAllWoundRecords(
      records,
      staffSession.role,
      staffSession.employeeId
    );
    setInspectingRecord(null);
    showToast(`ลบข้อมูลเดิมทั้งหมด (${count} รายการ) เรียบร้อยแล้ว`);
  };

  const handleExportCsv = async (filtered: PatientWoundRecord[], label: string) => {
    if (!staffSession || filtered.length === 0) return;
    const filename = exportRegistryToCsv(filtered, label);
    await logAuditEvent({
      action: 'EXPORT_CSV',
      actorRole: staffSession.role,
      actorEmployeeId: staffSession.employeeId,
      recordId: '-',
      hn: '-',
      summary: `ส่งออกไฟล์รายงาน CSV (${filename}) จำนวน ${filtered.length} รายการ`,
    });
    showToast(`ดาวน์โหลดรายงาน ${filename} (${filtered.length} รายการ) แล้ว`);
  };

  const handleOpenGoogleSheetsSync = (filtered: PatientWoundRecord[], label: string) => {
    if (!staffSession || filtered.length === 0) return;
    setSheetsSyncTarget({ records: filtered, label });
  };

  const handleGoogleSheetsSynced = async (result: GoogleSheetsSyncResult) => {
    if (!staffSession) return;
    await logAuditEvent({
      action: 'EXPORT_CSV',
      actorRole: staffSession.role,
      actorEmployeeId: staffSession.employeeId,
      recordId: '-',
      hn: '-',
      summary: `บันทึกลง Google Sheets (${result.spreadsheetTitle} / แท็บ ${result.sheetTitle}) จำนวน ${result.rowsWritten} รายการ`,
    });
    showToast(
      `บันทึกลง Google Sheets "${result.spreadsheetTitle}" (${result.rowsWritten} รายการ) แล้ว`
    );
  };

  const handleSwitchShift = async () => {
    const wasAdmin = staffSession?.role === 'admin';
    if (staffSession?.role === 'admin' && staffSession.adminToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${staffSession.adminToken}` },
      }).catch(() => {});
    }
    clearSheetsAccessToken();
    setShiftSubmittedCases([]);
    setAdminPromptReason('');
    setStaffSession(null);
    setActiveTab('dashboard');
    if (wasAdmin) {
      await signOut(auth).catch(() => {});
    }
  };

  const handleFullSignOut = async () => {
    await handleSwitchShift();
    await signOut(auth).catch(() => {});
  };

  if (!authReady || !firebaseUser || !staffSession) {
    return (
      <AccessGate
        firebaseUser={firebaseUser}
        authLoading={!authReady}
        onStartSession={(session) => {
          setStaffSession(session);
          if (session.firebaseAdminVerified) {
            setFirebaseAdminVerified(true);
          }
        }}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'แดชบอร์ดสถิติ CCU', icon: BarChart3 },
    { id: 'registry', label: 'ทะเบียนติดตามแผล', icon: ClipboardList },
    { id: 'reference', label: 'คู่มือเกณฑ์ประเมิน', icon: BookOpen },
    { id: 'admin', label: 'Admin & ข้อมูลย้อนหลัง', icon: Shield },
  ];

  const pageTitles: Record<NavTab, string> = {
    dashboard: 'แดชบอร์ดสรุปสถิติแผลกดทับ · หอผู้ป่วยวิกฤตโรคหัวใจ (CCU)',
    registry: 'ทะเบียนติดตามแผล และแผลกดทับในหอผู้ป่วยวิกฤตโรคหัวใจ',
    reference: 'คู่มือเกณฑ์การประเมิน Braden Scale & PUSH Tool 3.0',
    admin: 'ศูนย์ผู้ดูแลระบบ (Admin) และดึงข้อมูลย้อนหลัง',
  };

  return (
    <div className="min-h-screen bg-[#F3F6F8] flex text-[#102A43]">
      {/* Desktop Sidebar — Clean Formal Clinical Navigation */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#DCE4EC]">
        <div className="h-16 px-5 border-b border-[#DCE4EC] flex items-center gap-2.5 bg-[#0F2942] text-white">
          <Activity className="w-5 h-5 text-[#7DD3E8] shrink-0" />
          <span className="font-bold text-sm tracking-tight whitespace-nowrap truncate">
            CCU Wound Registry
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== 'admin') setAdminPromptReason('');
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap min-h-[42px] ${
                  active
                    ? 'bg-[#EBF5F7] text-[#0B4858] font-semibold'
                    : 'text-[#486581] hover:bg-[#F3F6F8] hover:text-[#102A43]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0E5A6D]' : 'text-[#627D98]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Staff Shift Footer */}
        <div className="p-4 border-t border-[#DCE4EC] space-y-3 bg-[#F8FAFC]">
          <div className="space-y-0.5">
            <div className="text-[11px] font-medium text-[#627D98]">
              {staffSession.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'พยาบาลผู้ปฏิบัติงาน'}
            </div>
            <div className="text-sm font-semibold text-[#102A43] truncate">
              {staffSession.displayName}
            </div>
            <div className="text-xs font-mono text-[#486581] truncate">
              ID: {staffSession.employeeId}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwitchShift}
              className="flex-1 py-2 px-2.5 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] transition-colors"
            >
              เปลี่ยนรหัสพนักงาน
            </button>
            <button
              type="button"
              onClick={handleFullSignOut}
              title="ออกจากระบบทั้งหมด"
              className="p-2 text-[#627D98] bg-white border border-[#CBD5E1] rounded-lg hover:text-[#B91C1C] hover:border-[#FECACA] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-[#0F2942]/45 flex">
          <div className="w-72 bg-white h-full p-4 flex flex-col justify-between border-r border-[#DCE4EC]">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#DCE4EC] pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#0E5A6D]" />
                  <span className="font-bold text-sm text-[#102A43]">CCU Wound Registry</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-[#627D98] hover:text-[#102A43]"
                  aria-label="ปิดเมนู"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id !== 'admin') setAdminPromptReason('');
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg min-h-[44px] ${
                        active ? 'bg-[#EBF5F7] text-[#0B4858]' : 'text-[#486581]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="border-t border-[#DCE4EC] pt-3 space-y-2 text-xs">
              <PWAInstallButton variant="drawer" />
              <div className="font-semibold text-[#102A43]">{staffSession.displayName}</div>
              <div className="font-mono text-[#627D98]">ID: {staffSession.employeeId}</div>
              <button
                type="button"
                onClick={handleSwitchShift}
                className="w-full py-2 px-3 bg-[#EDF2F5] text-[#102A43] rounded-lg font-medium min-h-[40px]"
              >
                เปลี่ยนผู้ใช้งาน / สลับโหมด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header — Strictly Single-Row */}
        <header className="h-16 bg-white border-b border-[#DCE4EC] px-4 sm:px-6 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-[#486581] hover:text-[#102A43] rounded-lg hover:bg-[#F3F6F8]"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-[#102A43] truncate">
              {pageTitles[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-[#486581] font-mono whitespace-nowrap">
              {staffSession.role === 'admin' ? 'Admin' : `RN ${staffSession.employeeId}`}
            </span>
            <div className="hidden sm:flex">
              <PWAInstallButton variant="header" />
            </div>
            {isAdminActive && (
              <button
                type="button"
                onClick={() => handleOpenGoogleSheetsSync(records, 'ข้อมูลทะเบียนแผลทั้งหมด CCU')}
                disabled={records.length === 0}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg hover:bg-[#DCFCE7] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Google Sheet
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setIsFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              บันทึกเคสใหม่
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-5">
          {connectionWarning && (
            <div className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-xs text-[#B45309]">
              {connectionWarning}
            </div>
          )}

          {dataError && (
            <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#B91C1C]">
              เกิดข้อผิดพลาดในการโหลดข้อมูลจาก Firestore: {dataError}
            </div>
          )}

          {activeTab === 'dashboard' && !isAdminActive && shiftSubmittedCases.length > 0 && (
            <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#DCE4EC] bg-[#F8FAFC] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F2942]">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>
                    รายการที่บันทึกส่งเข้าระบบสำเร็จในรอบเวรนี้ ({shiftSubmittedCases.length} รายการ)
                  </span>
                </div>
                <span className="text-[11px] text-[#627D98]">แสดงเฉพาะยืนยันการส่งในเครื่องนี้</span>
              </div>
              <div className="divide-y divide-[#EDF2F5]">
                {shiftSubmittedCases.map((item, idx) => (
                  <div
                    key={`${item.hn}-${idx}`}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-semibold text-[#0E5A6D]">HN {item.hn}</span>
                      <span className="font-medium text-[#102A43]">{item.patientName}</span>
                      <span className="text-[#627D98]">· {item.grading}</span>
                    </div>
                    <div className="flex items-center gap-4 font-mono text-[#486581] tabular-nums">
                      <span>Braden {item.bradenScore}/23</span>
                      <span>PUSH {item.pushScore}/17</span>
                      <span className="text-[#15803D]">บันทึกแล้ว {item.savedAt}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              statsRecords={isAdminActive && records.length > 0 ? records : woundStats}
              records={records}
              loading={isAdminActive ? dataLoading : statsLoading}
              isAdminActive={isAdminActive}
              onAddNew={() => {
                setEditingRecord(null);
                setIsFormOpen(true);
              }}
              onOpenRegistry={() => setActiveTab('registry')}
              onExportCsv={handleExportCsv}
              onOpenGoogleSheetsSync={handleOpenGoogleSheetsSync}
              onInspectRecord={(rec) => setInspectingRecord(rec)}
              onRequireAdmin={(reason) => {
                setAdminPromptReason(reason);
                setActiveTab('admin');
              }}
            />
          )}

          {activeTab === 'registry' && !isAdminActive && (
            <div className="space-y-5">
              <div className="bg-white border border-[#DCE4EC] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E5A6D]">
                    <Lock className="w-4 h-4" />
                    <span>ทะเบียนรายชื่อผู้ป่วย & ไฟล์สรุปแยกสงวนสิทธิ์เฉพาะ Admin</span>
                  </div>
                  <h2 className="text-lg font-bold text-[#0F2942]">
                    ดูสถิติภาพรวมได้ในหน้าแดชบอร์ด หรือยืนยันรหัส Admin เพื่อดึงไฟล์รายชื่อ
                  </h2>
                  <p className="text-sm text-[#486581] leading-relaxed">
                    แผนภูมิสถิติแผลทั้งหมด (รายวัน รายเดือน รายปี) แสดงผลเปิดกว้างในหน้าแดชบอร์ดสถิติ CCU
                    ส่วนการดูทะเบียน 16 ช่องรายบุคคลและการส่งออกไฟล์สรุปแยก (CSV / Google Sheet) ต้องยืนยันสิทธิ์ผู้ดูแลระบบ (Admin)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminPromptReason('ดูทะเบียน 16 ช่องและดึงไฟล์สรุปแยก');
                      setActiveTab('admin');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors min-h-[44px]"
                  >
                    <Shield className="w-4 h-4" />
                    เข้าสู่ระบบ Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dashboard')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0F2942] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg hover:bg-[#EDF2F5] transition-colors min-h-[44px]"
                  >
                    <BarChart3 className="w-4 h-4 text-[#0E5A6D]" />
                    ดูแผนภูมิภาพรวม
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'registry' && isAdminActive && (
            <RegistryTableView
              records={records}
              loading={dataLoading}
              onAddNew={() => {
                setEditingRecord(null);
                setIsFormOpen(true);
              }}
              onInspectRecord={(rec) => setInspectingRecord(rec)}
              onExportCsv={handleExportCsv}
              onOpenGoogleSheetsSync={handleOpenGoogleSheetsSync}
              onDeleteAllRecords={handleDeleteAllRecords}
            />
          )}

          {activeTab === 'reference' && <ReferenceGuidesView />}

          {activeTab === 'admin' && (
            <AdminConsoleView
              session={staffSession}
              firebaseAdminVerified={firebaseAdminVerified}
              adminPromptReason={adminPromptReason}
              records={records}
              auditLogs={auditLogs}
              onUpgradeToAdmin={(adminToken, adminExpiresAt, username, isFbAdmin) => {
                setFirebaseAdminVerified(isFbAdmin);
                if (isFbAdmin) setAdminPromptReason('');
                setStaffSession({
                  role: 'admin',
                  employeeId: username,
                  displayName: 'ผู้ดูแลระบบ (Admin)',
                  adminToken,
                  adminExpiresAt,
                  firebaseAdminVerified: isFbAdmin,
                });
              }}
              onInspectRecord={(rec) => setInspectingRecord(rec)}
              onExportCsv={handleExportCsv}
              onOpenGoogleSheetsSync={handleOpenGoogleSheetsSync}
              onDeleteAllRecords={handleDeleteAllRecords}
            />
          )}
        </main>
      </div>

      {/* Assessment Modal */}
      <AssessmentFormModal
        isOpen={isFormOpen}
        editingRecord={editingRecord}
        session={staffSession}
        onClose={() => {
          setIsFormOpen(false);
          setEditingRecord(null);
        }}
        onSave={handleSaveRecord}
      />

      {/* Detail & PUSH Follow-up Drawer */}
      <WoundDetailDrawer
        record={inspectingRecord}
        session={staffSession}
        onClose={() => setInspectingRecord(null)}
        onEdit={(rec) => {
          setInspectingRecord(null);
          setEditingRecord(rec);
          setIsFormOpen(true);
        }}
        onDelete={handleDeleteRecord}
        onAddPushFollowUp={handleAddPushFollowUp}
      />

      {/* Google Sheets Sync Modal */}
      <GoogleSheetsSyncModal
        isOpen={Boolean(sheetsSyncTarget)}
        records={sheetsSyncTarget?.records || []}
        sourceLabel={sheetsSyncTarget?.label || ''}
        onClose={() => setSheetsSyncTarget(null)}
        onSynced={handleGoogleSheetsSynced}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F2942] text-white px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
