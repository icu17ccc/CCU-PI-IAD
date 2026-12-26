import { GENDER_LABELS } from '../constants/clinicalData';
import type { PatientWoundRecord } from '../types/clinical';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  index: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: SheetTabInfo[];
}

export class SheetsApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.isAuthError = status === 401;
  }
}

export const REGISTRY_SHEET_HEADERS: string[] = [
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

export function buildSheetRows(records: PatientWoundRecord[]): (string | number)[][] {
  return records.map((rec, index) => [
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
}

export function parseSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  const cleanId = trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
  return cleanId;
}

function formatA1Range(sheetTitle: string, cellRange?: string): string {
  const escaped = `'${sheetTitle.replace(/'/g, "''")}'`;
  return cellRange ? `${escaped}!${cellRange}` : escaped;
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let apiMessage = `เกิดข้อผิดพลาดจาก Google Sheets (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string; status?: string } };
      if (errJson?.error?.message) {
        apiMessage = errJson.error.message;
      }
    } catch {
      // ignore non-JSON body
    }

    if (res.status === 401) {
      throw new SheetsApiError('สิทธิ์การเชื่อมต่อ Google Sheets หมดอายุ กรุณาเข้าสู่ระบบ Google ใหม่', 401);
    }
    if (res.status === 403) {
      throw new SheetsApiError(
        `ไม่มีสิทธิ์เข้าถึงไฟล์ Google Sheet นี้ (${apiMessage}) กรุณาตรวจสอบสิทธิ์แก้ไขไฟล์หรือลองสร้างสเปรดชีตใหม่`,
        403
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError('ไม่พบ Google Sheet ตามลิงก์หรือรหัสที่ระบุ', 404);
    }
    throw new SheetsApiError(apiMessage, res.status);
  }

  return (await res.json()) as T;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  rawIdOrUrl: string
): Promise<SpreadsheetMetadata> {
  const spreadsheetId = parseSpreadsheetId(rawIdOrUrl);
  if (!spreadsheetId) {
    throw new SheetsApiError('กรุณาระบุ URL หรือ Spreadsheet ID ของ Google Sheet', 400);
  }

  const fields = encodeURIComponent(
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,index)'
  );
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string; index?: number } }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=${fields}`, accessToken);

  const sheets: SheetTabInfo[] = (data.sheets || [])
    .map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Tab ${idx + 1}`,
      index: s.properties?.index ?? idx,
    }))
    .sort((a, b) => a.index - b.index);

  if (sheets.length === 0) {
    throw new SheetsApiError('ไม่พบแท็บชีตภายในสเปรดชีตนี้', 404);
  }

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    title: data.properties?.title || 'Google Spreadsheet',
    sheets,
  };
}

export async function createWoundSpreadsheet(
  accessToken: string,
  title: string,
  sheetTitle = 'ทะเบียนแผลกดทับ_CCU'
): Promise<SpreadsheetMetadata> {
  const cleanTitle = title.trim() || `ทะเบียนแผลกดทับ_CCU_${new Date().toISOString().slice(0, 10)}`;
  const cleanSheetTitle = sheetTitle.trim() || 'ทะเบียนแผลกดทับ_CCU';

  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string; index?: number } }>;
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: cleanTitle,
        locale: 'th_TH',
      },
      sheets: [
        {
          properties: {
            title: cleanSheetTitle,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  const sheets: SheetTabInfo[] = (data.sheets || []).map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title || cleanSheetTitle,
    index: s.properties?.index ?? idx,
  }));

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    title: data.properties?.title || cleanTitle,
    sheets,
  };
}

export async function writeRecordsToSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetTitle: string;
  records: PatientWoundRecord[];
  mode: 'replace' | 'append';
}): Promise<{ rowsWritten: number; spreadsheetUrl: string }> {
  const { accessToken, spreadsheetId, sheetTitle, records, mode } = params;
  const rows = buildSheetRows(records);
  const encodedId = encodeURIComponent(spreadsheetId);
  const fullTabRange = encodeURIComponent(formatA1Range(sheetTitle));
  const startCellRange = encodeURIComponent(formatA1Range(sheetTitle, 'A1'));

  if (mode === 'replace') {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodedId}/values/${fullTabRange}:clear`, accessToken, {
      method: 'POST',
      body: JSON.stringify({}),
    });

    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodedId}/values/${startCellRange}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          range: formatA1Range(sheetTitle, 'A1'),
          majorDimension: 'ROWS',
          values: [REGISTRY_SHEET_HEADERS, ...rows],
        }),
      }
    );
  } else {
    const firstRowRange = encodeURIComponent(formatA1Range(sheetTitle, '1:1'));
    const existingHeader = await sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodedId}/values/${firstRowRange}?majorDimension=ROWS`,
      accessToken
    );
    const hasHeader = Boolean(existingHeader.values && existingHeader.values.length > 0 && existingHeader.values[0].some(Boolean));
    const valuesToAppend = hasHeader ? rows : [REGISTRY_SHEET_HEADERS, ...rows];

    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodedId}/values/${fullTabRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values: valuesToAppend,
        }),
      }
    );
  }

  return {
    rowsWritten: records.length,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
  };
}
