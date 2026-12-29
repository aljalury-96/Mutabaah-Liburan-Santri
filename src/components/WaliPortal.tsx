import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { signInWithGoogle, signOutUser } from '../lib/firebase';
import {
  getLocalSavedBinding,
  loadGuardianBinding,
  loadSantriLogs,
  loadSantriProfile,
  loadSantriTargets,
  lookupSantriByBirthDate,
  saveGuardianBinding,
  saveMutabaahLog,
  setLocalSavedBinding,
  subscribeSantriTargets,
} from '../lib/firestoreService';
import {
  addDaysToDateKey,
  BLUEPRINT_LIMITS,
  calcDailyScores,
  calcKemandirianPercent,
  calcMurajaahPercent,
  calcOverallPercent,
  calcSholatPercent,
  cleanTargetNotes,
  countKemandirianDone,
  countSholatSummary,
  DEFAULT_KEMANDIRIAN,
  DEFAULT_SHOLAT,
  formatBirthDate,
  formatIndonesianDate,
  formatIndonesianDayMonth,
  formatPercent,
  formatSubmittedAt,
  getActiveReportingWindow,
  getPrayerPercent,
  getResolvedMurajaahStatus,
  getShortRelativePrefix,
  isSundayDateKey,
  KEMANDIRIAN_ITEMS,
  PRAYER_ITEMS,
  PRAYER_STATUS_OPTIONS,
  sanitizeStr,
  type BirthDateIndexEntry,
  type GuardianBinding,
  type KemandirianKey,
  type KemandirianMap,
  type MurajaahStatus,
  type MurajaahTarget,
  type MutabaahLog,
  type PrayerKey,
  type PrayerStatus,
  type SantriProfile,
  type SholatMap,
} from '../types/mutabaah';

const HERO_IMAGE = '/src/assets/images/khairukum_courtyard_hero_1797523383605.jpg';
const LOGO_IMAGE = '/assets/aistudio/Logo_Khairukum_HD_3284c79f.png';

type WaliTab = 'lapor' | 'riwayat' | 'profil';

interface WaliPortalProps {
  user: User | null;
  authReady: boolean;
}

export const WaliPortal: React.FC<WaliPortalProps> = ({
  user,
  authReady,
}) => {
  const [activeTab, setActiveTab] = useState<WaliTab>('lapor');
  const [loadingBinding, setLoadingBinding] = useState(true);
  const [binding, setBinding] = useState<GuardianBinding | null>(null);
  const [isChangingChild, setIsChangingChild] = useState(false);

  // Active per-day reporting window (open 05:30 - 23:00)
  const [reportingWindow, setReportingWindow] = useState(() =>
    getActiveReportingWindow()
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      setReportingWindow((prev) => {
        const next = getActiveReportingWindow();
        if (
          prev.activeDate !== next.activeDate ||
          prev.isPastCutoff !== next.isPastCutoff ||
          prev.isBeforeOpen !== next.isBeforeOpen ||
          prev.isClosed !== next.isClosed ||
          prev.timeText !== next.timeText
        ) {
          return next;
        }
        return prev;
      });
    }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  const activeDate = reportingWindow.activeDate;
  const isReportingClosed = reportingWindow.isClosed;

  // Lookup state
  const [birthDateInput, setBirthDateInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupMatches, setLookupMatches] = useState<BirthDateIndexEntry[] | null>(
    null
  );
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [savingBinding, setSavingBinding] = useState(false);

  // Active child data
  const [santriProfile, setSantriProfile] = useState<SantriProfile | null>(null);
  const [targets, setTargets] = useState<MurajaahTarget[]>([]);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [targetsRefreshing, setTargetsRefreshing] = useState(false);
  const [showAllTargets, setShowAllTargets] = useState(false);
  const [logs, setLogs] = useState<MutabaahLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Daily form state (always bound to activeDate)
  const [sholat, setSholat] = useState<SholatMap>({ ...DEFAULT_SHOLAT });
  const [murajaahStatus, setMurajaahStatus] = useState<MurajaahStatus>('belum');
  const [murajaahNote, setMurajaahNote] = useState('');
  const [extraMurajaah, setExtraMurajaah] = useState<string[]>([]);
  const [extraInput, setExtraInput] = useState('');
  const [kemandirian, setKemandirian] = useState<KemandirianMap>({
    ...DEFAULT_KEMANDIRIAN,
  });
  const [catatanWali, setCatatanWali] = useState('');
  const [savingLog, setSavingLog] = useState(false);
  const [expandedHistoryDates, setExpandedHistoryDates] = useState<
    Record<string, boolean>
  >({});
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Image fallback state
  const [heroImgError, setHeroImgError] = useState(false);

  // Load saved child automatically whenever user signs in
  useEffect(() => {
    let active = true;
    async function initBinding() {
      if (!authReady) return;
      if (!user) {
        setBinding(null);
        setSantriProfile(null);
        setTargets([]);
        setLogs([]);
        setLoadingBinding(false);
        return;
      }

      setLoadingBinding(true);
      const cached = getLocalSavedBinding(user.uid);
      if (cached && active) {
        setBinding(cached);
      }

      try {
        const remote = await loadGuardianBinding(user.uid);
        if (!active) return;
        if (remote) {
          setBinding(remote);
          setIsChangingChild(false);
        } else {
          setBinding(null);
          setLocalSavedBinding(user.uid, null);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoadingBinding(false);
      }
    }
    initBinding();
    return () => {
      active = false;
    };
  }, [authReady, user?.uid]);

  // Load Santri Profile and Logs independently once bound (don't let one failure block targets)
  useEffect(() => {
    let active = true;
    async function loadChildData() {
      if (!user || !binding?.santriId) return;
      setDataLoading(true);
      const [profileRes, logRes] = await Promise.allSettled([
        loadSantriProfile(binding.santriId),
        loadSantriLogs(binding.santriId),
      ]);
      if (!active) return;
      if (profileRes.status === 'fulfilled') {
        setSantriProfile(profileRes.value);
      } else {
        console.error('Failed loading santri profile:', profileRes.reason);
      }
      if (logRes.status === 'fulfilled') {
        setLogs(logRes.value);
      } else {
        console.error('Failed loading mutabaah logs:', logRes.reason);
      }
      setDataLoading(false);
    }
    loadChildData();
    return () => {
      active = false;
    };
  }, [user?.uid, binding?.santriId]);

  // Real-time subscription for Ustadz muraja'ah targets
  useEffect(() => {
    if (!user || !binding?.santriId) {
      setTargets([]);
      setTargetsError(null);
      setTargetsLoading(false);
      return;
    }
    setTargetsLoading(true);
    setTargetsError(null);
    const unsubscribe = subscribeSantriTargets(
      binding.santriId,
      (list) => {
        setTargets(list);
        setTargetsError(null);
        setTargetsLoading(false);
      },
      (errMsg) => {
        setTargetsError(errMsg);
        setTargetsLoading(false);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [user?.uid, binding?.santriId]);

  async function handleRefreshTargets() {
    if (!user || !binding?.santriId) return;
    setTargetsRefreshing(true);
    setTargetsError(null);
    try {
      const list = await loadSantriTargets(binding.santriId, true);
      setTargets(list);
    } catch (err) {
      console.error('Manual target refresh failed:', err);
      const rawMsg =
        err instanceof Error
          ? err.message
          : 'Gagal memuat jadwal target muraja\'ah.';
      let friendlyMsg = rawMsg;
      try {
        const parsed = JSON.parse(rawMsg) as { error?: string };
        if (parsed?.error) friendlyMsg = parsed.error;
      } catch {
        // Keep rawMsg
      }
      setTargetsError(friendlyMsg);
    } finally {
      setTargetsRefreshing(false);
    }
  }

  const targetsByDate = useMemo(() => {
    const map = new Map<string, MurajaahTarget>();
    for (const t of targets) {
      map.set(t.date, t);
    }
    return map;
  }, [targets]);

  const logsByDate = useMemo(() => {
    const map = new Map<string, MutabaahLog>();
    for (const l of logs) {
      map.set(l.date, l);
    }
    return map;
  }, [logs]);

  const activeTarget = targetsByDate.get(activeDate);
  const tomorrowKey = addDaysToDateKey(activeDate, 1);
  const tomorrowTarget = targetsByDate.get(tomorrowKey);
  const existingLog = logsByDate.get(activeDate);
  const hasSubmittedToday = Boolean(existingLog);
  const isFormLocked = isReportingClosed || hasSubmittedToday;
  const allTargetsSorted = useMemo(() => {
    const byDate = new Map<string, MurajaahTarget>();
    for (const t of targets) {
      if (t.date) byDate.set(t.date, t);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [targets]);

  const scheduleRowsWithHolidays = useMemo(() => {
    if (allTargetsSorted.length === 0) {
      return [] as Array<{
        date: string;
        targetJuz: string;
        notes: string;
        isHoliday: boolean;
      }>;
    }

    const byDate = new Map<string, MurajaahTarget>();
    for (const t of allTargetsSorted) {
      byDate.set(t.date, t);
    }

    const rows: Array<{
      date: string;
      targetJuz: string;
      notes: string;
      isHoliday: boolean;
    }> = [];

    const firstDate = allTargetsSorted[0].date;
    const lastDate = allTargetsSorted[allTargetsSorted.length - 1].date;

    let cursor = firstDate;
    let guard = 0;
    while (cursor <= lastDate && guard < 180) {
      const target = byDate.get(cursor);
      if (target) {
        rows.push({
          date: target.date,
          targetJuz: target.targetJuz,
          notes: cleanTargetNotes(target.notes),
          isHoliday: false,
        });
      } else if (isSundayDateKey(cursor)) {
        rows.push({
          date: cursor,
          targetJuz: 'Libur',
          notes: '',
          isHoliday: true,
        });
      }
      cursor = addDaysToDateKey(cursor, 1);
      guard++;
    }

    // Append any targets outside the 180-day guard window safely
    const included = new Set(rows.map((r) => r.date));
    for (const t of allTargetsSorted) {
      if (!included.has(t.date)) {
        rows.push({
          date: t.date,
          targetJuz: t.targetJuz,
          notes: cleanTargetNotes(t.notes),
          isHoliday: false,
        });
      }
    }

    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [allTargetsSorted]);

  function resetFormToNeutral() {
    setSholat({ ...DEFAULT_SHOLAT });
    setMurajaahStatus('belum');
    setMurajaahNote('');
    setExtraMurajaah([]);
    setExtraInput('');
    setKemandirian({ ...DEFAULT_KEMANDIRIAN });
    setCatatanWali('');
  }

  // Keep Lapor form neutral when switching day or child
  useEffect(() => {
    setSaveFeedback(null);
    resetFormToNeutral();
  }, [activeDate, santriProfile?.santriId]);

  async function handleLookupBirthDate(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setLookupMatches(null);

    if (!BLUEPRINT_LIMITS.DATE_REGEX.test(birthDateInput)) {
      setLookupError('Silakan pilih tanggal lahir ananda dengan lengkap.');
      return;
    }

    setLookupLoading(true);
    try {
      let currentUser = user;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
      }
      if (!currentUser.emailVerified) {
        setLookupError('Akun Google Anda belum terverifikasi.');
        return;
      }

      const matches = await lookupSantriByBirthDate(birthDateInput);
      if (matches.length === 0) {
        setLookupError(
          `Data santri dengan tanggal lahir ${formatBirthDate(birthDateInput)} belum ditemukan di database pesantren. Pastikan tanggal lahir benar atau hubungi Ustadz pembimbing.`
        );
        return;
      }
      setLookupMatches(matches);
      setSelectedMatchId(matches[0].santriId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mencocokkan data.';
      if (message.includes('popup-closed-by-user')) {
        setLookupError('Proses masuk Google dibatalkan. Silakan coba kembali.');
      } else {
        setLookupError(message);
      }
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleConfirmAndSaveChild() {
    if (!user || !lookupMatches || !selectedMatchId) return;
    const chosen = lookupMatches.find((m) => m.santriId === selectedMatchId);
    if (!chosen) return;

    setSavingBinding(true);
    setLookupError(null);
    try {
      const saved = await saveGuardianBinding(
        user.uid,
        chosen,
        birthDateInput,
        Boolean(binding)
      );
      setBinding(saved);
      setIsChangingChild(false);
      setLookupMatches(null);
      setActiveTab('lapor');
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : 'Gagal menyimpan pilihan anak.'
      );
    } finally {
      setSavingBinding(false);
    }
  }

  function handleAddExtraMurajaah() {
    const clean = sanitizeStr(extraInput, BLUEPRINT_LIMITS.TARGET_JUZ_MAX);
    if (!clean) return;
    if (extraMurajaah.length >= BLUEPRINT_LIMITS.EXTRA_MURAJAAH_MAX) {
      setSaveFeedback({
        type: 'error',
        text: `Maksimal ${BLUEPRINT_LIMITS.EXTRA_MURAJAAH_MAX} target muraja'ah tambahan per hari.`,
      });
      return;
    }
    setExtraMurajaah((prev) => [...prev, clean]);
    setExtraInput('');
    setSaveFeedback(null);
  }

  function handleRemoveExtraMurajaah(index: number) {
    setExtraMurajaah((prev) => prev.filter((_, i) => i !== index));
    setSaveFeedback(null);
  }

  async function handleSaveMutabaah() {
    if (!user || !binding) return;

    // Enforce strict 05:30 - 23:00 reporting window before saving
    const latestWindow = getActiveReportingWindow();
    if (latestWindow.isClosed) {
      setReportingWindow(latestWindow);
      setSaveFeedback({
        type: 'error',
        text: latestWindow.isPastCutoff
          ? 'Pengiriman laporan sudah ditutup pukul 23:00. Formulir akan dibuka kembali besok pukul 05:30.'
          : 'Pengiriman laporan belum dibuka. Formulir hari ini akan dibuka kembali pukul 05:30.',
      });
      return;
    }
    if (latestWindow.activeDate !== activeDate) {
      setReportingWindow(latestWindow);
      setSaveFeedback({
        type: 'error',
        text: `Tanggal laporan telah berganti ke ${formatIndonesianDate(latestWindow.activeDate, true)}. Silakan periksa kembali sebelum menyimpan.`,
      });
      return;
    }

    if (hasSubmittedToday) {
      setSaveFeedback({
        type: 'error',
        text: 'Laporan hari ini sudah dikirim. Pengiriman hanya dapat dilakukan satu kali per hari dan tidak dapat dirapel.',
      });
      return;
    }

    const hasAnyInput =
      sholatSummary.filled > 0 ||
      murajaahStatus !== 'belum' ||
      extraMurajaah.length > 0 ||
      kemandirianDoneCount > 0 ||
      murajaahNote.trim().length > 0 ||
      catatanWali.trim().length > 0;
    if (!hasAnyInput) {
      setSaveFeedback({
        type: 'error',
        text: 'Silakan isi minimal satu kegiatan sebelum menyimpan laporan.',
      });
      return;
    }

    setSavingLog(true);
    setSaveFeedback(null);

    const targetSnapshot =
      activeTarget?.targetJuz ||
      santriProfile?.defaultTargetJuz ||
      'Target murajaah harian';

    try {
      const saved = await saveMutabaahLog({
        santriId: binding.santriId,
        date: activeDate,
        santriName: santriProfile?.name || binding.santriName,
        sholat,
        murajaahDone: murajaahStatus === 'selesai',
        murajaahStatus,
        murajaahNote,
        extraMurajaah,
        targetJuzSnapshot: targetSnapshot,
        kemandirian,
        catatanWali,
        submittedBy: user.uid,
        isUpdate: false,
      });

      setLogs((prev) => {
        const filtered = prev.filter((item) => item.date !== saved.date);
        return [saved, ...filtered].sort((a, b) => b.date.localeCompare(a.date));
      });

      resetFormToNeutral();

      setSaveFeedback({
        type: 'success',
        text: `Laporan ${formatIndonesianDate(activeDate, true)} berhasil dikirim dan tersimpan di riwayat.`,
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : '';
      if (rawMessage.toLowerCase().includes('permission')) {
        try {
          const latestLogs = await loadSantriLogs(binding.santriId);
          setLogs(latestLogs);
        } catch {
          // Ignore secondary refresh error
        }
        setSaveFeedback({
          type: 'error',
          text: 'Laporan hari ini sudah dikirim sebelumnya. Pengiriman hanya dapat dilakukan satu kali per hari.',
        });
      } else {
        setSaveFeedback({
          type: 'error',
          text: rawMessage || 'Gagal menyimpan laporan. Silakan coba kembali.',
        });
      }
    } finally {
      setSavingLog(false);
    }
  }

  function handleSholatChange(
    prayer: PrayerKey,
    status: Exclude<PrayerStatus, 'belum'>
  ) {
    setSholat((prev) => ({
      ...prev,
      [prayer]: prev[prayer] === status ? 'belum' : status,
    }));
    setSaveFeedback(null);
  }

  function handleToggleKemandirian(key: KemandirianKey) {
    setKemandirian((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
    setSaveFeedback(null);
  }

  const sholatSummary = countSholatSummary(sholat);
  const kemandirianDoneCount = countKemandirianDone(kemandirian);
  const sholatPct = calcSholatPercent(sholat);
  const murajaahPct = calcMurajaahPercent(murajaahStatus, extraMurajaah);
  const kemandirianPct = calcKemandirianPercent(kemandirian);
  const overallPct = calcOverallPercent(sholatPct, murajaahPct, kemandirianPct);

  function toggleHistoryDate(dateKey: string) {
    setExpandedHistoryDates((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar: Dedicated Wali Santri Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('lapor');
            }}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            <img
              src={LOGO_IMAGE}
              alt="Logo Pesantren Khairukum"
              className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
            />
            <span>Pesantren Khairukum</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {binding && !isChangingChild ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('lapor')}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'lapor'
                      ? 'text-emerald-700 border-b-2 border-emerald-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  Lapor
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('riwayat')}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'riwayat'
                      ? 'text-emerald-700 border-b-2 border-emerald-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  Riwayat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('profil')}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'profil'
                      ? 'text-emerald-700 border-b-2 border-emerald-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  Data Ananda
                </button>
              </>
            ) : (
              <span className="text-slate-500 whitespace-nowrap shrink-0">
                Portal Wali Santri
              </span>
            )}
          </nav>

          <span className="md:hidden text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            Wali Santri
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-24 md:pb-12">
        {!authReady || loadingBinding ? (
          <div className="grid lg:grid-cols-12 gap-8 animate-pulse">
            <div className="lg:col-span-7 h-80 bg-white border border-slate-200 rounded-2xl" />
            <div className="lg:col-span-5 h-80 bg-white border border-slate-200 rounded-2xl" />
          </div>
        ) : !user || !binding || isChangingChild ? (
          /* Onboarding / Birth Date Matching */
          <section className="grid lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
              <div className="relative h-56 sm:h-72 lg:h-80 w-full bg-emerald-950 overflow-hidden">
                {!heroImgError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Lingkungan Pesantren Khairukum Bekasi"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 flex items-center justify-center">
                    <BookOpen className="w-12 h-12 text-emerald-200/70" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white">
                  <p className="text-xs sm:text-sm font-medium text-emerald-200">
                    Pesantren Khairukum Bekasi
                  </p>
                  <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                    Mutaba'ah Liburan Santri
                  </h1>
                </div>
              </div>

              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between gap-6">
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                  Pendampingan ibadah dan kemandirian ananda selama masa liburan di
                  rumah. Cukup masukkan tanggal lahir ananda satu kali, maka
                  website akan mengingat data ananda secara otomatis pada setiap
                  kunjungan berikutnya.
                </p>

                <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">1. Shalat</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Pencatatan salat lima waktu berjamaah, sendiri, atau uzur.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">2. Target Muraja'ah</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Target harian dari Ustadz beserta catatan dan juz tambahan.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">3. Kemandirian</p>
                    <p className="mt-1 text-xs text-slate-500">
                      6 pembiasaan harian termasuk batas bermain HP maksimal 4 jam.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-medium text-emerald-700">
                    Verifikasi Wali Santri
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    {isChangingChild
                      ? 'Ganti Data Ananda'
                      : 'Masukkan Tanggal Lahir Ananda'}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Sistem akan mencocokkan tanggal lahir ananda dengan database
                    resmi santri yang dikelola oleh Ustadz.
                  </p>
                </div>

                {user ? (
                  <div className="flex items-center justify-between gap-3 py-3 px-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
                    <span className="truncate">
                      Masuk sebagai{' '}
                      <strong className="text-slate-900">{user.email}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => signOutUser()}
                      className="text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
                    >
                      Ganti Akun
                    </button>
                  </div>
                ) : (
                  <div className="py-3 px-4 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900 leading-relaxed">
                    Saat Anda menekan tombol pencocokan, Anda akan diminta masuk
                    dengan akun Google agar pilihan ananda tersimpan otomatis di
                    setiap perangkat.
                  </div>
                )}

                <form onSubmit={handleLookupBirthDate} className="space-y-4">
                  <div>
                    <label
                      htmlFor="birth-date-input"
                      className="block text-sm font-semibold text-slate-800 mb-2"
                    >
                      Tanggal Lahir Santri
                    </label>
                    <input
                      id="birth-date-input"
                      type="date"
                      value={birthDateInput}
                      onChange={(e) => {
                        setBirthDateInput(e.target.value);
                        setLookupError(null);
                        setLookupMatches(null);
                      }}
                      required
                      className="w-full min-h-[48px] px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={lookupLoading}
                    className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    {lookupLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Mencocokkan Database...</span>
                      </>
                    ) : (
                      <span>
                        {user
                          ? 'Cocokkan Tanggal Lahir'
                          : 'Masuk Google & Cocokkan Data'}
                      </span>
                    )}
                  </button>
                </form>

                {lookupError && (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 leading-relaxed">
                    {lookupError}
                  </div>
                )}

                {lookupMatches && lookupMatches.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Data Santri Ditemukan</span>
                    </div>

                    <div className="space-y-2">
                      {lookupMatches.map((entry) => {
                        const isSelected = selectedMatchId === entry.santriId;
                        return (
                          <button
                            key={entry.santriId}
                            type="button"
                            onClick={() => setSelectedMatchId(entry.santriId)}
                            className={`w-full text-left p-4 rounded-xl border transition-colors ${
                              isSelected
                                ? 'bg-emerald-50 border-emerald-600'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <p className="text-base font-bold text-slate-900">
                              {entry.name}
                            </p>
                            <p className="mt-1 text-xs text-slate-600">
                              {entry.kelas} · Lahir {formatBirthDate(birthDateInput)}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={savingBinding}
                      onClick={handleConfirmAndSaveChild}
                      className="w-full min-h-[48px] px-5 py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
                    >
                      {savingBinding
                        ? 'Menyimpan Data Ananda...'
                        : 'Simpan & Mulai Lapor Mutaba\'ah'}
                    </button>
                  </div>
                )}
              </div>

              {isChangingChild && binding && (
                <button
                  type="button"
                  onClick={() => setIsChangingChild(false)}
                  className="mt-6 w-full min-h-[44px] text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl"
                >
                  Kembali ke {binding.santriName}
                </button>
              )}
            </div>
          </section>
        ) : (
          /* Bound Wali Santri Workspace */
          <div className="space-y-6">
            {/* Active Child Summary Strip */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-700">
                  Pesantren Khairukum Bekasi · Santri Terverifikasi
                </p>
                <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
                  {santriProfile?.name || binding.santriName}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-500">
                  <span>{santriProfile?.kelas || binding.kelas}</span>
                  {santriProfile?.halaqah && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{santriProfile.halaqah}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Lahir {formatBirthDate(binding.birthDate)}</span>
                </div>
              </div>

              <div className="flex items-center gap-3 self-start sm:self-center">
                <div className="text-right hidden sm:block">
                  <p className="text-xs text-slate-500">Total Hari Tercatat</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">
                    {logs.length} hari
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsChangingChild(true);
                    setBirthDateInput('');
                    setLookupMatches(null);
                    setLookupError(null);
                  }}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Ganti Anak
                </button>
              </div>
            </section>

            {/* Tab Content: LAPOR */}
            {activeTab === 'lapor' && (
              <div className="space-y-6">
                {/* Locked Active Day Bar (23:00 Cutoff) */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-emerald-700">
                        Hari Laporan Aktif · Pengisian Per Hari
                      </p>
                      <h2 className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900">
                        {formatIndonesianDate(activeDate)}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Pengisian 1 kali per hari (05:30 – 23:00, tidak dapat
                          dirapel) · waktu perangkat: {reportingWindow.timeText}
                        </span>
                      </p>
                    </div>
                  </div>

                  {hasSubmittedToday ? (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs sm:text-sm text-emerald-900 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                        <span>
                          Laporan{' '}
                          <strong>{formatIndonesianDate(activeDate, true)}</strong>{' '}
                          sudah dikirim. Setiap hari hanya dapat mengirim laporan
                          satu kali dan tidak dapat dirapel.
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('riwayat')}
                        className="text-xs font-semibold text-emerald-800 underline whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Lihat Riwayat
                      </button>
                    </div>
                  ) : (
                    isReportingClosed && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs sm:text-sm text-amber-900 leading-relaxed flex items-start gap-2.5">
                        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          {reportingWindow.isPastCutoff ? (
                            <>
                              Pengisian laporan{' '}
                              <strong>{formatIndonesianDate(activeDate, true)}</strong>{' '}
                              telah ditutup pukul <strong>23:00</strong>. Formulir
                              tidak dapat mengirim laporan dan akan dibuka kembali
                              besok pukul <strong>05:30</strong>.
                            </>
                          ) : (
                            <>
                              Pengisian laporan belum dibuka. Formulir laporan{' '}
                              <strong>{formatIndonesianDate(activeDate, true)}</strong>{' '}
                              akan dibuka kembali pukul <strong>05:30</strong>.
                            </>
                          )}
                        </span>
                      </div>
                    )
                  )}

                  {/* Live Score Summary Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-100">
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                      <p className="text-xs text-slate-500">Shalat</p>
                      <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
                        {formatPercent(sholatPct)}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                      <p className="text-xs text-slate-500">Target Muraja'ah</p>
                      <p className="mt-0.5 text-xl font-bold text-emerald-700 tabular-nums">
                        {formatPercent(murajaahPct)}
                      </p>
                    </div>
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                      <p className="text-xs text-slate-500">Kemandirian</p>
                      <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
                        {formatPercent(kemandirianPct)}
                      </p>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
                      <p className="text-xs text-emerald-800">Rata-rata Hari Ini</p>
                      <p className="mt-0.5 text-xl font-bold text-emerald-900 tabular-nums">
                        {formatPercent(overallPct)}
                      </p>
                    </div>
                  </div>
                </div>

                {dataLoading ? (
                  <div className="grid lg:grid-cols-12 gap-6 animate-pulse">
                    <div className="lg:col-span-7 h-96 bg-white border border-slate-200 rounded-2xl" />
                    <div className="lg:col-span-5 h-96 bg-white border border-slate-200 rounded-2xl" />
                  </div>
                ) : (
                  <div className="grid lg:grid-cols-12 gap-6 items-start">
                    {/* Left Column: 1. Shalat + 2. Muraja'ah Harian */}
                    <fieldset
                      disabled={isFormLocked}
                      className={`lg:col-span-7 min-w-0 space-y-6 ${
                        isFormLocked ? 'opacity-65' : ''
                      }`}
                    >
                      {/* 1. Shalat */}
                      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
                          <div>
                            <h2 className="text-lg font-bold text-slate-900">
                              1. Shalat
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {sholatSummary.filled}/5 waktu terisi
                            </p>
                          </div>

                          <span className="text-sm font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                            {formatPercent(sholatPct)}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {PRAYER_ITEMS.map((item) => {
                            const current = sholat[item.key];
                            return (
                              <div
                                key={item.key}
                                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="flex items-baseline justify-between sm:block">
                                  <p className="text-sm sm:text-base font-semibold text-slate-900">
                                    {item.label}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    Waktu {item.timeHint}
                                  </p>
                                </div>

                                <div className="grid grid-cols-3 gap-2 sm:w-auto">
                                  {PRAYER_STATUS_OPTIONS.map((opt) => {
                                    const active = current === opt.value;
                                    let activeStyle = '';
                                    if (active && opt.value === 'berjamaah') {
                                      activeStyle =
                                        'bg-emerald-700 text-white border-emerald-700';
                                    } else if (active && opt.value === 'sendiri') {
                                      activeStyle =
                                        'bg-amber-600 text-white border-amber-600';
                                    } else if (active && opt.value === 'uzur') {
                                      activeStyle =
                                        'bg-sky-700 text-white border-sky-700';
                                    }

                                    return (
                                      <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() =>
                                          handleSholatChange(item.key, opt.value)
                                        }
                                        className={`min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${
                                          active
                                            ? activeStyle
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {/* 2. MURAJA'AH HARIAN */}
                      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="p-5 sm:p-6 flex flex-col gap-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="text-lg font-bold text-slate-900">
                                2. Target Muraja'ah dari Ustadz
                              </h2>
                              <p className="mt-1 text-sm sm:text-base font-semibold text-slate-800">
                                {activeTarget?.targetJuz ||
                                  santriProfile?.defaultTargetJuz ||
                                  'Belum ada target khusus tanggal ini'}
                              </p>
                              {cleanTargetNotes(activeTarget?.notes) ? (
                                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                                  Arahan Ustadz: {cleanTargetNotes(activeTarget?.notes)}
                                </p>
                              ) : (
                                <p className="mt-1.5 text-xs text-slate-500">
                                  {activeTarget
                                    ? `Target terjadwal untuk ${formatIndonesianDate(activeDate, true)}.`
                                    : santriProfile?.defaultTargetJuz
                                    ? 'Mengikuti target default halaqah karena jadwal harian belum diatur khusus.'
                                    : 'Silakan lakukan murajaah hafalan mandiri bersama orang tua.'}
                                </p>
                              )}
                            </div>

                            <span className="text-base font-bold text-emerald-700 tabular-nums shrink-0">
                              {formatPercent(murajaahPct)}
                            </span>
                          </div>

                          {/* Status Target Utama */}
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { value: 'belum', label: 'Belum' },
                                { value: 'sebagian', label: 'Sebagian' },
                                { value: 'selesai', label: 'Selesai' },
                              ] as const
                            ).map((opt) => {
                              const active = murajaahStatus === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setMurajaahStatus(opt.value);
                                    setSaveFeedback(null);
                                  }}
                                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center ${
                                    active
                                      ? opt.value === 'selesai'
                                        ? 'bg-emerald-700 border-emerald-700 text-white'
                                        : opt.value === 'sebagian'
                                        ? 'bg-amber-600 border-amber-600 text-white'
                                        : 'bg-slate-800 border-slate-800 text-white'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {tomorrowTarget && (
                            <p className="text-xs text-slate-500">
                              Target Besok ({formatIndonesianDate(tomorrowKey, true)}
                              ):{' '}
                              <strong className="text-slate-800">
                                {tomorrowTarget.targetJuz}
                              </strong>
                            </p>
                          )}
                        </div>

                        {/* Catatan Muraja'ah & Target Tambahan (+100% per target) */}
                        <div className="p-5 sm:p-6 border-t border-slate-100 bg-slate-50/40 space-y-5">
                          <div>
                            <label
                              htmlFor="murajaah-note"
                              className="block text-xs font-semibold text-slate-700 mb-1.5"
                            >
                              Catatan Muraja'ah (mis. hanya setengah juz atau juz lain)
                            </label>
                            <input
                              id="murajaah-note"
                              type="text"
                              maxLength={BLUEPRINT_LIMITS.MURAJAAH_NOTE_MAX}
                              value={murajaahNote}
                              onChange={(e) => {
                                setMurajaahNote(e.target.value);
                                setSaveFeedback(null);
                              }}
                              placeholder="Contoh: Hanya setengah juz (An-Naba - An-Nazi'at)"
                              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                            />
                          </div>

                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="extra-murajaah-input"
                                className="text-xs font-semibold text-slate-700"
                              >
                                Muraja'ah Tambahan (+100% setiap target tambahan)
                              </label>
                              {extraMurajaah.length > 0 && (
                                <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                                  +{extraMurajaah.length * 100}% bonus
                                </span>
                              )}
                            </div>

                            <div className="flex gap-2">
                              <input
                                id="extra-murajaah-input"
                                type="text"
                                maxLength={BLUEPRINT_LIMITS.TARGET_JUZ_MAX}
                                value={extraInput}
                                onChange={(e) => setExtraInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddExtraMurajaah();
                                  }
                                }}
                                placeholder="Contoh: Juz 1 atau Juz 2"
                                className="flex-1 min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                              <button
                                type="button"
                                onClick={handleAddExtraMurajaah}
                                className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                              >
                                <Plus className="w-4 h-4" />
                                <span>Tambah</span>
                              </button>
                            </div>

                            {extraMurajaah.length > 0 && (
                              <ul className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl px-3.5">
                                {extraMurajaah.map((item, idx) => (
                                  <li
                                    key={`${item}-${idx}`}
                                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                                  >
                                    <span className="font-medium text-slate-900">
                                      {item}
                                    </span>
                                    <div className="flex items-center gap-3 shrink-0">
                                      <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                                        +100%
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={`Hapus ${item}`}
                                        onClick={() =>
                                          handleRemoveExtraMurajaah(idx)
                                        }
                                        className="p-1 text-slate-400 hover:text-rose-600"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </section>
                    </fieldset>

                    {/* Right Column: 3. Kemandirian Santri + Simpan + Jadwal Target Mendatang */}
                    <div className="lg:col-span-5 space-y-6">
                      <fieldset
                        disabled={isFormLocked}
                        className={`min-w-0 ${isFormLocked ? 'opacity-65' : ''}`}
                      >
                      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                          <div>
                            <h2 className="text-lg font-bold text-slate-900">
                              3. Kemandirian Santri
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {kemandirianDoneCount} / 6 selesai · Semua ceklis = 100%
                            </p>
                          </div>
                          <span className="text-sm font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                            {formatPercent(kemandirianPct)}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {KEMANDIRIAN_ITEMS.map((item) => {
                            const checked = kemandirian[item.key];
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => handleToggleKemandirian(item.key)}
                                className="w-full min-h-[60px] py-3.5 text-left flex items-start gap-3.5 hover:bg-slate-50/70 transition-colors"
                              >
                                <span
                                  className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-emerald-700 border-emerald-700 text-white'
                                      : 'bg-white border-slate-300'
                                  }`}
                                >
                                  {checked && <Check className="w-4 h-4" />}
                                </span>
                                <div className="flex-1">
                                  <p
                                    className={`text-sm font-semibold ${
                                      checked ? 'text-slate-900' : 'text-slate-800'
                                    }`}
                                  >
                                    {item.label}
                                  </p>
                                  <p className="text-xs text-slate-500 mt-0.5">
                                    {item.detail}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-5 pt-5 border-t border-slate-100 space-y-4">
                          <div>
                            <label
                              htmlFor="catatan-wali"
                              className="block text-xs font-semibold text-slate-700 mb-1.5"
                            >
                              Catatan Wali Santri (Opsional)
                            </label>
                            <textarea
                              id="catatan-wali"
                              rows={2}
                              maxLength={BLUEPRINT_LIMITS.CATATAN_WALI_MAX}
                              value={catatanWali}
                              onChange={(e) => {
                                setCatatanWali(e.target.value);
                                setSaveFeedback(null);
                              }}
                              placeholder="Contoh: Alhamdulillah bangun sebelum subuh dan semangat membantu di rumah."
                              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                            />
                          </div>

                          {saveFeedback && (
                            <div
                              className={`p-3.5 rounded-xl text-xs sm:text-sm border ${
                                saveFeedback.type === 'success'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {saveFeedback.text}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={savingLog || isFormLocked || dataLoading}
                            onClick={handleSaveMutabaah}
                            className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 disabled:hover:bg-slate-400 disabled:opacity-80 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl transition-colors"
                          >
                            {hasSubmittedToday
                              ? 'Laporan Hari Ini Sudah Dikirim'
                              : isReportingClosed
                              ? 'Laporan Ditutup (Dibuka 05:30)'
                              : savingLog
                              ? 'Menyimpan Laporan...'
                              : `Simpan Laporan ${formatIndonesianDate(activeDate, true)}`}
                          </button>
                        </div>
                      </section>
                      </fieldset>

                      {/* Jadwal Target Muraja'ah Mendatang (expandable to show all holiday targets) */}
                      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="flex items-center justify-between gap-2 p-5 sm:px-6">
                          <button
                            type="button"
                            onClick={() => setShowAllTargets((prev) => !prev)}
                            aria-expanded={showAllTargets}
                            className="flex-1 min-w-0 text-left flex items-center justify-between gap-3 group"
                          >
                            <div className="min-w-0">
                              <h3 className="text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                                Jadwal Target Muraja'ah Mendatang
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {showAllTargets
                                  ? 'Menampilkan semua target selama liburan'
                                  : 'Klik untuk melihat semua target selama liburan'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-medium text-slate-500 tabular-nums">
                                {targetsLoading
                                  ? 'Memuat...'
                                  : targetsError
                                  ? 'Gagal memuat'
                                  : `${allTargetsSorted.length} jadwal`}
                              </span>
                              {showAllTargets ? (
                                <ChevronUp className="w-5 h-5 text-slate-400 group-hover:text-emerald-700 transition-colors" />
                              ) : (
                                <ChevronDown className="w-5 h-5 text-slate-400 group-hover:text-emerald-700 transition-colors" />
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={handleRefreshTargets}
                            disabled={targetsRefreshing}
                            aria-label="Muat ulang jadwal target"
                            className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50 shrink-0"
                          >
                            <RefreshCw
                              className={`w-4 h-4 ${
                                targetsRefreshing ? 'animate-spin' : ''
                              }`}
                            />
                          </button>
                        </div>

                        {showAllTargets && (
                          <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100">
                            {targetsLoading ? (
                              <p className="text-sm text-slate-500">
                                Memuat jadwal target muraja'ah dari database...
                              </p>
                            ) : targetsError ? (
                              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 space-y-2">
                                <p className="font-semibold">
                                  Jadwal target belum dapat dimuat dari database.
                                </p>
                                <p className="leading-relaxed">{targetsError}</p>
                                <button
                                  type="button"
                                  onClick={handleRefreshTargets}
                                  className="font-semibold text-rose-900 underline"
                                >
                                  Muat Ulang Jadwal
                                </button>
                              </div>
                            ) : allTargetsSorted.length === 0 ? (
                              <div className="space-y-2">
                                <p className="text-sm text-slate-500">
                                  Belum ada jadwal target muraja'ah yang tercatat
                                  untuk {santriProfile?.name || binding.santriName}.
                                </p>
                                <button
                                  type="button"
                                  onClick={handleRefreshTargets}
                                  className="text-xs font-semibold text-emerald-700 underline"
                                >
                                  Muat Ulang Jadwal
                                </button>
                              </div>
                            ) : (
                              <ul className="divide-y divide-slate-100 text-sm max-h-96 overflow-y-auto pr-1">
                                {scheduleRowsWithHolidays.map((t) => {
                                  const isTodayTarget = t.date === activeDate;
                                  const isPastTarget = t.date < activeDate;
                                  const relPrefix = getShortRelativePrefix(t.date);
                                  const formattedDate = formatIndonesianDayMonth(t.date);
                                  return (
                                    <li
                                      key={t.date}
                                      className={`py-2.5 ${
                                        isPastTarget ? 'opacity-70' : ''
                                      }`}
                                    >
                                      <p className="text-xs text-slate-500 tabular-nums">
                                        {isTodayTarget ? (
                                          <>
                                            <strong className="text-emerald-700">
                                              Target Laporan Aktif
                                            </strong>{' '}
                                            · {formattedDate}
                                          </>
                                        ) : isPastTarget ? (
                                          <>
                                            <span className="text-slate-400 font-medium">
                                              Sudah Lewat
                                            </span>{' '}
                                            · {formattedDate}
                                          </>
                                        ) : relPrefix ? (
                                          <>
                                            <span className="text-slate-600 font-medium">
                                              {relPrefix}
                                            </span>{' '}
                                            · {formattedDate}
                                          </>
                                        ) : (
                                          <span className="text-slate-600 font-medium">
                                            {formattedDate}
                                          </span>
                                        )}
                                      </p>
                                      <p
                                        className={`font-semibold mt-0.5 ${
                                          t.isHoliday
                                            ? 'text-slate-500'
                                            : isPastTarget
                                            ? 'text-slate-700'
                                            : 'text-slate-900'
                                        }`}
                                      >
                                        {t.targetJuz}
                                      </p>
                                      {t.notes && (
                                        <p className="text-xs text-slate-500 mt-0.5">
                                          {t.notes}
                                        </p>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        )}
                      </section>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab Content: RIWAYAT */}
            {activeTab === 'riwayat' && (
              <section className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Riwayat Laporan Mutaba'ah
                    </h2>
                    <p className="text-sm text-slate-600 mt-0.5">
                      Klik tanggal laporan untuk melihat rincian Shalat, muraja'ah,
                      dan kemandirian.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('lapor')}
                    className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    Buka Menu Lapor
                  </button>
                </div>

                {logs.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
                    <History className="w-8 h-8 text-slate-400 mx-auto" />
                    <h3 className="text-base font-bold text-slate-900">
                      Belum Ada Riwayat Tersimpan
                    </h3>
                    <p className="text-sm text-slate-600 max-w-md mx-auto">
                      Silakan isi menu Lapor untuk Shalat, Muraja'ah, dan Kemandirian
                      lalu tekan Simpan untuk melihat riwayat harian di sini.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {logs.map((log) => {
                      const sSum = countSholatSummary(log.sholat);
                      const scores = calcDailyScores(log);
                      const kDoneList = KEMANDIRIAN_ITEMS.filter(
                        (item) => log.kemandirian[item.key]
                      );
                      const isTodayLog = log.date === activeDate;
                      const isExpanded = Boolean(expandedHistoryDates[log.date]);
                      const submittedAtText = formatSubmittedAt(
                        log.updatedAt || log.createdAt
                      );

                      return (
                        <article
                          key={log.date}
                          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => toggleHistoryDate(log.date)}
                            aria-expanded={isExpanded}
                            className="w-full p-5 sm:px-6 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="min-w-0">
                              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                                {formatIndonesianDate(log.date)}
                              </h3>
                              {submittedAtText && (
                                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  Dilaporkan: {submittedAtText}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums">
                                {formatPercent(scores.overallPct)}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-5 h-5 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-4 border-t border-slate-100 space-y-5">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-xs text-slate-500 tabular-nums">
                                  Shalat {formatPercent(scores.sholatPct)} · Muraja'ah{' '}
                                  {formatPercent(scores.murajaahPct)} · Kemandirian{' '}
                                  {formatPercent(scores.kemandirianPct)}
                                </p>

                                <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>
                                    {isTodayLog ? 'Terkirim (1x per hari)' : 'Terkunci'}
                                  </span>
                                </span>
                              </div>

                              <div className="grid md:grid-cols-3 gap-6 text-sm">
                                {/* Shalat */}
                                <div>
                                  <p className="text-xs font-semibold text-slate-500 mb-2 tabular-nums">
                                    Shalat ({formatPercent(scores.sholatPct)})
                                  </p>
                                  <ul className="space-y-1.5 text-xs sm:text-sm">
                                    {PRAYER_ITEMS.map((p) => {
                                      const st = log.sholat[p.key];
                                      const pts = getPrayerPercent(st);
                                      const labelMap: Record<PrayerStatus, string> = {
                                        berjamaah: 'Berjamaah',
                                        sendiri: 'Sendiri',
                                        uzur: 'Uzur',
                                        belum: 'Belum diisi',
                                      };
                                      const colorMap: Record<PrayerStatus, string> = {
                                        berjamaah: 'text-emerald-700 font-semibold',
                                        sendiri: 'text-amber-700 font-semibold',
                                        uzur: 'text-sky-700 font-semibold',
                                        belum: 'text-slate-400',
                                      };
                                      return (
                                        <li
                                          key={p.key}
                                          className="flex items-center justify-between gap-2 tabular-nums"
                                        >
                                          <span className="text-slate-700">
                                            {p.label}
                                          </span>
                                          <span className={colorMap[st]}>
                                            {labelMap[st]} ({pts}%)
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                  <p className="mt-2 text-xs text-slate-500 tabular-nums">
                                    {sSum.berjamaah} berjamaah · {sSum.sendiri} sendiri ·{' '}
                                    {sSum.uzur} uzur
                                  </p>
                                </div>

                                {/* Murajaah */}
                                <div>
                                  <p className="text-xs font-semibold text-slate-500 mb-2 tabular-nums">
                                    Muraja'ah Harian (
                                    {formatPercent(scores.murajaahPct)})
                                  </p>
                                  <p className="text-sm font-semibold text-slate-900">
                                    {log.targetJuzSnapshot || '-'}
                                  </p>
                                  <p
                                    className={`mt-1.5 text-xs font-semibold ${
                                      scores.murajaahStatus === 'selesai'
                                        ? 'text-emerald-700'
                                        : scores.murajaahStatus === 'sebagian'
                                        ? 'text-amber-700'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {scores.murajaahStatus === 'selesai'
                                      ? 'Target utama selesai (100%)'
                                      : scores.murajaahStatus === 'sebagian'
                                      ? 'Dikerjakan sebagian (50%)'
                                      : 'Belum dikerjakan (0%)'}
                                  </p>

                                  {log.murajaahNote && (
                                    <p className="mt-2 text-xs text-slate-600">
                                      Catatan muraja'ah: {log.murajaahNote}
                                    </p>
                                  )}

                                  {scores.extraList.length > 0 && (
                                    <div className="mt-2.5 pt-2.5 border-t border-slate-100">
                                      <p className="text-xs font-semibold text-emerald-700 mb-1">
                                        Target Tambahan (+
                                        {scores.extraList.length * 100}%)
                                      </p>
                                      <ul className="space-y-1 text-xs text-slate-700">
                                        {scores.extraList.map((ex, i) => (
                                          <li key={`${ex}-${i}`}>
                                            {ex} (+100%)
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {log.catatanWali && (
                                    <p className="mt-3 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                      Catatan wali: {log.catatanWali}
                                    </p>
                                  )}
                                </div>

                                {/* Kemandirian */}
                                <div>
                                  <p className="text-xs font-semibold text-slate-500 mb-2 tabular-nums">
                                    Kemandirian ({kDoneList.length}/6 ·{' '}
                                    {formatPercent(scores.kemandirianPct)})
                                  </p>
                                  {kDoneList.length === 0 ? (
                                    <p className="text-xs text-slate-400">
                                      Belum ada kegiatan yang diceklis.
                                    </p>
                                  ) : (
                                    <ul className="space-y-1 text-xs text-slate-700">
                                      {kDoneList.map((item) => (
                                        <li
                                          key={item.key}
                                          className="flex items-start gap-1.5"
                                        >
                                          <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                                          <span>{item.label}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Tab Content: PROFIL */}
            {activeTab === 'profil' && (
              <section className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div>
                  <p className="text-xs font-medium text-emerald-700">
                    Identitas Santri Tersimpan
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    {santriProfile?.name || binding.santriName}
                  </h2>
                </div>

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500">Kelas</dt>
                    <dd className="font-semibold text-slate-900">
                      {santriProfile?.kelas || binding.kelas}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500">Halaqah</dt>
                    <dd className="font-semibold text-slate-900">
                      {santriProfile?.halaqah || '-'}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500">Tanggal Lahir</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {formatBirthDate(binding.birthDate)}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500">Target Liburan</dt>
                    <dd className="font-semibold text-slate-900">
                      {santriProfile?.defaultTargetJuz || '-'}
                    </dd>
                  </div>
                </dl>

                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsChangingChild(true);
                      setBirthDateInput('');
                      setLookupMatches(null);
                    }}
                    className="min-h-[44px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors"
                  >
                    Ganti / Verifikasi Anak Lain
                  </button>
                  <button
                    type="button"
                    onClick={() => signOutUser()}
                    className="min-h-[44px] px-4 py-2.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-xl transition-colors flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Keluar Akun Google</span>
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      {binding && !isChangingChild && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => setActiveTab('lapor')}
            className={`flex flex-col items-center justify-center gap-1 ${
              activeTab === 'lapor' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span className="text-[11px] font-medium">Lapor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('riwayat')}
            className={`flex flex-col items-center justify-center gap-1 ${
              activeTab === 'riwayat' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Clock className="w-5 h-5" />
            <span className="text-[11px] font-medium">Riwayat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profil')}
            className={`flex flex-col items-center justify-center gap-1 ${
              activeTab === 'profil' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span className="text-[11px] font-medium">Ananda</span>
          </button>
        </nav>
      )}

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-white py-5 px-4 sm:px-6 hidden md:block">
        <div className="max-w-6xl mx-auto flex items-center justify-between text-xs text-slate-500">
          <span>Mutaba'ah Liburan Santri · Pesantren Khairukum Bekasi</span>
          <span>Portal Wali Santri</span>
        </div>
      </footer>
    </div>
  );
};
