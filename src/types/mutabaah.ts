export type PrayerStatus = 'berjamaah' | 'sendiri' | 'uzur' | 'belum';

export type PrayerKey = 'subuh' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';

export type KemandirianKey =
  | 'cuciPakaian'
  | 'sapuPel'
  | 'bantuOrtu'
  | 'pijatOrtu'
  | 'rapikanKasur'
  | 'batasHp';

export interface SholatMap {
  subuh: PrayerStatus;
  dzuhur: PrayerStatus;
  ashar: PrayerStatus;
  maghrib: PrayerStatus;
  isya: PrayerStatus;
}

export interface KemandirianMap {
  cuciPakaian: boolean;
  sapuPel: boolean;
  bantuOrtu: boolean;
  pijatOrtu: boolean;
  rapikanKasur: boolean;
  batasHp: boolean;
}

export type SantriGender = 'ikhwan' | 'akhwat';

export type MurajaahStatus = 'belum' | 'sebagian' | 'selesai';

export interface SantriProfile {
  santriId: string;
  name: string;
  birthDate: string; // YYYY-MM-DD
  kelas: string;
  halaqah: string;
  defaultTargetJuz: string;
  gender?: SantriGender;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BirthDateIndexEntry {
  santriId: string;
  name: string;
  kelas: string;
}

export interface GuardianBinding {
  uid: string;
  santriId: string;
  birthDate: string;
  santriName: string;
  kelas: string;
  updatedAt?: unknown;
}

export interface MurajaahTarget {
  santriId: string;
  date: string; // YYYY-MM-DD
  targetJuz: string;
  notes: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface MutabaahLog {
  santriId: string;
  date: string; // YYYY-MM-DD
  santriName: string;
  sholat: SholatMap;
  murajaahDone: boolean;
  murajaahStatus?: MurajaahStatus;
  murajaahNote?: string;
  extraMurajaah?: string[];
  isAkhwat?: boolean;
  targetJuzSnapshot: string;
  kemandirian: KemandirianMap;
  catatanWali: string;
  submittedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UstazAccessRecord {
  email: string;
  name: string;
  addedBy: string;
  createdAt?: unknown;
}

export const PRAYER_ITEMS: { key: PrayerKey; label: string; short: string; timeHint: string }[] = [
  { key: 'subuh', label: 'Salat Subuh', short: 'S', timeHint: 'Fajar' },
  { key: 'dzuhur', label: 'Salat Zuhur', short: 'Z', timeHint: 'Siang' },
  { key: 'ashar', label: 'Salat Asar', short: 'A', timeHint: 'Sore' },
  { key: 'maghrib', label: 'Salat Magrib', short: 'M', timeHint: 'Senja' },
  { key: 'isya', label: 'Salat Isya', short: 'I', timeHint: 'Malam' },
];

export const PRAYER_STATUS_OPTIONS: { value: Exclude<PrayerStatus, 'belum'>; label: string }[] = [
  { value: 'berjamaah', label: 'Berjamaah' },
  { value: 'sendiri', label: 'Sendiri' },
  { value: 'uzur', label: 'Uzur' },
];

export const KEMANDIRIAN_ITEMS: { key: KemandirianKey; label: string; detail: string }[] = [
  {
    key: 'cuciPakaian',
    label: 'Mencuci pakaiannya sendiri',
    detail: 'Mencuci atau membantu menjemur pakaian pribadi secara mandiri',
  },
  {
    key: 'sapuPel',
    label: 'Menyapu atau mengepel rumah',
    detail: 'Membersihkan lantai ruang keluarga, kamar, atau teras rumah',
  },
  {
    key: 'bantuOrtu',
    label: 'Membantu pekerjaan orang tua',
    detail: 'Meringankan tugas harian ayah atau ibu di rumah',
  },
  {
    key: 'pijatOrtu',
    label: 'Memijat ayah atau ibu',
    detail: 'Berbakti kepada orang tua dengan memijat saat beristirahat',
  },
  {
    key: 'rapikanKasur',
    label: 'Merapikan tempat tidur sendiri',
    detail: 'Melipat selimut, menata bantal, dan merapikan sprei setelah bangun',
  },
  {
    key: 'batasHp',
    label: 'Bermain HP tidak lebih dari 4 jam',
    detail: 'Menjaga adab waktu layar maksimal 4 jam dalam sehari',
  },
];

export const DEFAULT_SHOLAT: SholatMap = {
  subuh: 'belum',
  dzuhur: 'belum',
  ashar: 'belum',
  maghrib: 'belum',
  isya: 'belum',
};

export const DEFAULT_KEMANDIRIAN: KemandirianMap = {
  cuciPakaian: false,
  sapuPel: false,
  bantuOrtu: false,
  pijatOrtu: false,
  rapikanKasur: false,
  batasHp: false,
};

export const BLUEPRINT_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  DATE_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  SANTRI_ID_MAX: 64,
  NAME_MIN: 2,
  NAME_MAX: 100,
  KELAS_MAX: 50,
  HALAQAH_MAX: 60,
  TARGET_JUZ_MAX: 80,
  NOTES_MAX: 200,
  MURAJAAH_NOTE_MAX: 200,
  EXTRA_MURAJAAH_MAX: 10,
  CATATAN_WALI_MAX: 300,
  EMAIL_MAX: 150,
};

export const REPORTING_OPEN_HOUR = 5;
export const REPORTING_OPEN_MINUTE = 30;
export const REPORTING_CUTOFF_HOUR = 23;
export const REPORTING_CUTOFF_MINUTE = 0;

export function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const BULAN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const HARI_ID = [
  'Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu',
];

export function formatIndonesianDate(dateKey: string, short = false): string {
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const hari = HARI_ID[dt.getDay()];
  const bulan = short ? BULAN_SHORT[m - 1] : BULAN_ID[m - 1];
  return short ? `${hari}, ${d} ${bulan}` : `${hari}, ${d} ${bulan} ${y}`;
}

export function formatIndonesianDayMonth(dateKey: string): string {
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const hari = HARI_ID[dt.getDay()];
  const bulan = BULAN_ID[m - 1];
  return `${hari}, ${d} ${bulan}`;
}

export function isSundayDateKey(dateKey: string): boolean {
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
}

export function cleanTargetNotes(notes?: string): string {
  if (!notes) return '';
  return notes
    .replace(/\s*\(\s*libur\s+ahad\s*\)\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatBirthDate(dateKey: string): string {
  if (!BLUEPRINT_LIMITS.DATE_REGEX.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${d} ${BULAN_ID[m - 1]} ${y}`;
}

export function getShortRelativePrefix(dateKey: string): string | null {
  const today = getTodayDateKey();
  if (dateKey === today) return 'Hari Ini';
  if (dateKey === addDaysToDateKey(today, -1)) return 'Kemarin';
  if (dateKey === addDaysToDateKey(today, 1)) return 'Besok';
  if (dateKey === addDaysToDateKey(today, 2)) return 'Lusa';
  return null;
}

export function getRelativeDateLabel(dateKey: string): string {
  return getShortRelativePrefix(dateKey) || formatIndonesianDate(dateKey, true);
}

export function getActiveReportingWindow(now: Date = new Date()): {
  activeDate: string;
  calendarToday: string;
  isPastCutoff: boolean;
  isBeforeOpen: boolean;
  isClosed: boolean;
  closedDate: string | null;
  timeText: string;
} {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const calendarToday = `${y}-${m}-${d}`;
  const totalMinutes = now.getHours() * 60 + now.getMinutes();
  const openMinutes = REPORTING_OPEN_HOUR * 60 + REPORTING_OPEN_MINUTE;
  const cutoffMinutes = REPORTING_CUTOFF_HOUR * 60 + REPORTING_CUTOFF_MINUTE;
  const isBeforeOpen = totalMinutes < openMinutes;
  const isPastCutoff = totalMinutes >= cutoffMinutes;
  const isClosed = isBeforeOpen || isPastCutoff;
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    activeDate: calendarToday,
    calendarToday,
    isPastCutoff,
    isBeforeOpen,
    isClosed,
    closedDate: isPastCutoff ? calendarToday : null,
    timeText: `${hh}:${mm}`,
  };
}

export function formatSubmittedAt(ts: unknown): string | null {
  if (!ts) return null;
  let dt: Date | null = null;
  if (ts instanceof Date) {
    dt = ts;
  } else if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      dt = maybe.toDate();
    } else if (typeof maybe.seconds === 'number') {
      dt = new Date(maybe.seconds * 1000);
    }
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) dt = parsed;
  }
  if (!dt || Number.isNaN(dt.getTime())) return null;
  const d = dt.getDate();
  const bulan = BULAN_SHORT[dt.getMonth()];
  const y = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${d} ${bulan} ${y}, ${hh}:${mm}`;
}

export function getPrayerPercent(status: PrayerStatus): number {
  if (status === 'berjamaah') return 100;
  if (status === 'sendiri') return 50;
  if (status === 'uzur') return 25;
  return 0;
}

export function calcSholatPercent(sholat: SholatMap): number {
  const total = PRAYER_ITEMS.reduce(
    (acc, item) => acc + getPrayerPercent(sholat[item.key]),
    0
  );
  return Math.round(total / PRAYER_ITEMS.length);
}

export function getResolvedMurajaahStatus(
  log?: Pick<MutabaahLog, 'murajaahDone' | 'murajaahStatus'> | null
): MurajaahStatus {
  if (!log) return 'belum';
  if (log.murajaahStatus === 'selesai' || log.murajaahStatus === 'sebagian' || log.murajaahStatus === 'belum') {
    return log.murajaahStatus;
  }
  return log.murajaahDone ? 'selesai' : 'belum';
}

export function calcMurajaahPercent(
  status: MurajaahStatus,
  extraMurajaah?: string[]
): number {
  const base = status === 'selesai' ? 100 : status === 'sebagian' ? 50 : 0;
  const extraCount = (extraMurajaah || []).filter((item) => item.trim().length > 0).length;
  return base + extraCount * 100;
}

export function calcKemandirianPercent(k: KemandirianMap): number {
  const doneCount = countKemandirianDone(k);
  if (doneCount === 0) return 0;
  if (doneCount === KEMANDIRIAN_ITEMS.length) return 100;
  return Number(((doneCount / KEMANDIRIAN_ITEMS.length) * 100).toFixed(1));
}

export function calcOverallPercent(
  sholatPct: number,
  murajaahPct: number,
  kemandirianPct: number
): number {
  return Math.min(100, Math.round((sholatPct + murajaahPct + kemandirianPct) / 3));
}

export function calcDailyScores(log: MutabaahLog) {
  const murajaahStatus = getResolvedMurajaahStatus(log);
  const extraList = (log.extraMurajaah || []).filter((item) => item.trim().length > 0);
  const sholatPct = calcSholatPercent(log.sholat);
  const murajaahPct = calcMurajaahPercent(murajaahStatus, extraList);
  const kemandirianPct = calcKemandirianPercent(log.kemandirian);
  const overallPct = calcOverallPercent(sholatPct, murajaahPct, kemandirianPct);
  return {
    murajaahStatus,
    extraList,
    extraCount: extraList.length,
    sholatPct,
    murajaahPct,
    kemandirianPct,
    overallPct,
  };
}

export function formatPercent(val: number): string {
  return Number.isInteger(val) ? `${val}%` : `${val.toFixed(1)}%`;
}

export function countKemandirianDone(k: KemandirianMap): number {
  return KEMANDIRIAN_ITEMS.reduce((acc, item) => acc + (k[item.key] ? 1 : 0), 0);
}

export function countSholatSummary(s: SholatMap) {
  let berjamaah = 0;
  let sendiri = 0;
  let uzur = 0;
  let belum = 0;
  for (const item of PRAYER_ITEMS) {
    const v = s[item.key];
    if (v === 'berjamaah') berjamaah++;
    else if (v === 'sendiri') sendiri++;
    else if (v === 'uzur') uzur++;
    else belum++;
  }
  return { berjamaah, sendiri, uzur, belum, filled: 5 - belum };
}
