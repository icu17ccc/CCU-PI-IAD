import { Timestamp } from 'firebase/firestore';

export interface BradenDetails {
  sensory: number;       // 1-4
  moisture: number;      // 1-4
  activity: number;      // 1-4
  mobility: number;      // 1-4
  nutrition: number;     // 1-4
  frictionShear: number; // 1-3
}

export interface PushDetails {
  lengthWidthScore: number; // 0-10
  exudateScore: number;     // 0-3
  tissueScore: number;      // 0-4
  areaCm2: number;
}

export interface PushHistoryEntry {
  date: string; // YYYY-MM-DD
  widthCm: number;
  lengthCm: number;
  areaCm2: number;
  lengthWidthScore: number;
  exudateScore: number;
  tissueScore: number;
  totalScore: number;
  assessorId: string;
  assessorName?: string;
  dressingNote?: string;
}

export type WoundOriginType = 'home' | 'care_center' | 'hospital';
export type WoundStatus = 'active' | 'healed';
export type PatientGender = 'male' | 'female' | '';

export interface PatientWoundRecord {
  id: string;
  hn: string;
  patientName: string;
  diagnosis: string;
  age: number;
  gender?: PatientGender;
  admitDate: string;           // YYYY-MM-DD
  woundDiscoveredDate: string; // YYYY-MM-DD
  woundOriginType: WoundOriginType;
  woundOriginDetail: string;
  woundType: string;
  anatomicalSite: string;
  widthCm: number;
  lengthCm: number;
  areaCm2: number;
  sizingDisplay: string;
  grading: string;
  bradenAdmissionScore: number;
  bradenScore: number;
  bradenRiskLevel: string;
  bradenDetails: BradenDetails;
  pushScore: number;
  pushDetails: PushDetails;
  pushHistory: PushHistoryEntry[];
  initialCare: string;
  healedDate: string;          // YYYY-MM-DD or ""
  status: WoundStatus;
  nurseEmployeeId: string;
  nurseName: string;
  createdByUid: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export type PatientWoundInput = Omit<PatientWoundRecord, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>;

export interface WoundStatRecord {
  id: string;
  woundDiscoveredDate: string; // YYYY-MM-DD
  healedDate: string;          // YYYY-MM-DD or ""
  status: WoundStatus;
  woundOriginType: WoundOriginType;
  bradenScore: number;
  pushScore: number;
  grading: string;
  anatomicalSite: string;
  createdByUid?: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export type AuditAction =
  | 'CREATE_RECORD'
  | 'UPDATE_RECORD'
  | 'ADD_PUSH_FOLLOWUP'
  | 'MARK_HEALED'
  | 'DELETE_RECORD'
  | 'EXPORT_CSV'
  | 'NURSE_SHIFT_LOGIN'
  | 'ADMIN_LOGIN';

export interface AuditLog {
  id: string;
  action: AuditAction;
  actorRole: 'nurse' | 'admin';
  actorEmployeeId: string;
  recordId: string;
  hn: string;
  summary: string;
  createdByUid: string;
  createdAt?: Timestamp | Date | null;
}

export type DashboardPeriod = 'daily' | 'monthly' | 'yearly';

export interface StaffSession {
  role: 'nurse' | 'admin';
  employeeId: string;
  displayName: string;
  adminToken?: string;
  adminExpiresAt?: number;
  firebaseAdminVerified?: boolean;
}
