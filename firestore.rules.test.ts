/**
 * Security rules verification suite covering the Dirty Dozen adversarial payloads.
 * Run against Firebase Firestore Emulator when available.
 */
import { readFileSync } from 'fs';

export const DIRTY_DOZEN_TESTS = [
  {
    id: 1,
    name: 'Unauthenticated Read on /santri',
    operation: 'get /santri/snt_01 without auth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Directory Scraping via list on /birthDateIndex',
    operation: 'list /birthDateIndex as authenticated guardian',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Spoofed Guardian Binding with Wrong BirthDate',
    operation: 'create /guardianBindings/{uid} with mismatched birthDate',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Account Binding Hijack',
    operation: 'create /guardianBindings/{otherUid} as guardian A',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unbound Mutabaah Write',
    operation: 'create /mutabaahLogs/snt_02__2026-12-17 while bound to snt_01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection',
    operation: 'create /mutabaahLogs/snt_01__2026-12-17 with extra ghost field',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unverified Email Spoof',
    operation: 'create /santri/snt_99 with email_verified=false',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Self-Assigned Admin Escalation',
    operation: 'create /admins/{uid} as non-admin user',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create /mutabaahLogs with custom timestamp instead of request.time',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Invalid Prayer Enum Poisoning',
    operation: 'create /mutabaahLogs with sholat.subuh = "invalid"',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Resource Exhaustion String',
    operation: 'create /mutabaahLogs with 10000-char catatanWali',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable Field Mutation on Update',
    operation: 'update /mutabaahLogs changing santriId or createdAt',
    expected: 'PERMISSION_DENIED',
  },
];

export function verifyRulesStructure(rulesPath = './firestore.rules') {
  const rules = readFileSync(rulesPath, 'utf8');
  const requiredGuards = [
    'match /{document=**}',
    'email_verified == true',
    'isValidSantri',
    'isValidBirthDateIndex',
    'isValidGuardianBinding',
    'isValidMurajaahTarget',
    'isValidMutabaahLog',
    'affectedKeys().hasOnly',
  ];
  for (const guard of requiredGuards) {
    if (!rules.includes(guard)) {
      throw new Error(`Missing required security guard: ${guard}`);
    }
  }
  return true;
}
