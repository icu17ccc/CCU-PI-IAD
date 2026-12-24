import React, { useState } from 'react';
import { signInAnonymously, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Activity,
  BadgeCheck,
  KeyRound,
  Lock,
  ShieldCheck,
  Stethoscope,
  ArrowLeft,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../constants/clinicalData';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  auth,
  checkIsFirebaseAdmin,
  googleProvider,
  signInAsGoogleAdmin,
} from '../lib/firebase';
import { logAuditEvent } from '../services/woundService';
import type { StaffSession } from '../types/clinical';
import { PWAInstallButton } from './PWAInstallButton';

interface AccessGateProps {
  firebaseUser: User | null;
  authLoading: boolean;
  onStartSession: (session: StaffSession) => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({
  firebaseUser,
  authLoading,
  onStartSession,
}) => {
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [nurseName, setNurseName] = useState('');
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [error, setError] = useState('');
  const [needsAnonymousConsoleSetup, setNeedsAnonymousConsoleSetup] = useState(false);
  const [needsGoogleAdminStep, setNeedsGoogleAdminStep] = useState<{
    token: string;
    expiresAt: number;
    username: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const ensureNurseFirebaseSession = async (): Promise<User> => {
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      await signOut(auth);
    }
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      return auth.currentUser;
    }
    const cred = await signInAnonymously(auth);
    return cred.user;
  };

  const handleAuthError = (err: unknown) => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      code === 'auth/admin-restricted-operation' ||
      code === 'auth/operation-not-allowed' ||
      msg.includes('admin-restricted-operation') ||
      msg.includes('operation-not-allowed')
    ) {
      setNeedsAnonymousConsoleSetup(true);
      setError(
        'กรุณาเปิดใช้งาน Anonymous Sign-in ใน Firebase Console (Authentication > Sign-in method > Anonymous > Enable) เพื่อให้เข้าใช้งานด้วยรหัสพนักงานได้ทันทีโดยไม่ต้องล็อกอิน Google'
      );
      return;
    }
    setError(`ไม่สามารถเชื่อมต่อฐานข้อมูลได้: ${msg}`);
  };

  const handleFallbackGoogleConnect = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setNeedsAnonymousConsoleSetup(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`เชื่อมต่อ Google ไม่สำเร็จ: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNurseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsAnonymousConsoleSetup(false);

    const cleanId = employeeId.trim();
    if (!cleanId) {
      setError('กรุณากรอกรหัสพนักงานก่อนเข้าใช้งาน');
      return;
    }
    if (cleanId.length > 40) {
      setError('รหัสพนักงานต้องไม่เกิน 40 ตัวอักษร');
      return;
    }

    setSubmitting(true);
    try {
      await ensureNurseFirebaseSession();
      await logAuditEvent({
        action: 'NURSE_SHIFT_LOGIN',
        actorRole: 'nurse',
        actorEmployeeId: cleanId,
        recordId: '-',
        hn: '-',
        summary: `พยาบาลรหัส ${cleanId}${nurseName.trim() ? ` (${nurseName.trim()})` : ''} เข้าสู่ระบบบันทึกแผลกดทับ CCU`,
      });
      onStartSession({
        role: 'nurse',
        employeeId: cleanId,
        displayName: nurseName.trim() || `พยาบาล (${cleanId})`,
      });
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdminSignIn = async (pendingToken?: {
    token: string;
    expiresAt: number;
    username: string;
  }) => {
    setError('');
    setNeedsAnonymousConsoleSetup(false);
    setSubmitting(true);
    try {
      const adminUserObj = await signInAsGoogleAdmin();
      const adminId = pendingToken?.username || adminUserObj.email || 'admin';
      await logAuditEvent({
        action: 'ADMIN_LOGIN',
        actorRole: 'admin',
        actorEmployeeId: `ADMIN:${adminId}`,
        recordId: '-',
        hn: '-',
        summary: `ผู้ดูแลระบบ (${adminUserObj.email || adminId}) เข้าสู่ระบบจัดการและดึงข้อมูลย้อนหลัง`,
      });

      onStartSession({
        role: 'admin',
        employeeId: adminId,
        displayName: 'ผู้ดูแลระบบ (Admin)',
        adminToken: pendingToken?.token,
        adminExpiresAt: pendingToken?.expiresAt,
        firebaseAdminVerified: true,
      });
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsAnonymousConsoleSetup(false);

    if (!adminUser.trim() || !adminPass) {
      setError('กรุณากรอก Username และ Password สำหรับผู้ดูแลระบบ');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: adminUser.trim(),
          password: adminPass,
        }),
      });
      const data = (await response.json()) as {
        token?: string;
        expiresAt?: number;
        username?: string;
        error?: string;
      };

      if (!response.ok || !data.token || !data.expiresAt) {
        setError(data.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        return;
      }

      const alreadyAdmin = await checkIsFirebaseAdmin(auth.currentUser);
      if (alreadyAdmin) {
        await logAuditEvent({
          action: 'ADMIN_LOGIN',
          actorRole: 'admin',
          actorEmployeeId: `ADMIN:${data.username || 'admin'}`,
          recordId: '-',
          hn: '-',
          summary: `ผู้ดูแลระบบ (${data.username || 'admin'}) เข้าสู่ระบบจัดการและดึงข้อมูลย้อนหลัง`,
        });

        onStartSession({
          role: 'admin',
          employeeId: data.username || 'admin',
          displayName: 'ผู้ดูแลระบบ (Admin)',
          adminToken: data.token,
          adminExpiresAt: data.expiresAt,
          firebaseAdminVerified: true,
        });
      } else {
        setNeedsGoogleAdminStep({
          token: data.token,
          expiresAt: data.expiresAt,
          username: data.username || 'admin',
        });
      }
    } catch (err) {
      handleAuthError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F8] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-xs">
        {/* Left Clinical Context Column — Deep Cardiac Navy */}
        <div className="lg:col-span-5 bg-[#0F2942] text-white p-8 flex flex-col justify-between space-y-8 relative overflow-hidden">
          <div className="space-y-4 relative z-10">
            <div className="inline-flex items-center gap-2 text-[#7DD3E8] text-xs font-medium tracking-wide">
              <Activity className="w-4 h-4" />
              <span>Cardiac Critical Care Unit (CCU)</span>
            </div>
            <h1 className="text-2xl font-bold leading-snug text-balance text-white">
              ระบบทะเบียนติดตามแผล และแผลกดทับในหอผู้ป่วยวิกฤตโรคหัวใจและหลอดเลือด
            </h1>
            <p className="text-sm text-[#C7D7E6] leading-relaxed">
              ประเมินความเสี่ยงแผลกดทับด้วย{' '}
              <span className="text-white font-medium">Braden Scale</span> และติดตามการหายของแผลด้วย{' '}
              <span className="text-white font-medium">PUSH Tool 3.0</span> พร้อมแดชบอร์ดสถิติและรายงานผู้บริหาร
            </p>
          </div>

          <div className="py-2 opacity-35" aria-hidden="true">
            <svg viewBox="0 0 360 48" className="w-full h-10 text-[#7DD3E8]" fill="none">
              <path
                d="M0 28 H65 L78 28 L85 20 L92 28 H112 L119 33 L128 6 L136 42 L143 28 H164 L173 21 L182 28 H255 L263 20 L271 28 H292 L299 33 L308 8 L316 40 L323 28 H360"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div className="space-y-3 border-t border-[#1E3F5F] pt-5 text-xs text-[#C7D7E6] relative z-10">
            <div className="flex items-start gap-2.5">
              <BadgeCheck className="w-4 h-4 text-[#5EEAD4] shrink-0 mt-0.5" />
              <span>มาตรฐานแบบประเมินโรงพยาบาลจุฬาภรณ์ (Braden Scale 6–23 และ PUSH Tool v3.0)</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#7DD3E8] shrink-0 mt-0.5" />
              <span>กรอกรหัสพนักงานเพื่อเริ่มบันทึกข้อมูลและติดตามเคสได้ทันที</span>
            </div>
          </div>
        </div>

        {/* Right Employee ID / Small Admin Entry Column */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-between bg-white">
          <div className="flex-1 flex flex-col justify-center space-y-6">
            {!showAdminLogin ? (
              <>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[#0F2942]">เข้าสู่ระบบปฏิบัติงานพยาบาล</h2>
                  <p className="text-xs text-[#627D98]">
                    กรอกรหัสพนักงานของท่านเพื่อบันทึกและติดตามข้อมูลแผลกดทับในหอผู้ป่วย CCU
                  </p>
                </div>

                <form onSubmit={handleNurseSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="employeeId"
                      className="block text-sm font-medium text-[#243B53] mb-1.5"
                    >
                      รหัสพนักงาน <span className="text-[#B91C1C]">*</span>
                    </label>
                    <input
                      id="employeeId"
                      type="text"
                      required
                      autoFocus
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      placeholder="เช่น RN-10428 หรือ 650123"
                      maxLength={40}
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0E5A6D] min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="nurseName"
                      className="block text-sm font-medium text-[#243B53] mb-1.5"
                    >
                      ชื่อ-สกุล ผู้บันทึก (ไม่บังคับ)
                    </label>
                    <input
                      id="nurseName"
                      type="text"
                      value={nurseName}
                      onChange={(e) => setNurseName(e.target.value)}
                      placeholder="เช่น พว.สมหญิง ใจดี"
                      maxLength={100}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0E5A6D] min-h-[44px]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || authLoading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors disabled:opacity-50 min-h-[46px]"
                  >
                    <Stethoscope className="w-4 h-4" />
                    {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าใช้งานระบบ CCU'}
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-[#0F2942]">เข้าสู่ระบบผู้ดูแลระบบ (Admin)</h2>
                    <p className="text-xs text-[#627D98]">
                      การดึงข้อมูลผู้ป่วยทั้งหมด ประวัติย้อนหลัง และรายงานสงวนสิทธิ์เฉพาะ Admin เท่านั้น
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminLogin(false);
                      setNeedsGoogleAdminStep(null);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#486581] hover:text-[#0F2942] shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    กลับหน้าพยาบาล
                  </button>
                </div>

                {needsGoogleAdminStep ? (
                  <div className="p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] space-y-3">
                    <div className="text-xs text-[#0F2942] leading-relaxed">
                      ยืนยัน Username/Password ถูกต้องแล้ว กรุณาเชื่อมต่อบัญชี Google Admin (
                      <span className="font-mono font-semibold">{BOOTSTRAPPED_ADMIN_EMAIL}</span>)
                      เพื่อรับสิทธิ์ดึงข้อมูลจากฐานข้อมูล
                    </div>
                    <button
                      type="button"
                      disabled={submitting || authLoading}
                      onClick={() => handleGoogleAdminSignIn(needsGoogleAdminStep)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors disabled:opacity-50 min-h-[46px]"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {submitting ? 'กำลังยืนยันสิทธิ์ Google Admin...' : 'ยืนยันด้วยบัญชี Google Admin'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <button
                      type="button"
                      disabled={submitting || authLoading}
                      onClick={() => handleGoogleAdminSignIn()}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors disabled:opacity-50 min-h-[46px]"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {submitting
                        ? 'กำลังยืนยันสิทธิ์...'
                        : `เข้าสู่ระบบ Admin ด้วย Google (${BOOTSTRAPPED_ADMIN_EMAIL})`}
                    </button>

                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-[#E2E8F0]" />
                      <span className="shrink mx-3 text-[11px] text-[#829AB1]">
                        หรือยืนยันด้วยรหัสผ่าน Admin
                      </span>
                      <div className="flex-grow border-t border-[#E2E8F0]" />
                    </div>

                    <form onSubmit={handleAdminSubmit} className="space-y-3">
                      <div>
                        <label
                          htmlFor="adminUser"
                          className="block text-sm font-medium text-[#243B53] mb-1"
                        >
                          ชื่อผู้ใช้ (Username)
                        </label>
                        <input
                          id="adminUser"
                          type="text"
                          required
                          autoComplete="username"
                          value={adminUser}
                          onChange={(e) => setAdminUser(e.target.value)}
                          placeholder="admin"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0E5A6D] min-h-[44px]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="adminPass"
                          className="block text-sm font-medium text-[#243B53] mb-1"
                        >
                          รหัสผ่าน (Password)
                        </label>
                        <input
                          id="adminPass"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={adminPass}
                          onChange={(e) => setAdminPass(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0E5A6D] min-h-[44px]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={submitting || authLoading}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#193B5C] transition-colors disabled:opacity-50 min-h-[46px]"
                      >
                        <KeyRound className="w-4 h-4" />
                        {submitting ? 'กำลังตรวจสอบสิทธิ์...' : 'ตรวจสอบรหัสผ่าน Admin'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}

            {error && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] leading-relaxed space-y-2.5">
                <p>{error}</p>
                {needsAnonymousConsoleSetup && !firebaseUser && (
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-1.5 font-semibold text-white bg-[#0E5A6D] rounded-md hover:bg-[#0B4858]"
                    >
                      เปิด Firebase Console เพื่อเปิด Anonymous Auth
                    </a>
                    <button
                      type="button"
                      onClick={handleFallbackGoogleConnect}
                      className="text-[#0F2942] underline font-medium hover:text-[#0E5A6D]"
                    >
                      หรือเชื่อมต่อด้วย Google ชั่วคราว
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Small unobtrusive Admin button & PWA install trigger at bottom */}
          {!showAdminLogin && (
            <div className="pt-6 mt-6 border-t border-[#EDF2F5] flex flex-wrap items-center justify-between gap-2 text-xs text-[#829AB1]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span>สำหรับเจ้าหน้าที่หอผู้ป่วย CCU</span>
                <PWAInstallButton variant="gate" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAdminLogin(true);
                  setError('');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#486581] hover:text-[#0F2942] hover:bg-[#F3F6F8] rounded-md transition-colors"
              >
                <Lock className="w-3 h-3" />
                เข้าสู่ระบบ Admin
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
