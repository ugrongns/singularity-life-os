import { getTodayTurkeyDate, shiftTurkeyDate } from './date-utils';

export interface ReadingCoachSessionInput {
  book_id?: string | null;
  session_date: string;
  pages_read: number;
  duration_minutes: number;
}

export interface ReadingCoachBookInput {
  id?: string;
  status: string;
  finish_date?: string | null;
  total_pages?: number | null;
  current_page?: number | null;
  words_per_page?: number | null;
}

export interface ReadingQueueRunway {
  unreadBookCount: number;
  unreadPages: number;
  unreadWords: number;
  toBuyCount: number;
  effectiveWpm: number;
  totalRemainingMinutes: number;
  totalRemainingHours: number;
  dailyPaceMinutes: number;
  dailyPacePages: number;
  targetPacePages: number;
  daysAtActual: number;
  daysAtTarget: number;
  estimatedDays: number;
  estimatedMonths: number;
  estimatedClearDate: string;
  calculationMode: 'wpm_minutes' | 'pages_fallback';
  status: 'saturated' | 'healthy' | 'buy_window_open';
}

export interface ReadingCoachProfileInput {
  daily_target_pages?: number | null;
  monthly_target_books?: number | null;
  yearly_target_books?: number | null;
  evaluation_window_days?: number | null;
  coach_dismissed_until?: string | null;
}

export interface ReadingCoachSuggestions {
  conservative: number;
  average: number;
  stretch: number;
}

export interface ReadingCoachState {
  todayDate: string;
  dailyTargetPages: number;
  monthlyTargetBooks: number;
  yearlyTargetBooks: number;
  evaluationWindowDays: number;
  todayPages: number;
  todayMinutes: number;
  todayProgressPercent: number;
  monthlyCompletedCount: number;
  monthlyProgressPercent: number;
  yearlyCompletedCount: number;
  yearlyProgressPercent: number;
  windowAvgPages: number;
  windowAvgMinutes: number;
  deviationPercent: number;
  deltaPages: number;
  status: 'above' | 'below' | 'on_track';
  hasEnoughData: boolean;
  isDismissed: boolean;
  coachDismissedUntil: string | null;
  suggestions: ReadingCoachSuggestions | null;
}

export function calculateReadingCoachState(params: {
  profile: ReadingCoachProfileInput;
  sessions: ReadingCoachSessionInput[];
  books: ReadingCoachBookInput[];
  todayTr?: string;
}): ReadingCoachState {
  const todayTr = params.todayTr || getTodayTurkeyDate();
  const currentMonthPrefix = todayTr.slice(0, 7);
  const currentYearPrefix = todayTr.slice(0, 4);

  const dailyTargetPages = Math.max(1, Number(params.profile.daily_target_pages) || 30);
  const monthlyTargetBooks = Math.max(1, Number(params.profile.monthly_target_books) || 2);
  const yearlyTargetBooks = Math.max(1, Number(params.profile.yearly_target_books) || 24);
  const evaluationWindowDays = Math.max(3, Math.min(90, Number(params.profile.evaluation_window_days) || 7));
  const coachDismissedUntil = params.profile.coach_dismissed_until || null;

  const pagesByDate = new Map<string, number>();
  const minutesByDate = new Map<string, number>();

  for (const s of params.sessions) {
    const dateKey = String(s.session_date || '').slice(0, 10);
    if (!dateKey) continue;
    const pages = Math.max(0, Number(s.pages_read) || 0);
    const mins = Math.max(0, Number(s.duration_minutes) || 0);
    pagesByDate.set(dateKey, (pagesByDate.get(dateKey) || 0) + pages);
    minutesByDate.set(dateKey, (minutesByDate.get(dateKey) || 0) + mins);
  }

  const todayPages = pagesByDate.get(todayTr) || 0;
  const todayMinutes = Math.round(minutesByDate.get(todayTr) || 0);
  const todayProgressPercent = Math.min(100, Math.round((todayPages / dailyTargetPages) * 100));

  const completedBooks = params.books.filter((b) => b.status === 'completed');
  const monthlyCompletedCount = completedBooks.filter((b) =>
    String(b.finish_date || '').startsWith(currentMonthPrefix)
  ).length;
  const yearlyCompletedCount = completedBooks.filter((b) =>
    String(b.finish_date || '').startsWith(currentYearPrefix)
  ).length;

  const monthlyProgressPercent = Math.min(100, Math.round((monthlyCompletedCount / monthlyTargetBooks) * 100));
  const yearlyProgressPercent = Math.min(100, Math.round((yearlyCompletedCount / yearlyTargetBooks) * 100));

  // "Bugün henüz bitmedi" kuralı: tamamlanmış son N tam günü baz al;
  // bugün hedef şimdiden aşıldıysa bugünü de ortalamaya pozitif dahil et.
  const windowDates: string[] = [];
  for (let i = evaluationWindowDays; i >= 1; i--) {
    windowDates.push(shiftTurkeyDate(todayTr, -i));
  }
  if (todayPages > dailyTargetPages) {
    windowDates.push(todayTr);
  }

  let totalWindowPages = 0;
  let totalWindowMinutes = 0;
  for (const d of windowDates) {
    totalWindowPages += pagesByDate.get(d) || 0;
    totalWindowMinutes += minutesByDate.get(d) || 0;
  }

  const windowAvgPages = Math.round((totalWindowPages / windowDates.length) * 10) / 10;
  const windowAvgMinutes = Math.round((totalWindowMinutes / windowDates.length) * 10) / 10;
  const deltaPages = Math.round((windowAvgPages - dailyTargetPages) * 10) / 10;
  const deviationPercent = Math.round(((windowAvgPages - dailyTargetPages) / dailyTargetPages) * 100);

  // Kullanıcının hiç okuma geçmişi yoksa ilk günden negatif uyarı üretme
  const hasAnySession = params.sessions.length > 0;
  let status: 'above' | 'below' | 'on_track' = 'on_track';
  if (hasAnySession) {
    if (deviationPercent >= 20) status = 'above';
    else if (deviationPercent <= -20) status = 'below';
  }

  let suggestions: ReadingCoachSuggestions | null = null;
  if (status === 'above') {
    const center = Math.max(dailyTargetPages + 1, Math.round(windowAvgPages));
    const conservative = Math.max(
      dailyTargetPages + 1,
      Math.min(center - 1, Math.round((dailyTargetPages + center) / 2))
    );
    const stretch = Math.max(center + 2, Math.round(center * 1.12));
    suggestions = {
      conservative: conservative === center ? Math.max(dailyTargetPages + 1, center - 1) : conservative,
      average: center,
      stretch
    };
  }

  const isDismissed = Boolean(coachDismissedUntil && coachDismissedUntil >= todayTr);

  return {
    todayDate: todayTr,
    dailyTargetPages,
    monthlyTargetBooks,
    yearlyTargetBooks,
    evaluationWindowDays,
    todayPages,
    todayMinutes,
    todayProgressPercent,
    monthlyCompletedCount,
    monthlyProgressPercent,
    yearlyCompletedCount,
    yearlyProgressPercent,
    windowAvgPages,
    windowAvgMinutes,
    deviationPercent,
    deltaPages,
    status,
    hasEnoughData: hasAnySession,
    isDismissed,
    coachDismissedUntil,
    suggestions
  };
}

export function calculateReadingQueueRunway(params: {
  books: ReadingCoachBookInput[];
  coach: Pick<ReadingCoachState, 'todayDate' | 'dailyTargetPages' | 'windowAvgPages' | 'hasEnoughData'> & {
    windowAvgMinutes?: number;
  };
  sessions?: ReadingCoachSessionInput[];
  calibratedAvgWpm?: number | null;
}): ReadingQueueRunway {
  const { books, coach, sessions = [] } = params;

  const baseWpm = Math.max(50, Math.round(Number(params.calibratedAvgWpm) || 220));

  // Hibrit WPM (3-A): Kendi süreli seansları olan aktif kitaplar için kitap-bazlı WPM hesapla
  const bookSessionTotals = new Map<string, { pages: number; minutes: number }>();
  for (const s of sessions) {
    if (!s.book_id) continue;
    const pages = Math.max(0, Number(s.pages_read) || 0);
    const minutes = Math.max(0, Number(s.duration_minutes) || 0);
    if (pages <= 0 || minutes <= 0) continue;
    const prev = bookSessionTotals.get(s.book_id) || { pages: 0, minutes: 0 };
    bookSessionTotals.set(s.book_id, {
      pages: prev.pages + pages,
      minutes: prev.minutes + minutes
    });
  }

  let unreadBookCount = 0;
  let unreadPages = 0;
  let unreadWords = 0;
  let totalRemainingMinutesRaw = 0;
  let toBuyCount = 0;

  for (const b of books) {
    const wpp = Number(b.words_per_page) > 0 ? Number(b.words_per_page) : 250;
    if (b.status === 'reading') {
      unreadBookCount++;
      const total = Number(b.total_pages) > 0 ? Number(b.total_pages) : 200;
      const curr = Math.max(0, Number(b.current_page) || 0);
      const remPages = Math.max(0, total - curr);
      const remWords = remPages * wpp;

      const stats = b.id ? bookSessionTotals.get(b.id) : undefined;
      const bookWpm = stats && stats.minutes > 0 && stats.pages > 0
        ? Math.max(50, Math.round((stats.pages * wpp) / stats.minutes))
        : baseWpm;

      unreadPages += remPages;
      unreadWords += remWords;
      totalRemainingMinutesRaw += remWords / bookWpm;
    } else if (b.status === 'wishlist') {
      unreadBookCount++;
      const remPages = Number(b.total_pages) > 0 ? Number(b.total_pages) : 200;
      const remWords = remPages * wpp;
      unreadPages += remPages;
      unreadWords += remWords;
      totalRemainingMinutesRaw += remWords / baseWpm;
    } else if (b.status === 'to_buy') {
      toBuyCount++;
    }
  }

  const totalRemainingMinutes = Math.round(totalRemainingMinutesRaw);
  const totalRemainingHours = Math.round((totalRemainingMinutesRaw / 60) * 10) / 10;
  const effectiveWpm = totalRemainingMinutesRaw > 0
    ? Math.max(50, Math.round(unreadWords / totalRemainingMinutesRaw))
    : baseWpm;

  const targetPacePages = Math.max(1, coach.dailyTargetPages);
  const dailyPacePages = coach.hasEnoughData && coach.windowAvgPages > 0
    ? Math.max(1, Math.round(coach.windowAvgPages * 10) / 10)
    : targetPacePages;

  const windowAvgMinutes = Number(coach.windowAvgMinutes) || 0;
  const targetDailyMinutes = Math.max(1, (targetPacePages * 250) / baseWpm);
  const hasDurationPace = coach.hasEnoughData && windowAvgMinutes > 0;

  let calculationMode: 'wpm_minutes' | 'pages_fallback';
  let dailyPaceMinutes: number;
  let daysAtActual: number;
  let daysAtTarget: number;

  if (hasDurationPace) {
    // 1-A + 2-B: Koç penceresindeki gerçekleşen ortalama dakika üzerinden WPM tabanlı süre hesabı
    calculationMode = 'wpm_minutes';
    dailyPaceMinutes = Math.max(1, Math.round(windowAvgMinutes * 10) / 10);
    daysAtActual = unreadPages > 0 ? Math.ceil(totalRemainingMinutesRaw / dailyPaceMinutes) : 0;
    daysAtTarget = unreadPages > 0 ? Math.ceil(totalRemainingMinutesRaw / targetDailyMinutes) : 0;
  } else {
    // Süresiz seans / ilk kullanım durumunda sayfa temposu yedek hesabı
    calculationMode = 'pages_fallback';
    dailyPaceMinutes = Math.max(1, Math.round(((dailyPacePages * 250) / baseWpm) * 10) / 10);
    daysAtActual = unreadPages > 0 ? Math.ceil(unreadPages / dailyPacePages) : 0;
    daysAtTarget = unreadPages > 0 ? Math.ceil(unreadPages / targetPacePages) : 0;
  }

  const estimatedDays = daysAtActual;
  const estimatedMonths = Math.round((estimatedDays / 30) * 10) / 10;
  const estimatedClearDate = shiftTurkeyDate(coach.todayDate, estimatedDays);

  let status: 'saturated' | 'healthy' | 'buy_window_open' = 'healthy';
  if (estimatedDays >= 180) {
    status = 'saturated';
  } else if (estimatedDays <= 45) {
    status = 'buy_window_open';
  }

  return {
    unreadBookCount,
    unreadPages,
    unreadWords,
    toBuyCount,
    effectiveWpm,
    totalRemainingMinutes,
    totalRemainingHours,
    dailyPaceMinutes,
    dailyPacePages,
    targetPacePages,
    daysAtActual,
    daysAtTarget,
    estimatedDays,
    estimatedMonths,
    estimatedClearDate,
    calculationMode,
    status
  };
}
