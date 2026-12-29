// Payload-First Security Spec Verification Harness (Phase 0 TDD)
// Validates structural invariants and expected PERMISSION_DENIED outcomes
// matching security_spec.md and firestore.rules.

export interface DirtyPayloadCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on /budgets/user1',
    collection: '/budgets/user1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoofing admin email',
    collection: '/access_permissions',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Non-admin creating access_permissions with role admin',
    collection: '/access_permissions/perm1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      email: 'attacker@example.com',
      fullName: 'Attacker',
      role: 'admin',
      canEditBudget: true,
      canManageGoals: true,
      canExport: true,
      canManagePermissions: true,
      active: true,
      notes: '',
      createdBy: 'attackerUid',
    },
  },
  {
    id: 4,
    name: 'Non-admin blanket list on /access_permissions',
    collection: '/access_permissions',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-admin reading /users/otherUserUid PII',
    collection: '/users/otherUserUid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-admin self-granting /admins/attackerUid',
    collection: '/admins/attackerUid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attackerUid', grantedBy: 'attackerUid' },
  },
  {
    id: 7,
    name: 'Shadow field injection on /users/{uid}',
    collection: '/users/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user1', displayName: 'User', email: 'u@test.com', isAdmin: true },
  },
  {
    id: 8,
    name: 'Identity spoofing ownerId on /budgets/{uid}',
    collection: '/budgets/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'victimUid', salary: '1000', savingsGoal: '200', selectedYears: 1, expenses: [] },
  },
  {
    id: 9,
    name: 'Client timestamp forgery on create',
    collection: '/users/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user1', displayName: 'User', email: 'u@test.com', createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    id: 10,
    name: 'Oversized or malformed document ID poisoning',
    collection: '/access_permissions/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded expenses array (>10) on /budgets/{uid}',
    collection: '/budgets/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { expenses: new Array(11).fill({ id: 1, name: 'x', value: '1' }) },
  },
  {
    id: 12,
    name: 'Value type poisoning on selectedYears',
    collection: '/budgets/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { selectedYears: 'invalid' },
  },
  {
    id: 13,
    name: 'Non-admin hijacking Kiwify checkout links in /app_settings/commercial',
    collection: '/app_settings/commercial',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      kiwifyMensalUrl: 'https://evil.example/pay',
      kiwifyVitalicioUrl: 'https://evil.example/pay',
      requireLicensedEmail: false,
    },
  },
];
