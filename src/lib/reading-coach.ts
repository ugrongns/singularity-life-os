import { getTodayTurkeyDate, shiftTurkeyDate } from './date-utils';

export interface ReadingCoachSessionInput {
  session_date: string;
  pages_read: number;
  duration_minutes: number;
}

export interface ReadingCoachBookInput {
  status: string;
  finish_date?: string | null;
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
