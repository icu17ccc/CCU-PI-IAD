import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer' | 'gate';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses =
    variant === 'drawer'
      ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-[#0B4858] bg-[#EBF5F7] border border-[#B8DCE4] rounded-lg hover:bg-[#D9EEF2] transition-colors min-h-[42px]'
      : variant === 'gate'
        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B4858] bg-[#EBF5F7] border border-[#B8DCE4] rounded-lg hover:bg-[#D9EEF2] transition-colors min-h-[34px]'
        : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B4858] bg-[#EBF5F7] border border-[#B8DCE4] rounded-lg hover:bg-[#D9EEF2] transition-colors whitespace-nowrap shrink-0 min-h-[40px]';

  const label = isInstallable
    ? variant === 'header'
      ? 'ติดตั้งแอป'
      : 'ติดตั้งลงหน้าจอหลัก (App)'
    : variant === 'header'
      ? 'ติดตั้งบน iOS'
      : 'วิธีเพิ่มลงหน้าจอ iPhone / iPad';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={buttonClasses}
        title="ติดตั้งเว็บแอปลงบนหน้าจอมือถือหรือแท็บเล็ต"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#DCE4EC] p-6 shadow-xl space-y-4 text-[#102A43]">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 id="ios-install-title" className="text-base font-bold text-[#0F2942]">
                  ติดตั้งลงหน้าจอ iPhone / iPad
                </h3>
                <p className="text-xs text-[#627D98]">
                  ใช้งาน CCU Wound Registry แบบเต็มจอเหมือนแอปพลิเคชัน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-[#627D98] hover:text-[#102A43] rounded-md"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-xs text-[#243B53] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#0E5A6D] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  1
                </span>
                <span className="leading-relaxed">
                  เปิดหน้าเว็บนี้ด้วยเบราว์เซอร์ <strong>Safari</strong> แล้วแตะไอคอน{' '}
                  <Share className="inline w-3.5 h-3.5 text-[#0E5A6D] mx-0.5 align-text-bottom" />{' '}
                  <strong>แชร์ (Share)</strong> ที่แถบเครื่องมือ
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#0E5A6D] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  2
                </span>
                <span className="leading-relaxed">
                  เลื่อนลงแล้วเลือก{' '}
                  <PlusSquare className="inline w-3.5 h-3.5 text-[#0E5A6D] mx-0.5 align-text-bottom" />{' '}
                  <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#0E5A6D] text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                  3
                </span>
                <span className="leading-relaxed">
                  แตะ <strong>เพิ่ม (Add)</strong> มุมขวาบน จะได้ไอคอน <strong>CCU Wound</strong> บนหน้าจอ
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0E5A6D] rounded-lg hover:bg-[#0B4858] transition-colors min-h-[40px]"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
};
