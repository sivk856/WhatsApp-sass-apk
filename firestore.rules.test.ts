/**
 * Security Rules Specification Fixtures — "Dirty Dozen" Payloads
 * Matches security_spec.md and validates client-side constraints mirror firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Write',
    targetPath: '/users/u1/contacts/c1',
    operation: 'create',
    auth: null,
    payload: { ownerId: 'u1', name: 'Test', phone: '+919876543210', tags: [], optedOut: false, notes: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    targetPath: '/users/u1/contacts/c1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: false },
    payload: { ownerId: 'u1', name: 'Test', phone: '+919876543210', tags: [], optedOut: false, notes: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User Read (PII Leak)',
    targetPath: '/users/u1/private/info',
    operation: 'get',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    targetPath: '/users/u1/contacts/c1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { ownerId: 'u2', name: 'Spoof', phone: '+919876543210', tags: [], optedOut: false, notes: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    targetPath: '/users/u1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { ownerId: 'u1', displayName: 'A', workspaceName: 'W', role: 'SUPER_ADMIN', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Email Spoofing Admin Bypass',
    targetPath: '/users/victim/private/info',
    operation: 'get',
    auth: { uid: 'attacker', email: 'sivk856@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    targetPath: '/users/u1/contacts/invalid$id',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { ownerId: 'u1', name: 'Bad ID', phone: '+919876543210', tags: [], optedOut: false, notes: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning on Update',
    targetPath: '/users/u1/contacts/c1',
    operation: 'update',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { optedOut: 'yes', notes: 'x'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Array Overflow',
    targetPath: '/users/u1/contacts/c1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      ownerId: 'u1',
      name: 'Overflow',
      phone: '+919876543210',
      tags: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11'],
      optedOut: false,
      notes: '',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Mutation',
    targetPath: '/users/u1/contacts/c1',
    operation: 'update',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { ownerId: 'u2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client Timestamp Forgery',
    targetPath: '/users/u1/templates/t1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      ownerId: 'u1',
      name: 'welcome_msg',
      category: 'UTILITY',
      language: 'en_US',
      status: 'APPROVED',
      content: 'Hello',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Self-Assigned Admin',
    targetPath: '/admins/u1',
    operation: 'create',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { active: true },
    expected: 'PERMISSION_DENIED',
  },
];
