import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysToDateKey,
  BLUEPRINT_LIMITS,
  getTodayDateKey,
  sanitizeStr,
  type BirthDateIndexEntry,
  type GuardianBinding,
  type KemandirianMap,
  type MurajaahStatus,
  type MurajaahTarget,
  type MutabaahLog,
  type SantriGender,
  type SantriProfile,
  type SholatMap,
  type UstazAccessRecord,
} from '../types/mutabaah';

const BOOTSTRAPPED_ADMIN_EMAIL = 'akunkhairukum@gmail.com';
const LOCAL_BINDING_KEY_PREFIX = 'khairukum_saved_child_';

export function getLocalSavedBinding(uid: string): GuardianBinding | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_BINDING_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuardianBinding;
    if (parsed && parsed.santriId && parsed.birthDate) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setLocalSavedBinding(uid: string, binding: GuardianBinding | null): void {
  try {
    if (!binding) {
      localStorage.removeItem(`${LOCAL_BINDING_KEY_PREFIX}${uid}`);
    } else {
      localStorage.setItem(`${LOCAL_BINDING_KEY_PREFIX}${uid}`, JSON.stringify(binding));
    }
  } catch {
    // Ignore storage quota errors
  }
}

// --- Birth Date Index Parsing ---
function parseBirthDateLabels(labels: string[]): BirthDateIndexEntry[] {
  return labels
    .map((raw) => {
      const [santriId, name, kelas] = raw.split('::');
      if (!santriId || !name) return null;
      return { santriId, name, kelas: kelas || '-' };
    })
    .filter((item): item is BirthDateIndexEntry => item !== null);
}

export async function lookupSantriByBirthDate(
  birthDate: string
): Promise<BirthDateIndexEntry[]> {
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(birthDate)) {
    throw new Error('Format tanggal lahir tidak valid.');
  }
  const path = `birthDateIndex/${birthDate}`;
  try {
    const snap = await getDoc(doc(db, 'birthDateIndex', birthDate));
    if (!snap.exists()) return [];
    const data = snap.data() as { santriLabels?: string[] };
    return parseBirthDateLabels(data.santriLabels || []);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// --- Wali Santri Binding & Data ---
export async function loadGuardianBinding(uid: string): Promise<GuardianBinding | null> {
  const path = `guardianBindings/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'guardianBindings', uid));
    if (!snap.exists()) return null;
    const binding = snap.data() as GuardianBinding;
    setLocalSavedBinding(uid, binding);
    return binding;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveGuardianBinding(
  uid: string,
  entry: BirthDateIndexEntry,
  birthDate: string,
  hasExistingBinding: boolean
): Promise<GuardianBinding> {
  const path = `guardianBindings/${uid}`;
  const payload = {
    uid,
    santriId: sanitizeStr(entry.santriId, BLUEPRINT_LIMITS.SANTRI_ID_MAX),
    birthDate,
    santriName: sanitizeStr(entry.name, BLUEPRINT_LIMITS.NAME_MAX),
    kelas: sanitizeStr(entry.kelas || '-', BLUEPRINT_LIMITS.KELAS_MAX),
    updatedAt: serverTimestamp(),
  };

  try {
    if (hasExistingBinding) {
      await updateDoc(doc(db, 'guardianBindings', uid), {
        santriId: payload.santriId,
        birthDate: payload.birthDate,
        santriName: payload.santriName,
        kelas: payload.kelas,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'guardianBindings', uid), payload);
    }
    const localCopy: GuardianBinding = {
      uid,
      santriId: payload.santriId,
      birthDate: payload.birthDate,
      santriName: payload.santriName,
      kelas: payload.kelas,
    };
    setLocalSavedBinding(uid, localCopy);
    return localCopy;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSantriProfile(santriId: string): Promise<SantriProfile | null> {
  const path = `santri/${santriId}`;
  try {
    const snap = await getDoc(doc(db, 'santri', santriId));
    if (!snap.exists()) return null;
    return snap.data() as SantriProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function normalizeDateToKey(rawVal: unknown): string {
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (!trimmed) return '';
    // Standard YYYY-MM-DD or ISO datetime starting with YYYY-MM-DD
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }
    // DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmyMatch) {
      return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return '';
  }
  if (typeof rawVal === 'object' && rawVal !== null) {
    const maybe = rawVal as { toDate?: () => Date; seconds?: number };
    let dt: Date | null = null;
    if (typeof maybe.toDate === 'function') {
      dt = maybe.toDate();
    } else if (typeof maybe.seconds === 'number') {
      dt = new Date(maybe.seconds * 1000);
    }
    if (dt && !Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  return '';
}

function normalizeMurajaahTarget(raw: Record<string, unknown>, docId: string): MurajaahTarget {
  const rawSantriId =
    typeof raw.santriId === 'string'
      ? raw.santriId.trim()
      : typeof raw.santri_id === 'string'
      ? raw.santri_id.trim()
      : '';
  let normalizedDate = normalizeDateToKey(raw.date ?? raw.tanggal);
  if (!normalizedDate && docId.includes('__')) {
    const parts = docId.split('__');
    normalizedDate = normalizeDateToKey(parts[parts.length - 1]);
  }
  const targetJuz =
    typeof raw.targetJuz === 'string'
      ? raw.targetJuz.trim()
      : typeof raw.target === 'string'
      ? raw.target.trim()
      : typeof raw.targetMurajaah === 'string'
      ? raw.targetMurajaah.trim()
      : '';
  const notes =
    typeof raw.notes === 'string'
      ? raw.notes.trim()
      : typeof raw.catatan === 'string'
      ? raw.catatan.trim()
      : typeof raw.arahan === 'string'
      ? raw.arahan.trim()
      : '';

  return {
    santriId: rawSantriId || (docId.includes('__') ? docId.split('__')[0] : ''),
    date: normalizedDate,
    targetJuz,
    notes,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : '',
    updatedAt: raw.updatedAt,
  };
}

function formatTargetErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'Izin membaca jadwal ditolak (permission-denied). Pastikan akun sudah terhubung dengan data ananda yang sesuai.';
  }
  if (code === 'failed-precondition') {
    return 'Query jadwal memerlukan penyesuaian indeks database (failed-precondition).';
  }
  if (code === 'unavailable') {
    return 'Koneksi ke database sedang terganggu (unavailable).';
  }
  if (error instanceof Error && error.message) {
    return code ? `${error.message} (${code})` : error.message;
  }
  return 'Gagal memuat jadwal target muraja\'ah.';
}

export async function loadSantriTargets(
  santriId: string,
  fromServer = false
): Promise<MurajaahTarget[]> {
  const path = 'murajaahTargets';
  try {
    const q = query(
      collection(db, 'murajaahTargets'),
      where('santriId', '==', santriId),
      limit(365)
    );
    const snap = fromServer ? await getDocsFromServer(q) : await getDocs(q);
    return snap.docs
      .map((d) => normalizeMurajaahTarget(d.data() as Record<string, unknown>, d.id))
      .filter((t) => t.date.length > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeSantriTargets(
  santriId: string,
  onData: (targets: MurajaahTarget[]) => void,
  onError: (message: string) => void
): () => void {
  const q = query(
    collection(db, 'murajaahTargets'),
    where('santriId', '==', santriId),
    limit(365)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeMurajaahTarget(d.data() as Record<string, unknown>, d.id))
        .filter((t) => t.date.length > 0)
        .sort((a, b) => a.date.localeCompare(b.date));
      onData(list);
    },
    (error) => {
      console.error('Failed subscribing murajaahTargets:', error);
      onError(formatTargetErrorMessage(error));
    }
  );
}

export async function loadSantriLogs(santriId: string): Promise<MutabaahLog[]> {
  const path = 'mutabaahLogs';
  try {
    const q = query(
      collection(db, 'mutabaahLogs'),
      where('santriId', '==', santriId),
      limit(90)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MutabaahLog)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMutabaahLog(params: {
  santriId: string;
  date: string;
  santriName: string;
  sholat: SholatMap;
  murajaahDone: boolean;
  murajaahStatus: MurajaahStatus;
  murajaahNote: string;
  extraMurajaah: string[];
  targetJuzSnapshot: string;
  kemandirian: KemandirianMap;
  catatanWali: string;
  submittedBy: string;
  isUpdate: boolean;
}): Promise<MutabaahLog> {
  const logId = `${params.santriId}__${params.date}`;
  const path = `mutabaahLogs/${logId}`;
  const sanitizedName = sanitizeStr(params.santriName, BLUEPRINT_LIMITS.NAME_MAX);
  const sanitizedTarget = sanitizeStr(
    params.targetJuzSnapshot,
    BLUEPRINT_LIMITS.TARGET_JUZ_MAX
  );
  const sanitizedMurajaahNote = sanitizeStr(
    params.murajaahNote,
    BLUEPRINT_LIMITS.MURAJAAH_NOTE_MAX
  );
  const sanitizedExtra = params.extraMurajaah
    .map((item) => sanitizeStr(item, BLUEPRINT_LIMITS.TARGET_JUZ_MAX))
    .filter((item) => item.length > 0)
    .slice(0, BLUEPRINT_LIMITS.EXTRA_MURAJAAH_MAX);
  const sanitizedCatatan = sanitizeStr(
    params.catatanWali,
    BLUEPRINT_LIMITS.CATATAN_WALI_MAX
  );
  const resolvedDone = params.murajaahStatus === 'selesai';
  const now = new Date();

  try {
    if (params.isUpdate) {
      await updateDoc(doc(db, 'mutabaahLogs', logId), {
        santriName: sanitizedName,
        sholat: params.sholat,
        murajaahDone: resolvedDone,
        murajaahStatus: params.murajaahStatus,
        murajaahNote: sanitizedMurajaahNote,
        extraMurajaah: sanitizedExtra,
        targetJuzSnapshot: sanitizedTarget,
        kemandirian: params.kemandirian,
        catatanWali: sanitizedCatatan,
        submittedBy: params.submittedBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'mutabaahLogs', logId), {
        santriId: params.santriId,
        date: params.date,
        santriName: sanitizedName,
        sholat: params.sholat,
        murajaahDone: resolvedDone,
        murajaahStatus: params.murajaahStatus,
        murajaahNote: sanitizedMurajaahNote,
        extraMurajaah: sanitizedExtra,
        targetJuzSnapshot: sanitizedTarget,
        kemandirian: params.kemandirian,
        catatanWali: sanitizedCatatan,
        submittedBy: params.submittedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      santriId: params.santriId,
      date: params.date,
      santriName: sanitizedName,
      sholat: params.sholat,
      murajaahDone: resolvedDone,
      murajaahStatus: params.murajaahStatus,
      murajaahNote: sanitizedMurajaahNote,
      extraMurajaah: sanitizedExtra,
      targetJuzSnapshot: sanitizedTarget,
      kemandirian: params.kemandirian,
      catatanWali: sanitizedCatatan,
      submittedBy: params.submittedBy,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      params.isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

// --- Ustaz Role & Portal Operations ---
export async function checkIsUstaz(user: User): Promise<{ isUstaz: boolean; isAdmin: boolean }> {
  if (!user.emailVerified) {
    return { isUstaz: false, isAdmin: false };
  }
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return { isUstaz: true, isAdmin: true };
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return { isUstaz: true, isAdmin: true };
    }
  } catch {
    // Ignore and continue checking ustazAccess
  }
  if (user.email) {
    try {
      const accessSnap = await getDoc(doc(db, 'ustazAccess', user.email));
      if (accessSnap.exists()) {
        return { isUstaz: true, isAdmin: false };
      }
    } catch {
      return { isUstaz: false, isAdmin: false };
    }
  }
  return { isUstaz: false, isAdmin: false };
}

export async function loadAllSantri(): Promise<SantriProfile[]> {
  const path = 'santri';
  try {
    const q = query(collection(db, 'santri'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SantriProfile)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function syncBirthDateIndexEntry(
  birthDate: string,
  action: 'add' | 'remove',
  santri: { santriId: string; name: string; kelas: string }
): Promise<void> {
  const idxRef = doc(db, 'birthDateIndex', birthDate);
  const snap = await getDoc(idxRef);
  let ids: string[] = [];
  let labels: string[] = [];
  if (snap.exists()) {
    const data = snap.data() as { santriIds?: string[]; santriLabels?: string[] };
    ids = [...(data.santriIds || [])];
    labels = [...(data.santriLabels || [])];
  }

  ids = ids.filter((id) => id !== santri.santriId);
  labels = labels.filter((lbl) => !lbl.startsWith(`${santri.santriId}::`));

  if (action === 'add') {
    if (ids.length >= 10) {
      throw new Error('Maksimal 10 santri dapat berbagi tanggal lahir yang sama.');
    }
    ids.push(santri.santriId);
    labels.push(`${santri.santriId}::${santri.name}::${santri.kelas}`);
  }

  if (snap.exists()) {
    await updateDoc(idxRef, {
      santriIds: ids,
      santriLabels: labels,
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'add') {
    await setDoc(idxRef, {
      birthDate,
      santriIds: ids,
      santriLabels: labels,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function upsertSantri(params: {
  santriId?: string;
  name: string;
  birthDate: string;
  kelas: string;
  halaqah: string;
  defaultTargetJuz: string;
  uid: string;
  previousBirthDate?: string;
}): Promise<SantriProfile> {
  const cleanName = sanitizeStr(params.name, BLUEPRINT_LIMITS.NAME_MAX);
  const cleanKelas = sanitizeStr(params.kelas, BLUEPRINT_LIMITS.KELAS_MAX);
  const cleanHalaqah = sanitizeStr(params.halaqah, BLUEPRINT_LIMITS.HALAQAH_MAX);
  const cleanTarget = sanitizeStr(params.defaultTargetJuz, BLUEPRINT_LIMITS.TARGET_JUZ_MAX);

  if (cleanName.length < 2) throw new Error('Nama santri minimal 2 karakter.');
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(params.birthDate)) {
    throw new Error('Format tanggal lahir wajib YYYY-MM-DD.');
  }
  if (!cleanKelas) throw new Error('Kelas santri wajib diisi.');

  const isEdit = Boolean(params.santriId);
  const santriId =
    params.santriId ||
    `snt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `santri/${santriId}`;

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'santri', santriId), {
        name: cleanName,
        birthDate: params.birthDate,
        kelas: cleanKelas,
        halaqah: cleanHalaqah,
        defaultTargetJuz: cleanTarget,
        updatedAt: serverTimestamp(),
      });
      if (params.previousBirthDate && params.previousBirthDate !== params.birthDate) {
        await syncBirthDateIndexEntry(params.previousBirthDate, 'remove', {
          santriId,
          name: cleanName,
          kelas: cleanKelas,
        });
      }
    } else {
      await setDoc(doc(db, 'santri', santriId), {
        santriId,
        name: cleanName,
        birthDate: params.birthDate,
        kelas: cleanKelas,
        halaqah: cleanHalaqah,
        defaultTargetJuz: cleanTarget,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncBirthDateIndexEntry(params.birthDate, 'add', {
      santriId,
      name: cleanName,
      kelas: cleanKelas,
    });

    return {
      santriId,
      name: cleanName,
      birthDate: params.birthDate,
      kelas: cleanKelas,
      halaqah: cleanHalaqah,
      defaultTargetJuz: cleanTarget,
      createdBy: params.uid,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isEdit ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteSantriRecord(santri: SantriProfile): Promise<void> {
  const path = `santri/${santri.santriId}`;
  try {
    await deleteDoc(doc(db, 'santri', santri.santriId));
    await syncBirthDateIndexEntry(santri.birthDate, 'remove', {
      santriId: santri.santriId,
      name: santri.name,
      kelas: santri.kelas,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllTargetsForUstaz(): Promise<MurajaahTarget[]> {
  const path = 'murajaahTargets';
  try {
    const q = query(collection(db, 'murajaahTargets'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MurajaahTarget);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertMurajaahTarget(params: {
  santriId: string;
  date: string;
  targetJuz: string;
  notes: string;
  uid: string;
  isExisting: boolean;
}): Promise<MurajaahTarget> {
  const targetId = `${params.santriId}__${params.date}`;
  const path = `murajaahTargets/${targetId}`;
  const cleanJuz = sanitizeStr(params.targetJuz, BLUEPRINT_LIMITS.TARGET_JUZ_MAX);
  const cleanNotes = sanitizeStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX);
  if (!cleanJuz) throw new Error('Target Juz murajaah wajib diisi.');

  try {
    if (params.isExisting) {
      await updateDoc(doc(db, 'murajaahTargets', targetId), {
        targetJuz: cleanJuz,
        notes: cleanNotes,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'murajaahTargets', targetId), {
        santriId: params.santriId,
        date: params.date,
        targetJuz: cleanJuz,
        notes: cleanNotes,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      santriId: params.santriId,
      date: params.date,
      targetJuz: cleanJuz,
      notes: cleanNotes,
      updatedBy: params.uid,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      params.isExisting ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function batchSetMurajaahTargets(params: {
  entries: { santriId: string; date: string; targetJuz: string; notes: string }[];
  uid: string;
}): Promise<void> {
  const path = 'murajaahTargets';
  try {
    const chunkSize = 400;
    for (let i = 0; i < params.entries.length; i += chunkSize) {
      const batch = writeBatch(db);
      const slice = params.entries.slice(i, i + chunkSize);
      for (const entry of slice) {
        const cleanJuz = sanitizeStr(entry.targetJuz, BLUEPRINT_LIMITS.TARGET_JUZ_MAX);
        if (!cleanJuz) continue;
        const targetId = `${entry.santriId}__${entry.date}`;
        batch.set(doc(db, 'murajaahTargets', targetId), {
          santriId: entry.santriId,
          date: entry.date,
          targetJuz: cleanJuz,
          notes: sanitizeStr(entry.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadLogsByDateForUstaz(date: string): Promise<MutabaahLog[]> {
  const path = 'mutabaahLogs';
  try {
    const q = query(
      collection(db, 'mutabaahLogs'),
      where('date', '==', date),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MutabaahLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadUstazAccessList(): Promise<UstazAccessRecord[]> {
  const path = 'ustazAccess';
  try {
    const q = query(collection(db, 'ustazAccess'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UstazAccessRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addUstazAccess(
  email: string,
  name: string,
  addedByUid: string
): Promise<void> {
  const cleanEmail = sanitizeStr(email.toLowerCase(), BLUEPRINT_LIMITS.EMAIL_MAX);
  const cleanName = sanitizeStr(name, BLUEPRINT_LIMITS.NAME_MAX);
  if (!cleanEmail.includes('@')) throw new Error('Email tidak valid.');
  if (cleanName.length < 2) throw new Error('Nama ustadz minimal 2 karakter.');
  const path = `ustazAccess/${cleanEmail}`;
  try {
    await setDoc(doc(db, 'ustazAccess', cleanEmail), {
      email: cleanEmail,
      name: cleanName,
      addedBy: addedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeUstazAccess(email: string): Promise<void> {
  const path = `ustazAccess/${email}`;
  try {
    await deleteDoc(doc(db, 'ustazAccess', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleSantriData(uid: string): Promise<number> {
  const existing = await loadAllSantri();
  if (existing.length > 0) return 0;

  const samples: Array<{
    santriId: string;
    name: string;
    birthDate: string;
    kelas: string;
    halaqah: string;
    defaultTargetJuz: string;
    gender: SantriGender;
  }> = [
    {
      santriId: 'snt_ahmad_fauzan',
      name: 'Ahmad Fauzan Al-Farisi',
      birthDate: '2012-05-14',
      kelas: 'Kelas 7A',
      halaqah: 'Halaqah Ust. Zayd',
      defaultTargetJuz: 'Juz 30 (An-Naba - An-Nas)',
      gender: 'ikhwan',
    },
    {
      santriId: 'snt_aisyah_humaira',
      name: 'Aisyah Humaira Azzahra',
      birthDate: '2013-08-22',
      kelas: 'Kelas 7B',
      halaqah: 'Halaqah Usth. Maryam',
      defaultTargetJuz: 'Juz 29 (Al-Mulk - Al-Mursalat)',
      gender: 'akhwat',
    },
    {
      santriId: 'snt_muhammad_rayyan',
      name: 'Muhammad Rayyan Hakim',
      birthDate: '2011-11-03',
      kelas: 'Kelas 8A',
      halaqah: 'Halaqah Ust. Bilal',
      defaultTargetJuz: 'Juz 1 (Al-Baqarah 1-141)',
      gender: 'ikhwan',
    },
    {
      santriId: 'snt_fatimah_azzahra',
      name: 'Fatimah Az-Zahra Putri',
      birthDate: '2012-02-19',
      kelas: 'Kelas 8B',
      halaqah: 'Halaqah Usth. Khadijah',
      defaultTargetJuz: 'Juz 28 (Al-Mujadilah - At-Tahrim)',
      gender: 'akhwat',
    },
    {
      santriId: 'snt_umar_abdillah',
      name: 'Umar Abdillah Mansur',
      birthDate: '2010-09-10',
      kelas: 'Kelas 9A',
      halaqah: 'Halaqah Ust. Zayd',
      defaultTargetJuz: 'Juz 2 (Al-Baqarah 142-252)',
      gender: 'ikhwan',
    },
    {
      santriId: 'snt_hafshah_nabila',
      name: 'Hafshah Nabila Salsabila',
      birthDate: '2011-04-27',
      kelas: 'Kelas 9B',
      halaqah: 'Halaqah Usth. Maryam',
      defaultTargetJuz: 'Juz 27 (Adz-Dzariyat - Al-Hadid)',
      gender: 'akhwat',
    },
  ];

  const today = getTodayDateKey();
  const batch = writeBatch(db);

  for (const s of samples) {
    batch.set(doc(db, 'santri', s.santriId), {
      ...s,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'birthDateIndex', s.birthDate), {
      birthDate: s.birthDate,
      santriIds: [s.santriId],
      santriLabels: [`${s.santriId}::${s.name}::${s.kelas}`],
      updatedAt: serverTimestamp(),
    });

    // Target untuk Hari Ini, Besok, dan Lusa
    const dayPlans = [
      { offset: 0, label: s.defaultTargetJuz, note: 'Murajaah mandiri minimal 30 menit' },
      { offset: 1, label: `${s.defaultTargetJuz} · Penguatan`, note: 'Ulangi bagian ayat mutasyabihat' },
      { offset: 2, label: 'Murajaah Juz Sebelumnya', note: 'Setorkan bacaan di hadapan orang tua' },
    ];
    for (const plan of dayPlans) {
      const dKey = addDaysToDateKey(today, plan.offset);
      batch.set(doc(db, 'murajaahTargets', `${s.santriId}__${dKey}`), {
        santriId: s.santriId,
        date: dKey,
        targetJuz: plan.label,
        notes: plan.note,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  }

  await batch.commit();
  return samples.length;
}
