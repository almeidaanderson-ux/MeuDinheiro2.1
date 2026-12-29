'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  type FinanceState,
  DEFAULT_EXPENSE_NAMES,
  PROJECTION_YEARS,
  createEmptyFinanceState,
} from './finance';

export type UserRole = 'admin' | 'editor' | 'viewer';

export const BOOTSTRAP_ADMIN_EMAIL = 'almeidaandersoninfprof@gmail.com';

// Blueprint-synchronized volumetric limits
export const MAX_UID_LEN = 128;
export const MAX_EMAIL_LEN = 160;
export const MAX_NAME_LEN = 120;
export const MAX_NOTES_LEN = 240;
export const MAX_SALARY_LEN = 32;
export const MAX_EXPENSE_NAME_LEN = 80;
export const MAX_URL_LEN = 300;

export interface CommercialSettings {
  kiwifyMensalUrl: string;
  kiwifyVitalicioUrl: string;
  requireLicensedEmail: boolean;
}

export interface AccessPermissionInput {
  email: string;
  fullName: string;
  role: UserRole;
  canEditBudget: boolean;
  canManageGoals: boolean;
  canExport: boolean;
  canManagePermissions: boolean;
  active: boolean;
  notes: string;
}

export interface AccessPermissionRecord extends AccessPermissionInput {
  id: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EffectivePermissions {
  role: UserRole;
  active: boolean;
  accessReason: 'ok' | 'blocked' | 'unlicensed';
  canEditBudget: boolean;
  canManageGoals: boolean;
  canExport: boolean;
  canManagePermissions: boolean;
  isBootstrapAdmin: boolean;
  hasExplicitAdminDoc: boolean;
  permissionRecord: AccessPermissionRecord | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  editor: 'Operador / Editor',
  viewer: 'Visualizador',
};

export const ROLE_PRESETS: Record<
  UserRole,
  Pick<
    AccessPermissionInput,
    'canEditBudget' | 'canManageGoals' | 'canExport' | 'canManagePermissions'
  >
> = {
  admin: {
    canEditBudget: true,
    canManageGoals: true,
    canExport: true,
    canManagePermissions: true,
  },
  editor: {
    canEditBudget: true,
    canManageGoals: true,
    canExport: true,
    canManagePermissions: false,
  },
  viewer: {
    canEditBudget: false,
    canManageGoals: false,
    canExport: false,
    canManagePermissions: false,
  },
};

export function sanitizeString(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

export function normalizeEmail(raw: string): string {
  return sanitizeString(raw, MAX_EMAIL_LEN).toLowerCase();
}

export function isSafeHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_URL_LEN) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeHttpsUrl(raw: string): string {
  const trimmed = sanitizeString(raw, MAX_URL_LEN);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export const DEFAULT_KIWIFY_MENSAL_URL = 'https://pay.kiwify.com.br/me5dYvC';
export const DEFAULT_KIWIFY_VITALICIO_URL = 'https://pay.kiwify.com.br/Pcrm6PR';

export function getEnvCommercialDefaults(): CommercialSettings {
  return {
    kiwifyMensalUrl:
      sanitizeHttpsUrl(process.env.NEXT_PUBLIC_KIWIFY_MENSAL_URL || '') ||
      DEFAULT_KIWIFY_MENSAL_URL,
    kiwifyVitalicioUrl:
      sanitizeHttpsUrl(process.env.NEXT_PUBLIC_KIWIFY_VITALICIO_URL || '') ||
      DEFAULT_KIWIFY_VITALICIO_URL,
    requireLicensedEmail: false,
  };
}

export async function loadCommercialSettings(): Promise<CommercialSettings> {
  const fallback = getEnvCommercialDefaults();
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'commercial'));
    if (!snap.exists()) return fallback;
    const data = snap.data() as Partial<CommercialSettings>;
    return {
      kiwifyMensalUrl: sanitizeHttpsUrl(data.kiwifyMensalUrl || '') || fallback.kiwifyMensalUrl,
      kiwifyVitalicioUrl:
        sanitizeHttpsUrl(data.kiwifyVitalicioUrl || '') || fallback.kiwifyVitalicioUrl,
      requireLicensedEmail: Boolean(data.requireLicensedEmail),
    };
  } catch {
    return fallback;
  }
}

export async function saveCommercialSettings(
  adminUid: string,
  input: CommercialSettings
): Promise<void> {
  const path = 'app_settings/commercial';
  try {
    await setDoc(doc(db, 'app_settings', 'commercial'), {
      kiwifyMensalUrl: sanitizeHttpsUrl(input.kiwifyMensalUrl),
      kiwifyVitalicioUrl: sanitizeHttpsUrl(input.kiwifyVitalicioUrl),
      requireLicensedEmail: Boolean(input.requireLicensedEmail),
      updatedBy: sanitizeString(adminUid, MAX_UID_LEN),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = sanitizeString(
    user.displayName || user.email.split('@')[0] || 'Usuário',
    MAX_NAME_LEN
  );
  const email = sanitizeString(user.email, MAX_EMAIL_LEN);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as Partial<UserProfileRecord>;
      if (existing.displayName !== displayName) {
        await updateDoc(ref, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resolveEffectivePermissions(user: User): Promise<EffectivePermissions> {
  const userEmail = (user.email || '').trim().toLowerCase();
  const isBootstrapAdmin =
    Boolean(user.emailVerified) && userEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  const commercialPromise = loadCommercialSettings();

  let hasExplicitAdminDoc = false;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    hasExplicitAdminDoc = adminSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }

  let permissionRecord: AccessPermissionRecord | null = null;
  if (user.email) {
    try {
      const q = query(
        collection(db, 'access_permissions'),
        where('email', '==', user.email),
        limit(1)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0];
        permissionRecord = {
          id: d.id,
          ...(d.data() as Omit<AccessPermissionRecord, 'id'>),
        };
      } else if (userEmail !== user.email) {
        const qLower = query(
          collection(db, 'access_permissions'),
          where('email', '==', userEmail),
          limit(1)
        );
        const snapLower = await getDocs(qLower);
        if (!snapLower.empty) {
          const d = snapLower.docs[0];
          permissionRecord = {
            id: d.id,
            ...(d.data() as Omit<AccessPermissionRecord, 'id'>),
          };
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'access_permissions');
    }
  }

  const commercialSettings = await commercialPromise;

  if (isBootstrapAdmin || hasExplicitAdminDoc) {
    return {
      role: 'admin',
      active: true,
      accessReason: 'ok',
      canEditBudget: true,
      canManageGoals: true,
      canExport: true,
      canManagePermissions: true,
      isBootstrapAdmin,
      hasExplicitAdminDoc,
      permissionRecord,
    };
  }

  if (permissionRecord) {
    return {
      role: permissionRecord.role,
      active: permissionRecord.active,
      accessReason: permissionRecord.active ? 'ok' : 'blocked',
      canEditBudget: permissionRecord.active && permissionRecord.canEditBudget,
      canManageGoals: permissionRecord.active && permissionRecord.canManageGoals,
      canExport: permissionRecord.active && permissionRecord.canExport,
      canManagePermissions: permissionRecord.active && permissionRecord.canManagePermissions,
      isBootstrapAdmin: false,
      hasExplicitAdminDoc: false,
      permissionRecord,
    };
  }

  if (commercialSettings.requireLicensedEmail) {
    return {
      role: 'viewer',
      active: false,
      accessReason: 'unlicensed',
      canEditBudget: false,
      canManageGoals: false,
      canExport: false,
      canManagePermissions: false,
      isBootstrapAdmin: false,
      hasExplicitAdminDoc: false,
      permissionRecord: null,
    };
  }

  // Standard verified self-service user: can manage their own personal budget
  return {
    role: 'editor',
    active: true,
    accessReason: 'ok',
    canEditBudget: true,
    canManageGoals: true,
    canExport: true,
    canManagePermissions: false,
    isBootstrapAdmin: false,
    hasExplicitAdminDoc: false,
    permissionRecord: null,
  };
}

export async function listAccessPermissions(): Promise<AccessPermissionRecord[]> {
  const path = 'access_permissions';
  try {
    const q = query(
      collection(db, path),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AccessPermissionRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAccessPermission(
  adminUid: string,
  input: AccessPermissionInput
): Promise<string> {
  const path = 'access_permissions';
  const ref = doc(collection(db, path));
  const payload = {
    email: normalizeEmail(input.email),
    fullName: sanitizeString(input.fullName, MAX_NAME_LEN),
    role: input.role,
    canEditBudget: Boolean(input.canEditBudget),
    canManageGoals: Boolean(input.canManageGoals),
    canExport: Boolean(input.canExport),
    canManagePermissions: Boolean(input.canManagePermissions),
    active: Boolean(input.active),
    notes: sanitizeString(input.notes, MAX_NOTES_LEN),
    createdBy: sanitizeString(adminUid, MAX_UID_LEN),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/${ref.id}`);
  }
}

export async function updateAccessPermission(
  permissionId: string,
  input: AccessPermissionInput
): Promise<void> {
  const path = `access_permissions/${permissionId}`;
  const ref = doc(db, 'access_permissions', permissionId);
  try {
    await updateDoc(ref, {
      email: normalizeEmail(input.email),
      fullName: sanitizeString(input.fullName, MAX_NAME_LEN),
      role: input.role,
      canEditBudget: Boolean(input.canEditBudget),
      canManageGoals: Boolean(input.canManageGoals),
      canExport: Boolean(input.canExport),
      canManagePermissions: Boolean(input.canManagePermissions),
      active: Boolean(input.active),
      notes: sanitizeString(input.notes, MAX_NOTES_LEN),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessPermission(permissionId: string): Promise<void> {
  const path = `access_permissions/${permissionId}`;
  try {
    await deleteDoc(doc(db, 'access_permissions', permissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listRegisteredUsers(): Promise<UserProfileRecord[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfileRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAdminGrants(): Promise<string[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function grantAdminAccess(adminUid: string, targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await setDoc(doc(db, 'admins', targetUid), {
      uid: targetUid,
      grantedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeAdminAccess(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserBudget(uid: string): Promise<FinanceState | null> {
  const path = `budgets/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'budgets', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      salary?: string;
      savingsGoal?: string;
      selectedYears?: number;
      expenses?: { id: number; name: string; value: string }[];
      updatedAt?: Timestamp;
    };
    const base = createEmptyFinanceState();
    const expenses = base.expenses.map((def, idx) => {
      const saved = Array.isArray(data.expenses) ? data.expenses[idx] : undefined;
      return {
        id: def.id,
        name:
          typeof saved?.name === 'string' && saved.name.length > 0
            ? saved.name.slice(0, MAX_EXPENSE_NAME_LEN)
            : DEFAULT_EXPENSE_NAMES[idx],
        value: typeof saved?.value === 'string' ? saved.value.slice(0, MAX_SALARY_LEN) : '',
      };
    });

    const selectedYears =
      typeof data.selectedYears === 'number' &&
      PROJECTION_YEARS.includes(data.selectedYears as (typeof PROJECTION_YEARS)[number])
        ? data.selectedYears
        : 1;

    return {
      salary: typeof data.salary === 'string' ? data.salary.slice(0, MAX_SALARY_LEN) : '',
      savingsGoal:
        typeof data.savingsGoal === 'string' ? data.savingsGoal.slice(0, MAX_SALARY_LEN) : '',
      selectedYears,
      expenses,
      updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserBudget(uid: string, state: FinanceState): Promise<void> {
  const path = `budgets/${uid}`;
  const ref = doc(db, 'budgets', uid);
  const sanitizedExpenses = state.expenses.slice(0, 10).map((item, idx) => ({
    id: idx + 1,
    name: sanitizeString(item.name || DEFAULT_EXPENSE_NAMES[idx], MAX_EXPENSE_NAME_LEN),
    value: sanitizeString(item.value, MAX_SALARY_LEN),
  }));

  const selectedYears = PROJECTION_YEARS.includes(
    state.selectedYears as (typeof PROJECTION_YEARS)[number]
  )
    ? state.selectedYears
    : 1;

  const payload = {
    ownerId: uid,
    salary: sanitizeString(state.salary, MAX_SALARY_LEN),
    savingsGoal: sanitizeString(state.savingsGoal, MAX_SALARY_LEN),
    selectedYears,
    expenses: sanitizedExpenses,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        salary: payload.salary,
        savingsGoal: payload.savingsGoal,
        selectedYears: payload.selectedYears,
        expenses: payload.expenses,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
