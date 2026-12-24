import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../constants/clinicalData';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const sheetsProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => sheetsProvider.addScope(scope));
sheetsProvider.setCustomParameters({ prompt: 'consent select_account' });

// In-memory OAuth access token cache only (never stored in localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let cachedSheetsEmail: string | null = null;
let isConnectingSheets = false;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedSheetsAccessToken = null;
    cachedSheetsEmail = null;
  } else if (!isConnectingSheets && user.isAnonymous) {
    cachedSheetsAccessToken = null;
    cachedSheetsEmail = null;
  }
});

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function getSheetsAccountEmail(): string | null {
  return cachedSheetsEmail || auth.currentUser?.email || null;
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
  cachedSheetsEmail = null;
}

export async function connectGoogleSheets(): Promise<{ user: User; accessToken: string }> {
  isConnectingSheets = true;
  try {
    const current = auth.currentUser;
    let result;
    if (current && current.isAnonymous) {
      try {
        result = await linkWithPopup(current, sheetsProvider);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'auth/credential-already-in-use') {
          result = await signInWithPopup(auth, sheetsProvider);
        } else {
          throw err;
        }
      }
    } else if (current && current.providerData.some((p) => p.providerId === 'google.com')) {
      try {
        result = await reauthenticateWithPopup(current, sheetsProvider);
      } catch {
        result = await signInWithPopup(auth, sheetsProvider);
      }
    } else {
      result = await signInWithPopup(auth, sheetsProvider);
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับ Access Token สำหรับ Google Sheets กรุณาอนุญาตสิทธิ์และลองใหม่อีกครั้ง');
    }

    cachedSheetsAccessToken = credential.accessToken;
    cachedSheetsEmail = result.user.email || null;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isConnectingSheets = false;
  }
}

export async function checkIsFirebaseAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export async function signInAsGoogleAdmin(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const ok = await checkIsFirebaseAdmin(result.user);
  if (!ok) {
    const wrongEmail = result.user.email || 'บัญชีนี้';
    await signOut(auth).catch(() => {});
    throw new Error(
      `บัญชี ${wrongEmail} ไม่มีสิทธิ์ Admin กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบ (${BOOTSTRAPPED_ADMIN_EMAIL})`
    );
  }
  return result.user;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  diagnostics?: Record<string, unknown>;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  diagnostics?: Record<string, unknown>
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
    ...(diagnostics ? { diagnostics } : {}),
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase ได้ (Client offline)' };
    }
    return { ok: true };
  }
}
