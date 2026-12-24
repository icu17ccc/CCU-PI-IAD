import React from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import {
  BRADEN_CRITERIA,
  BRADEN_SCHEDULE_NOTES,
  PUSH_AREA_SCALE,
  PUSH_EXUDATE_OPTIONS,
  PUSH_TISSUE_OPTIONS,
} from '../constants/clinicalData';

export const ReferenceGuidesView: React.FC = () => {
  const bradenPdfUrl = '/assets/aistudio/___________Braden_scale___________________beb5edf7.pdf';
  const pushPdfUrl = '/assets/aistudio/____________________________PUSH_Tool_3.0_292cc695.pdf';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#DCE4EC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0F2942]">
            คู่มือเกณฑ์การประเมินมาตรฐาน (Braden Scale & PUSH Tool version 3.0)
          </h2>
          <p className="text-xs text-[#627D98]">
            อ้างอิงตามแบบประเมินโรงพยาบาลจุฬาภรณ์ที่ใช้คำนวณคะแนนอัตโนมัติในระบบ CCU
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={bradenPdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <FileText className="w-3.5 h-3.5 text-[#0E5A6D]" />
            เปิดไฟล์ PDF Braden Scale
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={pushPdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#243B53] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F3F6F8] whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <FileText className="w-3.5 h-3.5 text-[#0E5A6D]" />
            เปิดไฟล์ PDF PUSH Tool 3.0
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Braden Scale Reference Matrix */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC] bg-[#F8FAFC]">
          <h3 className="text-sm font-bold text-[#0F2942]">
            1. แบบประเมินความเสี่ยงของการเกิดแผลกดทับ (Braden Scale)
          </h3>
          <p className="text-xs text-[#627D98] mt-0.5">
            เกณฑ์แปลผล: 19-23 ไม่มีความเสี่ยง · 15-18 เริ่มมีความเสี่ยง · 13-14 มีความเสี่ยงปานกลาง · 10-12
            ความเสี่ยงสูง · 6-9 มีความเสี่ยงสูงมาก
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px] text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#DCE4EC] text-[#334E68] font-semibold">
                <th className="py-3 px-4 w-52">ปัจจัยเสี่ยง</th>
                <th className="py-3 px-4">1 คะแนน</th>
                <th className="py-3 px-4">2 คะแนน</th>
                <th className="py-3 px-4">3 คะแนน</th>
                <th className="py-3 px-4">4 คะแนน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE4EC]">
              {BRADEN_CRITERIA.map((row) => (
                <tr key={row.key} className="align-top">
                  <td className="py-3 px-4 font-semibold text-[#0F2942] bg-[#F8FAFC]/70">
                    {row.title}
                  </td>
                  {[1, 2, 3, 4].map((scoreVal) => {
                    const opt = row.options.find((o) => o.score === scoreVal);
                    return (
                      <td key={scoreVal} className="py-3 px-4 text-[#486581] leading-relaxed">
                        {opt ? opt.description : <span className="text-[#BCCCDC]">-</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#DCE4EC] text-xs text-[#486581] flex flex-wrap gap-x-6 gap-y-1">
          {BRADEN_SCHEDULE_NOTES.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </div>

      {/* PUSH Tool 3.0 Reference */}
      <div className="bg-white border border-[#DCE4EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC] bg-[#F8FAFC]">
          <h3 className="text-sm font-bold text-[#0F2942]">
            2. แบบประเมินการหายของแผลกดทับ (PUSH Tool version 3.0)
          </h3>
          <p className="text-xs text-[#627D98] mt-0.5">
            ประเมินแผลทุก 5-7 วัน · คะแนนรวม 3 ข้อ (0-17 คะแนน) คะแนนลดลงแสดงว่าแผลมีแนวโน้มหายดีขึ้น
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#DCE4EC] text-xs">
          <div className="p-5 space-y-2.5">
            <h4 className="font-semibold text-[#0F2942]">1. ขนาดพื้นที่แผล (กว้าง × ยาว cm²)</h4>
            <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[#486581]">
              {PUSH_AREA_SCALE.map((item) => (
                <div key={item.score} className="py-1 border-b border-[#EDF2F5]">
                  {item.rangeLabel} = <strong className="text-[#0F2942]">{item.score}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-2.5">
            <h4 className="font-semibold text-[#0F2942]">2. ปริมาณสารคัดหลั่ง</h4>
            <ul className="space-y-2 text-[#486581]">
              {PUSH_EXUDATE_OPTIONS.map((opt) => (
                <li key={opt.score} className="py-1 border-b border-[#EDF2F5]">
                  {opt.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="p-5 space-y-2.5">
            <h4 className="font-semibold text-[#0F2942]">3. ลักษณะของพื้นแผล</h4>
            <ul className="space-y-2 text-[#486581]">
              {PUSH_TISSUE_OPTIONS.map((opt) => (
                <li key={opt.score} className="py-1 border-b border-[#EDF2F5]">
                  {opt.label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
