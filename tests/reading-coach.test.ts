import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateReadingCoachState, calculateReadingQueueRunway } from '../src/lib/reading-coach';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: any[]) => mockSelect(...args),
    insert: (...args: any[]) => mockInsert(...args),
    update: (...args: any[]) => mockUpdate(...args),
  },
}));

import { POST as postLibrary } from '../src/app/api/library/route';

function createSelectChain(data: any[]) {
  const chain: any = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(data)),
    then: (onFulfilled: any, onRejected?: any) => Promise.resolve(data).then(onFulfilled, onRejected),
  };
  return chain;
}

function createInsertChain() {
  const chain: any = { lastValues: null, allValues: [] };
  chain.values = vi.fn((vals: any) => {
    chain.lastValues = vals;
    chain.allValues.push(vals);
    return Promise.resolve([vals]);
  });
  return chain;
}

function createUpdateChain() {
  const chain: any = { lastSet: null };
  chain.set = vi.fn((vals: any) => {
    chain.lastSet = vals;
    return chain;
  });
  chain.where = vi.fn(() => Promise.resolve([]));
  return chain;
}

describe('Adaptif Okuma Koçu & Üçlü Hedefler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });
  });

  it('hedefin %20 ve üzerinde okunduğunda merkez=ortalama olacak şekilde 3 öneri üretir', () => {
    const todayTr = '2026-12-01';
    const sessions = [
      { session_date: '2026-11-24', pages_read: 40, duration_minutes: 45 },
      { session_date: '2026-11-25', pages_read: 40, duration_minutes: 40 },
      { session_date: '2026-11-26', pages_read: 40, duration_minutes: 42 },
      { session_date: '2026-11-27', pages_read: 40, duration_minutes: 38 },
      { session_date: '2026-11-28', pages_read: 40, duration_minutes: 40 },
      { session_date: '2026-11-29', pages_read: 40, duration_minutes: 44 },
      { session_date: '2026-11-30', pages_read: 40, duration_minutes: 41 },
    ];

    const state = calculateReadingCoachState({
      profile: { daily_target_pages: 30, monthly_target_books: 2, yearly_target_books: 24, evaluation_window_days: 7 },
      sessions,
      books: [{ status: 'completed', finish_date: '2026-12-01' }],
      todayTr,
    });

    expect(state.status).toBe('above');
    expect(state.windowAvgPages).toBe(40);
    expect(state.deviationPercent).toBe(33);
    expect(state.suggestions).not.toBeNull();
    expect(state.suggestions!.average).toBe(40);
    expect(state.suggestions!.conservative).toBe(35);
    expect(state.suggestions!.stretch).toBe(45);
    expect(state.monthlyCompletedCount).toBe(1);
  });

  it('hedefin %20 ve altında kalındığında below uyarısı verir ve bugünün 0 olması tam gün ortalamasını bozmaz', () => {
    const todayTr = '2026-12-01';
    const onTrackSessions = [
      { session_date: '2026-11-24', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-25', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-26', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-27', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-28', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-29', pages_read: 30, duration_minutes: 30 },
      { session_date: '2026-11-30', pages_read: 30, duration_minutes: 30 },
    ];
    const onTrack = calculateReadingCoachState({
      profile: { daily_target_pages: 30, evaluation_window_days: 7 },
      sessions: onTrackSessions,
      books: [],
      todayTr,
    });
    expect(onTrack.status).toBe('on_track');
    expect(onTrack.todayPages).toBe(0);

    const lowSessions = [
      { session_date: '2026-11-24', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-25', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-26', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-27', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-28', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-29', pages_read: 15, duration_minutes: 15 },
      { session_date: '2026-11-30', pages_read: 15, duration_minutes: 15 },
    ];
    const below = calculateReadingCoachState({
      profile: { daily_target_pages: 30, evaluation_window_days: 7, coach_dismissed_until: '2026-12-05' },
      sessions: lowSessions,
      books: [],
      todayTr,
    });
    expect(below.status).toBe('below');
    expect(below.deviationPercent).toBe(-50);
    expect(below.isDismissed).toBe(true);
  });

  it('update_targets ve dismiss_coach aksiyonlarını doğrular ve kaydeder', async () => {
    mockSelect.mockReturnValue(createSelectChain([{
      id: 'urp-user-1',
      yearly_target_books: 24,
      monthly_target_books: 2,
      daily_target_pages: 30,
      evaluation_window_days: 7,
    }]));
    const updateChain = createUpdateChain();
    mockUpdate.mockReturnValue(updateChain);

    const req = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_targets',
        daily_target_pages: 40,
        monthly_target_books: 3,
        yearly_target_books: 36,
        evaluation_window_days: 14,
      }),
    });
    const res = await postLibrary(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(updateChain.lastSet.daily_target_pages).toBe(40);
    expect(updateChain.lastSet.monthly_target_books).toBe(3);
    expect(updateChain.lastSet.yearly_target_books).toBe(36);
    expect(updateChain.lastSet.evaluation_window_days).toBe(14);

    const dismissReq = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'dismiss_coach' }),
    });
    const dismissRes = await postLibrary(dismissReq);
    expect(dismissRes.status).toBe(200);
    expect(updateChain.lastSet.coach_dismissed_until).toBeTruthy();
  });

  it('hızlı sayfa güncellemesi yapıldığında readingSessions tablosuna günlük sayfa farkını kaydeder', async () => {
    mockSelect.mockReturnValue(createSelectChain([{
      id: 'book-1',
      title: 'Test Kitap',
      current_page: 50,
      total_pages: 200,
      status: 'reading',
      start_date: '2026-11-20',
      finish_date: null,
    }]));
    mockUpdate.mockReturnValue(createUpdateChain());
    const insertChain = createInsertChain();
    mockInsert.mockReturnValue(insertChain);

    const req = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ book_id: 'book-1', current_page: 85 }),
    });
    const res = await postLibrary(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(insertChain.lastValues).toBeTruthy();
    expect(insertChain.lastValues.pages_read).toBe(35);
    expect(insertChain.lastValues.duration_minutes).toBe(0);
  });

  it('calculateReadingQueueRunway saturated (>=180 gün) ve buy_window_open (<=45 gün) durumlarını doğru hesaplar', () => {
    const saturated = calculateReadingQueueRunway({
      books: [
        { status: 'reading', total_pages: 500, current_page: 100 },
        { status: 'wishlist', total_pages: 5000, current_page: 0 },
        { status: 'to_buy', total_pages: 300, current_page: 0 },
      ],
      coach: {
        todayDate: '2026-12-01',
        dailyTargetPages: 30,
        windowAvgPages: 25,
        hasEnoughData: true,
      },
    });
    expect(saturated.unreadBookCount).toBe(2);
    expect(saturated.unreadPages).toBe(5400);
    expect(saturated.toBuyCount).toBe(1);
    expect(saturated.estimatedDays).toBe(216);
    expect(saturated.status).toBe('saturated');

    const buyWindow = calculateReadingQueueRunway({
      books: [
        { status: 'wishlist', total_pages: 600, current_page: 0 },
        { status: 'to_buy', total_pages: 250, current_page: 0 },
      ],
      coach: {
        todayDate: '2026-12-01',
        dailyTargetPages: 30,
        windowAvgPages: 30,
        hasEnoughData: true,
      },
    });
    expect(buyWindow.estimatedDays).toBe(20);
    expect(buyWindow.status).toBe('buy_window_open');
  });

  it('calculateReadingQueueRunway hibrit WPM (aktif kitap hızı + genel WPM) ve günlük dakika ile süreyi doğru hesaplar', () => {
    // Kitap 1 (reading): 100 sayfa kaldı, 300 kelime/sf = 30.000 kelime.
    // Kendi seansından hızı: (20 sf * 300 kelime) / 40 dk = 150 WPM -> kalan süre = 30.000 / 150 = 200 dk
    // Kitap 2 (wishlist): 200 sayfa, 250 kelime/sf = 50.000 kelime.
    // Genel calibratedAvgWpm = 250 WPM -> kalan süre = 50.000 / 250 = 200 dk
    // Toplam kalan süre = 400 dk (~6.7 saat). Günlük ortalama = 40 dk/gün -> 10 gün.
    const runway = calculateReadingQueueRunway({
      books: [
        { id: 'book-dense', status: 'reading', total_pages: 200, current_page: 100, words_per_page: 300 },
        { id: 'book-novel', status: 'wishlist', total_pages: 200, current_page: 0, words_per_page: 250 },
      ],
      sessions: [
        { book_id: 'book-dense', session_date: '2026-12-01', pages_read: 20, duration_minutes: 40 },
      ],
      calibratedAvgWpm: 250,
      coach: {
        todayDate: '2026-12-03',
        dailyTargetPages: 30,
        windowAvgPages: 20,
        windowAvgMinutes: 40,
        hasEnoughData: true,
      },
    });

    expect(runway.calculationMode).toBe('wpm_minutes');
    expect(runway.unreadBookCount).toBe(2);
    expect(runway.unreadPages).toBe(300);
    expect(runway.unreadWords).toBe(80000);
    expect(runway.totalRemainingMinutes).toBe(400);
    expect(runway.totalRemainingHours).toBe(6.7);
    expect(runway.effectiveWpm).toBe(200); // 80.000 kelime / 400 dk = 200 WPM
    expect(runway.dailyPaceMinutes).toBe(40);
    expect(runway.estimatedDays).toBe(10);
    expect(runway.estimatedClearDate).toBe('2026-12-13');
    expect(runway.status).toBe('buy_window_open');
  });
});
