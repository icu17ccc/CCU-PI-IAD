import { BradenDetails } from '../types/clinical';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'icu17ccc@pccms.ac.th';

// Synchronized verbatim with firebase-blueprint.json (Firestore string.size() measures UTF-8 bytes)
export const BLUEPRINT_LIMITS = {
  hnMax: 32,
  hnBytesMax: 64,
  hnPattern: /^[A-Za-z0-9/._-]+$/,
  patientNameMax: 120,
  patientNameBytesMax: 360,
  diagnosisMax: 300,
  diagnosisBytesMax: 900,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  genderMax: 10,
  woundOriginDetailMax: 120,
  woundOriginDetailBytesMax: 360,
  woundTypeMax: 300,
  woundTypeBytesMax: 900,
  anatomicalSiteMax: 400,
  anatomicalSiteBytesMax: 1200,
  sizingDisplayMax: 80,
  sizingDisplayBytesMax: 240,
  gradingMax: 80,
  gradingBytesMax: 240,
  bradenRiskLevelMax: 60,
  bradenRiskLevelBytesMax: 180,
  initialCareMax: 3000,
  initialCareBytesMax: 9000,
  nurseEmployeeIdMax: 40,
  nurseEmployeeIdBytesMax: 120,
  nurseNameMax: 100,
  nurseNameBytesMax: 300,
  pushHistoryMax: 30,
  dressingNoteMax: 300,
  dressingNoteBytesMax: 900,
  auditActorEmployeeIdBytesMax: 180,
  auditSummaryBytesMax: 1200,
} as const;

export interface BradenOption {
  score: number;
  label: string;
  description: string;
}

export interface BradenCriterion {
  key: keyof BradenDetails;
  title: string;
  subtitle: string;
  options: BradenOption[];
}

export const BRADEN_CRITERIA: BradenCriterion[] = [
  {
    key: 'sensory',
    title: '1. การรับความรู้สึก (Sensory Perception)',
    subtitle: 'ความสามารถในการตอบสนองต่อความไม่สุขสบายจากแรงกด',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'ไม่สามารถตอบสนองต่อความเจ็บปวด ไม่รู้สึกตัว',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description:
          'มีการตอบสนองต่อความเจ็บปวด สื่อสารไม่ได้ แต่ร้องครวญครางหรือกระสับกระส่าย ถูกจำกัดมากกว่า 2 ส่วนของร่างกาย',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description:
          'สื่อสารเป็นคำ พูดได้บางครั้งเมื่อรู้สึกเจ็บปวด ไม่สุขสบาย แต่ไม่ทุกครั้ง ถูกจำกัด 1 หรือ 2 ส่วนของร่างกาย',
      },
      {
        score: 4,
        label: '4 คะแนน',
        description: 'สามารถตอบสนองต่อคำสั่งได้ บอกความต้องการได้ ความรับรู้ปกติ',
      },
    ],
  },
  {
    key: 'moisture',
    title: '2. ความชื้นของผิวหนัง (Moisture)',
    subtitle: 'ระดับความเปียกชื้นที่ผิวหนังต้องสัมผัส',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'เปียกชื้นตลอดเวลาจากเหงื่อ ปัสสาวะ อุจจาระ หรือสารคัดหลั่ง พบทุกครั้งเมื่อเปลี่ยนท่าหรือพลิกตัว',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description: 'เปียกชื้นบ่อยครั้ง ต้องเปลี่ยนผ้าปูหรือผ้าขวางอย่างน้อยเวรละ 1 ครั้ง',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description: 'เปียกชื้นเป็นบางครั้ง ต้องเปลี่ยนผ้าปูอย่างน้อยวันละ 1 ครั้ง',
      },
      {
        score: 4,
        label: '4 คะแนน',
        description: 'ผิวหนังไม่เปียกชื้น บอกการขับถ่ายได้ เปลี่ยนผ้าปูตามปกติ',
      },
    ],
  },
  {
    key: 'activity',
    title: '3. ความสามารถในการทำกิจกรรม (Activity)',
    subtitle: 'ระดับการเคลื่อนย้ายร่างกายและการทำกิจกรรมประจำวัน',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'นอนบนเตียงตลอดเวลา',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description: 'ถูกจำกัดบนเก้าอี้ ไม่สามารถทรงตัวหรือเดินได้ด้วยตนเอง ต้องพยุง ใช้รถเข็นนั่ง',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description: 'เดินได้เองระยะสั้น ๆ หรืออาจต้องช่วยพยุง ส่วนใหญ่อยู่บนเตียง หรือรถเข็น',
      },
      {
        score: 4,
        label: '4 คะแนน',
        description: 'เดินได้ปกติ',
      },
    ],
  },
  {
    key: 'mobility',
    title: '4. ความสามารถในการเคลื่อนไหว (Mobility)',
    subtitle: 'ความสามารถในการเปลี่ยนและควบคุมตำแหน่งร่างกายด้วยตนเอง',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'ไม่สามารถเคลื่อนไหวร่างกาย เปลี่ยนท่าได้เองไม่ได้',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description: 'เคลื่อนไหวร่างกาย หรือแขนขาได้เล็กน้อยในบางครั้ง แต่เปลี่ยนท่าเองไม่ได้',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description: 'ขยับแขนขาได้ เคลื่อนไหวร่างกายได้มากขึ้น แต่ยังต้องการความช่วยเหลือบ้างในการพลิกตัว',
      },
      {
        score: 4,
        label: '4 คะแนน',
        description: 'เคลื่อนไหวร่างกายและเปลี่ยนท่าได้ตามปกติ',
      },
    ],
  },
  {
    key: 'nutrition',
    title: '5. ภาวะโภชนาการ (Nutrition)',
    subtitle: 'รูปแบบการได้รับสารอาหารและน้ำในแต่ละวัน',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'รับประทานอาหารได้น้อยกว่า 1/3 ของที่จัดให้ ดื่มน้ำได้น้อยมาก หรือ NPO หรือได้รับอาหารเหลวใส หรือได้รับ IV มากกว่า 5 วัน',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description: 'รับประทานอาหารได้น้อยกว่า 1/2 ของที่จัดให้ หรือได้รับอาหารทางสายยางน้อยกว่าที่ควรจะได้รับ',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description: 'รับประทานอาหารได้มากกว่า 1/2 ของที่จัดให้ หรือได้รับอาหารทางสายยาง หรือได้ TPN',
      },
      {
        score: 4,
        label: '4 คะแนน',
        description: 'รับประทานอาหารได้ตามปกติ',
      },
    ],
  },
  {
    key: 'frictionShear',
    title: '6. แรงเสียดสี/แรงเสียดทาน (Friction & Shear)',
    subtitle: 'ประเมิน 1–3 คะแนน ตามเกณฑ์แบบประเมินโรงพยาบาลจุฬาภรณ์',
    options: [
      {
        score: 1,
        label: '1 คะแนน',
        description: 'ต้องการความช่วยเหลือในการยกตัวหรือเลื่อนตัว มีการไถลตัวลงเมื่ออยู่ในท่านั่งหรือศีรษะสูง มีอาการเกร็งหรือข้อติด',
      },
      {
        score: 2,
        label: '2 คะแนน',
        description: 'ต้องการความช่วยเหลือเล็กน้อยในการยกตัวหรือเลื่อนตัว ทรงตัวได้ดีในท่านั่งหรือศีรษะสูง อาจเลื่อนไถลบ้าง',
      },
      {
        score: 3,
        label: '3 คะแนน',
        description: 'เคลื่อนไหวทรงตัวได้ตามปกติ ไม่ต้องการความช่วยเหลือ',
      },
    ],
  },
];

export function calculateBradenTotal(details: BradenDetails): number {
  return (
    details.sensory +
    details.moisture +
    details.activity +
    details.mobility +
    details.nutrition +
    details.frictionShear
  );
}

export function interpretBradenRisk(score: number): {
  label: string;
  tier: 'none' | 'mild' | 'moderate' | 'high' | 'very-high';
} {
  if (score >= 19) return { label: 'ไม่มีความเสี่ยง (19-23)', tier: 'none' };
  if (score >= 15) return { label: 'เริ่มมีความเสี่ยง (15-18)', tier: 'mild' };
  if (score >= 13) return { label: 'มีความเสี่ยงปานกลาง (13-14)', tier: 'moderate' };
  if (score >= 10) return { label: 'ความเสี่ยงสูง (10-12)', tier: 'high' };
  return { label: 'มีความเสี่ยงสูงมาก (6-9)', tier: 'very-high' };
}

export const BRADEN_SCHEDULE_NOTES = [
  '1. ผู้ป่วยรับใหม่ประเมินภายใน 2 ชั่วโมง',
  '2. ผู้ป่วยใน ICU ประเมินซ้ำทุก 8 ชั่วโมงหรือทุกเวร และเมื่อมีการเปลี่ยนแปลงอาการ',
  '3. ผู้ป่วยทั่วไปประเมินซ้ำทุก 24 ชั่วโมง และเมื่อมีการเปลี่ยนแปลงอาการ',
];

// PUSH Tool version 3.0 (Chulabhorn Hospital adaptation of NPUNP PUSH Tool 3.0)
export const PUSH_AREA_SCALE = [
  { score: 0, rangeLabel: '0 cm²' },
  { score: 1, rangeLabel: '< 0.3 cm²' },
  { score: 2, rangeLabel: '0.3 - 0.6 cm²' },
  { score: 3, rangeLabel: '0.7 - 1.0 cm²' },
  { score: 4, rangeLabel: '1.1 - 2.0 cm²' },
  { score: 5, rangeLabel: '2.1 - 3.0 cm²' },
  { score: 6, rangeLabel: '3.1 - 4.0 cm²' },
  { score: 7, rangeLabel: '4.1 - 8.0 cm²' },
  { score: 8, rangeLabel: '8.1 - 12.0 cm²' },
  { score: 9, rangeLabel: '12.1 - 24.0 cm²' },
  { score: 10, rangeLabel: '> 24.0 cm²' },
];

export function calculatePushAreaScore(areaCm2: number): number {
  const area = Math.max(0, Number.isFinite(areaCm2) ? areaCm2 : 0);
  if (area === 0) return 0;
  if (area < 0.3) return 1;
  if (area <= 0.6) return 2;
  if (area <= 1.0) return 3;
  if (area <= 2.0) return 4;
  if (area <= 3.0) return 5;
  if (area <= 4.0) return 6;
  if (area <= 8.0) return 7;
  if (area <= 12.0) return 8;
  if (area <= 24.0) return 9;
  return 10;
}

export const PUSH_EXUDATE_OPTIONS = [
  { score: 0, label: '0 = ไม่มีเลย' },
  { score: 1, label: '1 = เล็กน้อย (ติดผ้าก๊อซ)' },
  { score: 2, label: '2 = ปานกลาง (ชุ่มผ้าก๊อซ)' },
  { score: 3, label: '3 = มาก (เปียกแฉะถึงเสื้อผ้า)' },
];

export const PUSH_TISSUE_OPTIONS = [
  { score: 0, label: '0 = แผลปิด' },
  { score: 1, label: '1 = ผิวหนังใหม่สีชมพู (Epithelialization)' },
  { score: 2, label: '2 = พื้นแผลสีชมพูหรือแดงเป็นมันวาว (Granulation)' },
  { score: 3, label: '3 = เนื้อตายสีเหลือง/ขาว (Slough)' },
  { score: 4, label: '4 = เนื้อตายสีดำ/น้ำตาลติดแน่น (Necrotic tissue)' },
];

export const WOUND_ORIGIN_LABELS = {
  home: 'บ้าน',
  care_center: 'ศูนย์ดูแลผู้ป่วย',
  hospital: 'โรงพยาบาล',
} as const;

export const GENDER_LABELS = {
  male: 'ชาย',
  female: 'หญิง',
  '': '-',
} as const;

export const WOUND_TYPE_PI = 'Pressure injury (PI)';
export const WOUND_TYPE_IAD = 'Incontinence-Associated Dermatitis (IAD)';

export const WOUND_TYPE_OPTIONS = [WOUND_TYPE_PI, WOUND_TYPE_IAD] as const;

export const ANATOMICAL_SITE_OPTIONS = [
  'ท้ายทอย',
  'สะบัก',
  'กระดูกสันหลัง',
  'ข้อศอก',
  'กระดูกก้นกบ',
  'ปุ่มกระดูกก้น',
  'ไหล่',
  'สะโพก',
  'ปุ่มกระดูกเข่า',
  'ตาตุ่ม',
  'ข้อเท้า',
  'ส้นเท้า',
  'ฝ่าเท้า',
  'ขอบใบหู',
  'ดั้งจมูก',
  'ข้อมือ',
  'บริเวณท่อระบายต่างๆ',
  'อื่นๆ',
];

export interface GradingOption {
  value: string;
  label: string;
}

export const PI_GRADING_OPTIONS: GradingOption[] = [
  { value: 'Stage 1', label: 'Stage 1 (รอยแดงไม่จาง / ผิวหนังยังไม่แตก)' },
  { value: 'Stage 2', label: 'Stage 2 (สูญเสียผิวหนังบางส่วน)' },
  { value: 'Stage 3', label: 'Stage 3 (สูญเสียผิวหนังทุกชั้นถึงชั้นไขมัน)' },
  { value: 'Stage 4', label: 'Stage 4 (ลึกถึงกล้ามเนื้อ เส้นเอ็น หรือกระดูก)' },
  { value: 'Unstageable', label: 'Unstageable (ไม่สามารถระบุความลึกได้)' },
  {
    value: 'Deep Tissue Injury / DTI',
    label: 'Deep Tissue Injury / DTI (บาดเจ็บเนื้อเยื่อชั้นลึก)',
  },
];

export const IAD_GRADING_OPTIONS: GradingOption[] = [
  { value: 'Category 0', label: 'Category 0 ผิวหนังปกติ' },
  {
    value: 'Category 1',
    label: 'Category 1 ผิวหนังมีรอยแดง แต่ผิวหนังยังคงสภาพสมบูรณ์',
  },
  {
    value: 'Category 2',
    label: 'Category 2 ผิวหนังสูญเสียความสมบูรณ์หรือเป็นแผลเปิดตื้น',
  },
];

export const GRADING_OPTIONS = [
  'Stage 1',
  'Stage 2',
  'Stage 3',
  'Stage 4',
  'Unstageable',
  'Deep Tissue Injury / DTI',
  'Category 0',
  'Category 1',
  'Category 2',
];

export interface CareChecklistItem {
  id: string;
  label: string;
  text: string;
  subItems?: { id: string; label: string; text: string }[];
}

export const PREVENTION_BUNDLE_OPTIONS: CareChecklistItem[] = [
  {
    id: 'pb_risk_skin',
    label: 'การประเมินความเสี่ยงและผิวหนัง',
    text: 'การประเมินความเสี่ยงและผิวหนัง',
  },
  {
    id: 'pb_skin_moisture',
    label:
      'การดูแลผิวหนังและความชื้น : ทำความสะอาดผิวด้วยผลิตภัณฑ์ที่มีค่า pH สมดุลกับผิว และทาครีมบำรุงให้ความชุ่มชื้น (moisturizer) และทาผลิตภัณฑ์เคลือบป้องกันผิว (barrier cream/film)',
    text: 'การดูแลผิวหนังและความชื้น : ทำความสะอาดผิวด้วยผลิตภัณฑ์ที่มีค่า pH สมดุลกับผิว และทาครีมบำรุงให้ความชุ่มชื้น (moisturizer) และทาผลิตภัณฑ์เคลือบป้องกันผิว (barrier cream/film)',
  },
  {
    id: 'pb_reposition',
    label: 'การพลิกตะแคงตัวและการจัดท่า ทุก 2–4 ชั่วโมง',
    text: 'การพลิกตะแคงตัวและการจัดท่า ทุก 2–4 ชั่วโมง',
  },
  {
    id: 'pb_pressure_device',
    label: 'อุปกรณ์ลดแรงกดและวัสดุป้องกัน : แปะแผ่นปิดแผลชนิดซิลิโคนโฟมหลายชั้น',
    text: 'อุปกรณ์ลดแรงกดและวัสดุป้องกัน : แปะแผ่นปิดแผลชนิดซิลิโคนโฟมหลายชั้น',
  },
  {
    id: 'pb_nutrition',
    label: 'โภชนาการ',
    text: 'โภชนาการ',
  },
];

export const WOUND_MANAGEMENT_OPTIONS: CareChecklistItem[] = [
  {
    id: 'wm_assessment',
    label:
      'การประเมินแผล : บันทึกตำแหน่ง ระดับ (Stage) ขนาด (กว้าง x ยาว x ลึก) โพรงใต้แผล (undermining/tunneling) ลักษณะพื้นแผล ปริมาณสารคัดหลั่ง ขอบแผล และสัญญาณการติดเชื้อ',
    text: 'การประเมินแผล : บันทึกตำแหน่ง ระดับ (Stage) ขนาด (กว้าง x ยาว x ลึก) โพรงใต้แผล (undermining/tunneling) ลักษณะพื้นแผล ปริมาณสารคัดหลั่ง ขอบแผล และสัญญาณการติดเชื้อ',
  },
  {
    id: 'wm_cleansing',
    label: 'การทำความสะอาดแผล โดยใช้ NSS',
    text: 'การทำความสะอาดแผล โดยใช้ NSS',
  },
  {
    id: 'wm_dressing',
    label: 'การเลือกวัสดุปิดแผล',
    text: 'การเลือกวัสดุปิดแผล',
    subItems: [
      {
        id: 'wm_dressing_stage2',
        label: 'แผลตื้น/ซึมน้อย (Stage 2): Hydrocolloid, Transparent film หรือ Thin foam',
        text: 'การเลือกวัสดุปิดแผล (แผลตื้น/ซึมน้อย Stage 2): Hydrocolloid, Transparent film หรือ Thin foam',
      },
      {
        id: 'wm_dressing_stage34',
        label: 'แผลซึมปานกลาง–มาก (Stage 3–4): Polyurethane foam, Calcium alginate หรือ Hydrofiber',
        text: 'การเลือกวัสดุปิดแผล (แผลซึมปานกลาง–มาก Stage 3–4): Polyurethane foam, Calcium alginate หรือ Hydrofiber',
      },
      {
        id: 'wm_dressing_cavity',
        label: 'แผลมีโพรงลึก: ใส่วัสดุเติมช่องว่าง (cavity filler) แบบหลวม ๆ ไม่ยัดแน่นจนกดเนื้อเยื่อ',
        text: 'การเลือกวัสดุปิดแผล (แผลมีโพรงลึก): ใส่วัสดุเติมช่องว่าง (cavity filler) แบบหลวม ๆ ไม่ยัดแน่นจนกดเนื้อเยื่อ',
      },
    ],
  },
  {
    id: 'wm_infection',
    label:
      'การจัดการติดเชื้อ : เฝ้าระวังอาการติดเชื้อเฉพาะที่ (บวม แดง ร้อน ปวดมากขึ้น มีหนอง กลิ่นเหม็น แผลไม่หาย) พิจารณาวัสดุปิดแผลที่มีสารต้านจุลชีพ (เช่น Silver dressing)',
    text: 'การจัดการติดเชื้อ : เฝ้าระวังอาการติดเชื้อเฉพาะที่ (บวม แดง ร้อน ปวดมากขึ้น มีหนอง กลิ่นเหม็น แผลไม่หาย) พิจารณาวัสดุปิดแผลที่มีสารต้านจุลชีพ (เช่น Silver dressing)',
  },
];

export const HOSPITAL_UNIT_PRESETS = [
  'CCU (หอผู้ป่วยวิกฤตโรคหัวใจ)',
  'CTICU (หอผู้ป่วยวิกฤตศัลยกรรมหัวใจและทรวงอก)',
  'ICU อายุรกรรม',
  'ER (ห้องฉุกเฉิน)',
  'หอผู้ป่วยในอายุรกรรมหัวใจ',
  'ส่งต่อจากโรงพยาบาลอื่น',
];
