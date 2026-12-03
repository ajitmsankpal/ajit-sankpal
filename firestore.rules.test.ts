/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Sumai Aircool Systems — Firestore Security Rules
 *
 * Designed for execution against the Firebase Emulator Suite with @firebase/rules-unit-testing.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: 'users' | 'clients' | 'reports';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  reason: string;
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated report creation',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: null,
    payload: { ownerId: 'anon', reportNumber: 'SAS-2026-0001' },
    reason: 'request.auth != null check rejects unauthenticated writes',
  },
  {
    id: 2,
    name: 'Unverified admin email spoofing',
    collection: 'reports',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker-1', email: 'rupali9147@gmail.com', email_verified: false },
    reason: 'isBootstrappedAdmin requires email_verified == true',
  },
  {
    id: 3,
    name: 'Shadow field role escalation on user profile',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: {
      uid: 'tech-1',
      displayName: 'Tech One',
      email: 'tech1@sumai.local',
      designation: 'Technician',
      employeeCode: 'SAS-01',
      isAdmin: true,
    },
    reason: 'hasOnly strict key allowlist rejects shadow field isAdmin',
  },
  {
    id: 4,
    name: 'Shadow ghost field on report update',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { approvedByDirector: true },
    reason: 'affectedKeys().hasOnly() blocks unlisted keys',
  },
  {
    id: 5,
    name: 'Owner UID spoofing on report creation',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { ownerId: 'tech-2', reportNumber: 'SAS-2026-9999' },
    reason: 'isValidServiceReport enforces incoming().ownerId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Immutable ownerId modification on update',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { ownerId: 'tech-2' },
    reason: 'Immortal field rule enforces incoming().ownerId == existing().ownerId',
  },
  {
    id: 7,
    name: 'Cross-tenant client PII read',
    collection: 'clients',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-2', email: 'tech2@sumai.local', email_verified: true },
    reason: 'Client sites restrict get/list to ownerId == request.auth.uid or verified admin',
  },
  {
    id: 8,
    name: 'Orphaned clientId reference on report creation',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { ownerId: 'tech-1', clientId: 'ghost-client-404' },
    reason: 'Global consistency invariant checks exists(/clients/$(clientId)) and ownership',
  },
  {
    id: 9,
    name: 'Terminal state bypass on Completed report',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { workPerformed: 'Tampered after client signature' },
    reason: 'Terminal state gate forbids non-admin edits when existing().status == "Completed"',
  },
  {
    id: 10,
    name: 'Document ID poisoning with invalid characters',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { reportId: '../admin$inject' },
    reason: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128',
  },
  {
    id: 11,
    name: 'Value and size poisoning on readings & summary',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { faultSummary: 'X'.repeat(5000), readings: { supplyAirTemp: 'INVALID_NUM' } },
    reason: 'isValidServiceReport enforces maxLength and numeric regex constraints',
  },
  {
    id: 12,
    name: 'Client-forged timestamp injection',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'tech-1', email: 'tech1@sumai.local', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Temporal integrity requires incoming().createdAt == request.time',
  },
];
