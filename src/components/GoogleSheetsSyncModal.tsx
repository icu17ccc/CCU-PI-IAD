import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FolderSearch,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  clearSheetsAccessToken,
  connectGoogleSheets,
  getSheetsAccessToken,
  getSheetsAccountEmail,
} from '../lib/firebase';
import {
  createWoundSpreadsheet,
  fetchSpreadsheetMetadata,
  SheetsApiError,
  type SpreadsheetMetadata,
  writeRecordsToSheet,
} from '../services/googleSheetsService';
import type { PatientWoundRecord } from '../types/clinical';

export interface GoogleSheetsSyncResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  sheetTitle: string;
  rowsWritten: number;
  mode: 'create' | 'replace' | 'append';
}

interface GoogleSheetsSyncModalProps {
  isOpen: boolean;
  records: PatientWoundRecord[];
  sourceLabel: string;
  onClose: () => void;
  onSynced: (result: GoogleSheetsSyncResult) => Promise<void> | void;
}

export const GoogleSheetsSyncModal: React.FC<GoogleSheetsSyncModalProps> = ({
  isOpen,
  records,
  sourceLabel,
  onClose,
  onSynced,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [accessToken, setAccessToken] = useState<string | null>(() => getSheetsAccessToken());
  const [accountEmail, setAccountEmail] = useState<string | null>(() => getSheetsAccountEmail());
  const [connecting, setConnecting] = useState(false);

  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [newSpreadsheetTitle, setNewSpreadsheetTitle] = useState(
    `ทะเบียนแผลกดทับ_CCU_${todayIso}`
  );
  const [newSheetTitle, setNewSheetTitle] = useState('ทะเบียนแผลกดทับ_CCU');

  const [existingUrlOrId, setExistingUrlOrId] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadedMeta, setLoadedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedSheetTitle, setSelectedSheetTitle] = useState('');
  const [writeMode, setWriteMode] = useState<'replace' | 'append'>('replace');

  const [step, setStep] = useState<'configure' | 'confirm' | 'success'>('configure');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [syncResult, setSyncResult] = useState<GoogleSheetsSyncResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAccessToken(getSheetsAccessToken());
    setAccountEmail(getSheetsAccountEmail());
    setStep('configure');
    setErrorMessage('');
    setSyncResult(null);
    setNewSpreadsheetTitle(`ทะเบียนแผลกดทับ_CCU_${new Date().toISOString().slice(0, 10)}`);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleConnect = async () => {
    setErrorMessage('');
    setConnecting(true);
    try {
      const { user, accessToken: token } = await connectGoogleSheets();
      setAccessToken(token);
      setAccountEmail(user.email || getSheetsAccountEmail());
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setErrorMessage('หน้าต่างเข้าสู่ระบบ Google ถูกปิดก่อนเสร็จสิ้น กรุณากดปุ่ม Sign in with Google อีกครั้ง');
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองใหม่');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อบัญชี Google Sheets ได้'
        );
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof SheetsApiError && err.isAuthError) {
      clearSheetsAccessToken();
      setAccessToken(null);
      setStep('configure');
    }
    setErrorMessage(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Sheets');
  };

  const handleLoadExistingSheet = async () => {
    if (!accessToken) return;
    setErrorMessage('');
    setLoadingMeta(true);
    try {
      const meta = await fetchSpreadsheetMetadata(accessToken, existingUrlOrId);
      setLoadedMeta(meta);
      setSelectedSheetTitle(meta.sheets[0]?.title || '');
    } catch (err) {
      setLoadedMeta(null);
      setSelectedSheetTitle('');
      handleApiError(err);
    } finally {
      setLoadingMeta(false);
    }
  };

  const handleProceedToConfirm = () => {
    setErrorMessage('');
    if (records.length === 0) {
      setErrorMessage('ไม่มีรายการผู้ป่วยให้บันทึก กรุณาตรวจสอบตัวกรองข้อมูล');
      return;
    }
    if (targetMode === 'new') {
      if (!newSpreadsheetTitle.trim()) {
        setErrorMessage('กรุณาระบุชื่อไฟล์ Google Sheet ใหม่');
        return;
      }
      if (!newSheetTitle.trim()) {
        setErrorMessage('กรุณาระบุชื่อแท็บชีต');
        return;
      }
    } else {
      if (!loadedMeta || !selectedSheetTitle) {
        setErrorMessage('กรุณาวางลิงก์หรือรหัส Google Sheet แล้วกด "ดึงรายชื่อชีต" ก่อนดำเนินการต่อ');
        return;
      }
    }
    setStep('confirm');
  };

  const handleConfirmSync = async () => {
    if (!accessToken) {
      setErrorMessage('กรุณาเข้าสู่ระบบด้วย Google ก่อนบันทึกข้อมูล');
      setStep('configure');
      return;
    }

    setErrorMessage('');
    setSubmitting(true);
    try {
      let result: GoogleSheetsSyncResult;
      if (targetMode === 'new') {
        const created = await createWoundSpreadsheet(
          accessToken,
          newSpreadsheetTitle.trim(),
          newSheetTitle.trim()
        );
        const tabTitle = created.sheets[0]?.title || newSheetTitle.trim();
        const written = await writeRecordsToSheet({
          accessToken,
          spreadsheetId: created.spreadsheetId,
          sheetTitle: tabTitle,
          records,
          mode: 'replace',
        });
        result = {
          spreadsheetId: created.spreadsheetId,
          spreadsheetUrl: written.spreadsheetUrl,
          spreadsheetTitle: created.title,
          sheetTitle: tabTitle,
          rowsWritten: written.rowsWritten,
          mode: 'create',
        };
      } else {
        if (!loadedMeta || !selectedSheetTitle) {
          throw new Error('ยังไม่ได้เลือกไฟล์หรือแท็บชีตปลายทาง');
        }
        const written = await writeRecordsToSheet({
          accessToken,
          spreadsheetId: loadedMeta.spreadsheetId,
          sheetTitle: selectedSheetTitle,
          records,
          mode: writeMode,
        });
        result = {
          spreadsheetId: loadedMeta.spreadsheetId,
          spreadsheetUrl: written.spreadsheetUrl,
          spreadsheetTitle: loadedMeta.title,
          sheetTitle: selectedSheetTitle,
          rowsWritten: written.rowsWritten,
          mode: writeMode,
        };
      }

      await onSynced(result);
      setSyncResult(result);
      setStep('success');
    } catch (err) {
      handleApiError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2942]/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheets-sync-title"
    >
      <div className="bg-white border border-[#DCE4EC] rounded-2xl w-full max-w-2xl overflow-hidden shadow-xl">
        {/* Header */}
        <div className="bg-[#0F2942] text-white px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-[#0E5A6D] text-white shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="google-sheets-sync-title" className="text-sm sm:text-base font-bold truncate">
                บันทึกข้อมูลลงใน Google Sheets
              </h2>
              <p className="text-xs text-[#BCCCDC] truncate">
                {sourceLabel} · จำนวน {records.length} รายการ (26 คอลัมน์มาตรฐาน CCU)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-[#BCCCDC] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!accessToken ? (
            <div className="border border-[#DCE4EC] rounded-xl p-6 bg-[#F8FAFC] text-center space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#0F2942]">
                  เชื่อมต่อบัญชี Google เพื่อใช้งาน Google Sheets
                </h3>
                <p className="text-xs text-[#486581] max-w-md mx-auto leading-relaxed">
                  ระบบจะขอสิทธิ์เข้าถึง Google Sheets เฉพาะในเซสชันนี้เพื่อสร้างหรืออัปเดตสเปรดชีตในบัญชีของคุณ
                  (ไม่มีการเก็บรหัสผ่านหรือโทเค็นลงในเครื่อง)
                </p>
              </div>

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={connecting}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block w-full h-full"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {connecting ? 'กำลังเชื่อมต่อ Google...' : 'Sign in with Google'}
                    </span>
                    <span className="sr-only">Sign in with Google</span>
                  </div>
                </button>
              </div>
            </div>
          ) : step === 'success' && syncResult ? (
            <div className="border border-[#BBF7D0] bg-[#F0FDF4] rounded-xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#14532D]">
                    บันทึกข้อมูลลง Google Sheets เรียบร้อยแล้ว
                  </h3>
                  <p className="text-xs text-[#166534]">
                    สเปรดชีต: <span className="font-semibold">{syncResult.spreadsheetTitle}</span> ·
                    แท็บ: <span className="font-semibold">{syncResult.sheetTitle}</span> · จำนวน{' '}
                    <span className="font-mono font-semibold">{syncResult.rowsWritten}</span> รายการ
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <a
                  href={syncResult.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] min-h-[40px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  เปิดไฟล์ Google Sheet
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] min-h-[40px]"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          ) : step === 'confirm' ? (
            <div className="space-y-4">
              <div className="border border-[#FDE68A] bg-[#FFFBEB] rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>กรุณาตรวจสอบรายละเอียดและยืนยันก่อนบันทึกลง Google Sheets</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#334E68] bg-white border border-[#FDE68A] rounded-lg p-3.5">
                  <div>
                    <div className="text-[11px] text-[#829AB1]">การดำเนินการ</div>
                    <div className="font-semibold text-[#0F2942]">
                      {targetMode === 'new'
                        ? 'สร้าง Google Sheet ใหม่และเขียนข้อมูล'
                        : writeMode === 'replace'
                        ? 'ล้างข้อมูลเดิมในแท็บที่เลือกแล้วเขียนทับทั้งหมด'
                        : 'เพิ่มข้อมูลใหม่ต่อท้ายแถวเดิม (Append)'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#829AB1]">จำนวนข้อมูลที่จะบันทึก</div>
                    <div className="font-semibold font-mono text-[#0E5A6D]">
                      {records.length} รายการ (26 คอลัมน์)
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#829AB1]">ชื่อไฟล์ Google Sheet</div>
                    <div className="font-semibold text-[#102A43] truncate">
                      {targetMode === 'new' ? newSpreadsheetTitle : loadedMeta?.title}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#829AB1]">แท็บชีตปลายทาง</div>
                    <div className="font-semibold text-[#102A43]">
                      {targetMode === 'new' ? newSheetTitle : selectedSheetTitle}
                    </div>
                  </div>
                </div>
                {targetMode === 'existing' && writeMode === 'replace' && (
                  <p className="text-xs text-[#B45309] font-medium">
                    คำเตือน: ข้อมูลเดิมในแท็บ &quot;{selectedSheetTitle}&quot; จะถูกล้างและแทนที่ด้วยข้อมูลชุดนี้
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep('configure')}
                  className="px-4 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] disabled:opacity-50 min-h-[40px]"
                >
                  ย้อนกลับแก้ไข
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSync}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] disabled:opacity-50 min-h-[40px]"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {submitting ? 'กำลังบันทึกลง Google Sheets...' : 'ยืนยันบันทึกลง Google Sheets'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Connected Google Account Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#EBF5F7] border border-[#CBE4EA] text-xs">
                <div className="text-[#0B4858]">
                  เชื่อมต่อบัญชี Google แล้ว:{' '}
                  <span className="font-semibold font-mono">{accountEmail || 'Google Account'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={connecting}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0E5A6D] hover:underline"
                >
                  <RefreshCw className="w-3 h-3" />
                  สลับบัญชี Google
                </button>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setTargetMode('new');
                    setErrorMessage('');
                  }}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    targetMode === 'new'
                      ? 'border-[#0E5A6D] bg-[#EBF5F7]/70'
                      : 'border-[#DCE4EC] bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F2942]">
                    <FilePlus2 className="w-4 h-4 text-[#0E5A6D]" />
                    <span>สร้าง Google Sheet ใหม่</span>
                  </div>
                  <p className="text-[11px] text-[#627D98] mt-1">
                    สร้างไฟล์ใหม่ใน Google Drive ของคุณพร้อมหัวตารางมาตรฐาน 26 คอลัมน์
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTargetMode('existing');
                    setErrorMessage('');
                  }}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    targetMode === 'existing'
                      ? 'border-[#0E5A6D] bg-[#EBF5F7]/70'
                      : 'border-[#DCE4EC] bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F2942]">
                    <FolderSearch className="w-4 h-4 text-[#0E5A6D]" />
                    <span>บันทึกลงไฟล์ที่มีอยู่เดิม</span>
                  </div>
                  <p className="text-[11px] text-[#627D98] mt-1">
                    วางลิงก์หรือรหัสไฟล์ เพื่อเลือกแท็บชีตและเขียนทับหรือเพิ่มต่อท้าย
                  </p>
                </button>
              </div>

              {targetMode === 'new' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F8FAFC] border border-[#DCE4EC] rounded-xl p-4">
                  <div>
                    <label className="block text-xs font-medium text-[#334E68] mb-1">
                      ชื่อไฟล์ Google Sheet ใหม่
                    </label>
                    <input
                      type="text"
                      value={newSpreadsheetTitle}
                      onChange={(e) => setNewSpreadsheetTitle(e.target.value)}
                      placeholder="เช่น ทะเบียนแผลกดทับ_CCU"
                      className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#334E68] mb-1">
                      ชื่อแท็บชีต (Sheet Tab)
                    </label>
                    <input
                      type="text"
                      value={newSheetTitle}
                      onChange={(e) => setNewSheetTitle(e.target.value)}
                      placeholder="ทะเบียนแผลกดทับ_CCU"
                      className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 bg-[#F8FAFC] border border-[#DCE4EC] rounded-xl p-4">
                  <div>
                    <label className="block text-xs font-medium text-[#334E68] mb-1">
                      ลิงก์ URL หรือ Spreadsheet ID ของ Google Sheet
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap gap-2">
                      <input
                        type="text"
                        value={existingUrlOrId}
                        onChange={(e) => setExistingUrlOrId(e.target.value)}
                        placeholder="https://docs.google.com/spreadsheets/d/..."
                        className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg min-w-0"
                      />
                      <button
                        type="button"
                        onClick={handleLoadExistingSheet}
                        disabled={loadingMeta || !existingUrlOrId.trim()}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#193B5C] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {loadingMeta ? 'กำลังโหลด...' : 'ดึงรายชื่อชีต'}
                      </button>
                    </div>
                  </div>

                  {loadedMeta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#DCE4EC]">
                      <div>
                        <label className="block text-xs font-medium text-[#334E68] mb-1">
                          เลือกแท็บชีต ({loadedMeta.title})
                        </label>
                        <select
                          value={selectedSheetTitle}
                          onChange={(e) => setSelectedSheetTitle(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                        >
                          {loadedMeta.sheets.map((s) => (
                            <option key={s.sheetId} value={s.title}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#334E68] mb-1">
                          รูปแบบการบันทึก
                        </label>
                        <select
                          value={writeMode}
                          onChange={(e) => setWriteMode(e.target.value as 'replace' | 'append')}
                          className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                        >
                          <option value="replace">เขียนทับทั้งชีตด้วยข้อมูลชุดนี้</option>
                          <option value="append">เพิ่มข้อมูลต่อท้ายแถวเดิม (Append)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#486581] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F8FAFC] min-h-[40px]"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleProceedToConfirm}
                  disabled={records.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] disabled:opacity-50 min-h-[40px]"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  ตรวจสอบข้อมูลก่อนบันทึก ({records.length})
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
