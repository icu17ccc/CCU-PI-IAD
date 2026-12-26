import { GENDER_LABELS } from '../constants/clinicalData';
import { PatientWoundRecord } from '../types/clinical';

function escapeCsvCell(value: string | number | undefined | null): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection in Excel/Sheets
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportRegistryToCsv(records: PatientWoundRecord[], filenamePrefix = 'ccu_pressure_injury_report'): string {
  const headers = [
    'ลำดับ',
    'HN',
    'ชื่อผู้ป่วย',
    'Diagnosis',
    'เพศ',
    'อายุ',
    'วันที่ admit',
    'วันที่พบแผล',
    'สถานที่เกิดแผล',
    'แหล่งที่เกิด (บ้าน/ศูนย์ฯ/รพ.)',
    'ชนิดของแผล',
    'ตำแหน่ง',
    'Sizing (cm.)',
    'พื้นที่แผล (cm²)',
    'Grading',
    'PUSH tool scale',
    'PUSH: ขนาดพื้นที่ (0-10)',
    'PUSH: สารคัดหลั่ง (0-3)',
    'PUSH: พื้นแผล (0-4)',
    "Braden's scale (วันที่พบแผล)",
    "Braden's scale (แรกรับ)",
    'ระดับความเสี่ยง Braden',
    'การดูแล/ การจัดการแผลเบื้องต้น',
    'วันที่แผลหาย',
    'สถานะแผล',
    'รหัสพนักงานผู้ประเมิน',
    'ชื่อผู้ประเมิน',
  ];

  const rows = records.map((rec, index) => [
    index + 1,
    rec.hn,
    rec.patientName,
    rec.diagnosis,
    GENDER_LABELS[rec.gender || ''],
    rec.age,
    rec.admitDate,
    rec.woundDiscoveredDate,
    rec.woundOriginDetail,
    rec.woundOriginType === 'home'
      ? 'บ้าน'
      : rec.woundOriginType === 'care_center'
      ? 'ศูนย์ดูแลผู้ป่วย'
      : 'โรงพยาบาล',
    rec.woundType,
    rec.anatomicalSite,
    rec.sizingDisplay,
    rec.areaCm2,
    rec.grading,
    rec.pushScore,
    rec.pushDetails.lengthWidthScore,
    rec.pushDetails.exudateScore,
    rec.pushDetails.tissueScore,
    rec.bradenScore,
    rec.bradenAdmissionScore,
    rec.bradenRiskLevel,
    rec.initialCare,
    rec.healedDate || '-',
    rec.status === 'healed' ? 'หายแล้ว' : 'กำลังติดตามดูแล',
    rec.nurseEmployeeId,
    rec.nurseName || '-',
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  // UTF-8 BOM for proper Thai rendering in Microsoft Excel
  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `${filenamePrefix}_${dateStamp}.csv`;

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return filename;
}
