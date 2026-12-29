import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const {
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
  mockGetAuthUser,
  mockEmitEvent,
  mockGetValidStravaAccessToken,
  mockMapStravaActivityToWorkout,
  mockGetStravaConfig,
} = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
  mockGetAuthUser: vi.fn(),
  mockEmitEvent: vi.fn(),
  mockGetValidStravaAccessToken: vi.fn(),
  mockMapStravaActivityToWorkout: vi.fn(),
  mockGetStravaConfig: vi.fn(),
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/lib/events', () => ({
  EVENTS: {
    WORKOUT_COMPLETED: 'health:workout_completed',
    WATER_GOAL_REACHED: 'health:water_goal_reached',
    DIET_MEAL_RECORDED: 'health:meal_recorded',
  },
  eventBus: {
    emit: mockEmitEvent,
  },
}));

vi.mock('@/lib/strava', () => ({
  getValidStravaAccessToken: mockGetValidStravaAccessToken,
  mapStravaActivityToWorkout: mockMapStravaActivityToWorkout,
  getStravaConfig: mockGetStravaConfig,
}));

import { POST as postWorkouts } from '../src/app/api/health/workouts/route';
import { POST as postWorkoutOcr } from '../src/app/api/health/workouts/ocr/route';
import { POST as postStravaSync } from '../src/app/api/health/workouts/strava/sync/route';
import { GET as getWellness, POST as postWellness } from '../src/app/api/wellness/route';
import { POST as postScanScale } from '../src/app/api/wellness/scan-scale/route';
import { POST as postScanFood } from '../src/app/api/health/scan-food/route';
import { POST as postWater } from '../src/app/api/health/water/route';
import { workoutSessions, workoutExerciseLogs } from '../src/db/schema';
import { getTodayTurkeyDate, shiftTurkeyDate } from '../src/lib/date-utils';
import {
  validateBase64VisionImage,
  MAX_VISION_IMAGE_BYTES,
} from '../src/lib/image-upload-validation';
import { getFastingBiologicalPhase } from '../src/lib/module3-utils';
import { resolveAuthorizedMemberId } from '../src/lib/nutrition-memory';

function createSelectChain(data: unknown[]) {
  const obj: Record<string, unknown> = {};
  obj.from = vi.fn(() => obj);
  obj.where = vi.fn(() => obj);
  obj.orderBy = vi.fn(() => obj);
  obj.limit = vi.fn(() => Promise.resolve(data));
  obj.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
    Promise.resolve(data).then(onFulfilled, onRejected);
  return obj;
}

function createUpdateChain() {
  const obj: Record<string, unknown> = { lastSet: null };
  obj.set = vi.fn((setObj: unknown) => {
    obj.lastSet = setObj;
    return obj;
  });
  obj.where = vi.fn(() => Promise.resolve({}));
  return obj;
}

function createDeleteChain() {
  const obj: Record<string, unknown> = {};
  obj.where = vi.fn(() => Promise.resolve({}));
  return obj;
}

function createInsertChain() {
  const obj: Record<string, unknown> = { lastValues: null };
  obj.values = vi.fn((vals: unknown) => {
    obj.lastValues = vals;
    return Promise.resolve([vals]);
  });
  return obj;
}

describe('🧬 #4 Sağlık & Yaşam Merkezi — Denetim Regresyon Testleri (P0-1, P0-4, P1-2, P1-3, P1-4)', () => {
  const today = getTodayTurkeyDate();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        select: (...args: unknown[]) => mockSelect(...args),
        insert: (...args: unknown[]) => mockInsert(...args),
        update: (...args: unknown[]) => mockUpdate(...args),
        delete: (...args: unknown[]) => mockDelete(...args),
      })
    );
    mockInsert.mockReturnValue(createInsertChain());
    mockUpdate.mockReturnValue(createUpdateChain());
    mockDelete.mockReturnValue(createDeleteChain());
  });

  describe('P0-1: Kuvvet Antrenmanı FK Sırası & db.transaction Atomikliği', () => {
    it('egzersizli antrenman kaydında önce workoutSessions, sonra workoutExerciseLogs eklenmelidir', async () => {
      const insertOrder: unknown[] = [];
      mockInsert.mockImplementation((table: unknown) => {
        insertOrder.push(table);
        return createInsertChain();
      });

      const req = new Request('http://localhost/api/health/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          sport_type: 'strength',
          title: 'Üst Vücut Kuvvet',
          duration_minutes: 45,
          exercises: [
            {
              exercise_name: 'Bench Press',
              category: 'gogus',
              equipment: 'bench',
              sets: [{ set_number: 1, weight_kg: 40, reps: 10 }],
            },
          ],
        }),
      });

      const res = await postWorkouts(req);
      expect(res.status).toBe(200);
      expect(mockTransaction).toHaveBeenCalledTimes(1);
      expect(insertOrder).toEqual([workoutSessions, workoutExerciseLogs]);
    });
  });

  describe('P0-4: GET /api/wellness scaleProfile Dönüşü', () => {
    it('GET /api/wellness seçili üyenin gender, height_cm ve age_years profilini döndürmelidir', async () => {
      mockSelect
        .mockReturnValueOnce(createSelectChain([])) // rawSupplements
        .mockReturnValueOnce(createSelectChain([])) // selectedDateIntakeLogs
        .mockReturnValueOnce(createSelectChain([])) // selectedMood
        .mockReturnValueOnce(createSelectChain([])) // selectedSleep
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'hp-usr-1',
              gender: 'female',
              height_cm: 164,
              age_years: 32,
              daily_water_target_ml: 2400,
            },
          ])
        ) // findScopedHealthProfile
        .mockReturnValueOnce(createSelectChain([])) // selectedWaterList
        .mockReturnValueOnce(createSelectChain([])) // moodHistory
        .mockReturnValueOnce(createSelectChain([])) // sleepHistory
        .mockReturnValueOnce(createSelectChain([])) // waterHistory
        .mockReturnValueOnce(createSelectChain([])) // recentIntakeLogs
        .mockReturnValueOnce(createSelectChain([])) // latestBiometric
        .mockReturnValueOnce(createSelectChain([])) // scaleLogs
        .mockReturnValueOnce(createSelectChain([])) // recentWaterList
        .mockReturnValueOnce(createSelectChain([])) // recentIntakeList
        .mockReturnValueOnce(createSelectChain([])) // recentMoodList
        .mockReturnValueOnce(createSelectChain([])); // recentSleepList

      const res = await getWellness(new Request('http://localhost/api/wellness'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.scaleProfile).toEqual({
        gender: 'female',
        height_cm: 164,
        age_years: 32,
      });
    });
  });

  describe('P1-2: Çapraz Modül EventBus Senkronları', () => {
    it('POST /api/wellness log_water işlemi EVENTS.WATER_GOAL_REACHED yayınlamalıdır', async () => {
      mockSelect
        .mockReturnValueOnce(createSelectChain([])) // existing water log
        .mockReturnValueOnce(createSelectChain([{ id: 'hp-usr-1', daily_water_target_ml: 2500 }])); // profile

      const req = new Request('http://localhost/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'log_water', amount_ml: 2500, date: today }),
      });

      const res = await postWellness(req);
      expect(res.status).toBe(200);
      expect(mockEmitEvent).toHaveBeenCalledWith(
        'health:water_goal_reached',
        expect.objectContaining({ userId: 'usr-1', date: today, amountMl: 2500 })
      );
    });

    it('POST /api/health/workouts/strava/sync yeni aktiviteler için EVENTS.WORKOUT_COMPLETED yayınlamalıdır', async () => {
      mockGetValidStravaAccessToken.mockResolvedValue('strava-token');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: 101, name: 'Sabah Koşusu', start_date_local: `${today}T07:30:00Z` },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      mockSelect.mockReturnValueOnce(createSelectChain([])); // existingWorkouts
      mockMapStravaActivityToWorkout.mockReturnValue({
        id: 'wk-strava-usr-1-101',
        title: 'Sabah Koşusu',
        date: today,
        external_id: 'strava-101',
        user_id: 'usr-1',
      });

      const res = await postStravaSync(new Request('http://localhost/api/health/workouts/strava/sync', { method: 'POST' }));
      fetchSpy.mockRestore();

      expect(res.status).toBe(200);
      expect(mockEmitEvent).toHaveBeenCalledWith(
        'health:workout_completed',
        expect.objectContaining({ userId: 'usr-1', date: today, source: 'strava' })
      );
    });
  });

  describe('P1-3: AI Vision Görsel Yükleme Boyut, Adet & MIME Kalkanı', () => {
    it('workouts/ocr 4 adetten fazla dosya ve zararlı .exe uzantısını 400 ile reddetmelidir', async () => {
      const formTooMany = new FormData();
      for (let i = 0; i < 5; i++) {
        formTooMany.append('files', new File(['abc'], `s${i}.jpg`, { type: 'image/jpeg' }));
      }
      const resTooMany = await postWorkoutOcr(
        new Request('http://localhost/api/health/workouts/ocr', { method: 'POST', body: formTooMany })
      );
      expect(resTooMany.status).toBe(400);

      const formExe = new FormData();
      formExe.append('files', new File(['MZ'], 'payload.exe', { type: 'image/jpeg' }));
      const resExe = await postWorkoutOcr(
        new Request('http://localhost/api/health/workouts/ocr', { method: 'POST', body: formExe })
      );
      expect(resExe.status).toBe(400);
    });

    it('scan-scale ve scan-food SVG/HTML MIME tipini 400 ve >10MB görseli 413 ile reddetmelidir', async () => {
      const svgRes = await postScanScale(
        new Request('http://localhost/api/wellness/scan-scale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_base64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }),
        })
      );
      expect(svgRes.status).toBe(400);

      const oversizedBase64 = 'A'.repeat(Math.ceil(((MAX_VISION_IMAGE_BYTES + 1024) * 4) / 3));
      const bigRes = await postScanFood(
        new Request('http://localhost/api/health/scan-food', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'plate', base64: oversizedBase64, mimeType: 'image/jpeg' }),
        })
      );
      expect(bigRes.status).toBe(413);

      const heicCheck = validateBase64VisionImage('data:image/heic;base64,SGVsbG8=');
      expect(heicCheck.valid).toBe(true);
      if (heicCheck.valid) {
        expect(heicCheck.mimeType).toBe('image/heic');
        expect(heicCheck.cleanBase64).toBe('SGVsbG8=');
      }
    });
  });

  describe('P1-4: Takviye Transaction & Periyodik (interval) Seri Hesabı', () => {
    it('3 günde bir alınan interval takviyede 3 gün sonraki alımda seri 1 yerine artarak devam etmelidir', async () => {
      const threeDaysAgo = shiftTurkeyDate(today, -3);
      const updateChain = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateChain);

      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'supp-d3',
              name: 'D3 Damla',
              dose: '10 damla',
              timing: 'morning',
              frequency_type: 'interval',
              interval_days: 3,
              streak_days: 4,
              remaining_pills: 20,
              last_taken_date: threeDaysAgo,
              member_id: null,
            },
          ])
        ) // supplement lookup
        .mockReturnValueOnce(createSelectChain([])); // existingLogs check inside tx

      const req = new Request('http://localhost/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'take_supplement', id: 'supp-d3', date: today }),
      });

      const res = await postWellness(req);
      expect(res.status).toBe(200);
      expect(mockTransaction).toHaveBeenCalledTimes(1);
      expect((updateChain.lastSet as Record<string, unknown>)?.streak_days).toBe(5);
      expect((updateChain.lastSet as Record<string, unknown>)?.remaining_pills).toBe(19);
    });
  });

  describe('P0-2, P1-6, P2-1, P2-2, P2-3: UI/Performans & Otofaji Eşiği Regresyonları', () => {
    it('P2-3: getFastingBiologicalPhase 16. saatte temel otofajiyi, 18. saatte ileri otofajiyi göstermelidir', () => {
      expect(getFastingBiologicalPhase(16).currentPhase).toContain('16 Saat');
      expect(getFastingBiologicalPhase(16).currentPhase).toContain('Otofaji');
      expect(getFastingBiologicalPhase(18).currentPhase).toContain('18 Saat');
      expect(getFastingBiologicalPhase(18).currentPhase).toContain('İleri Otofaji');
    });

    it('P0-2 & P2-1: UnifiedHealthHubClient update_water yerine log_water kullanmalı ve modalları dynamic yüklemelidir', () => {
      const hubSrc = fs.readFileSync(path.resolve('src/components/health/UnifiedHealthHubClient.tsx'), 'utf-8');
      expect(hubSrc).not.toContain("action: 'update_water'");
      expect(hubSrc).toContain("action: 'log_water'");
      expect(hubSrc).toContain("import dynamic from 'next/dynamic'");
      expect(hubSrc).toContain("dynamic(() => import('@/components/modals/PlateScanModal')");
      expect(hubSrc).toContain("dynamic(() => import('@/components/modals/BarcodeScanModal')");
      expect(hubSrc).toContain("dynamic(() => import('@/components/modals/DietPlanModal')");
    });

    it('P1-6: strava.ts inArray kullanmalı; HomeWorkoutTrackerCard hata/Tekrar Dene içermeli; WellnessCard & FoodQualityScoreCard çifte yenileme yapmamalıdır', () => {
      const stravaSrc = fs.readFileSync(path.resolve('src/lib/strava.ts'), 'utf-8');
      expect(stravaSrc).toContain('inArray(appSettings.key');

      const workoutCardSrc = fs.readFileSync(path.resolve('src/components/health/HomeWorkoutTrackerCard.tsx'), 'utf-8');
      expect(workoutCardSrc).toContain('fetchError');
      expect(workoutCardSrc).toContain('Tekrar Dene');

      const wellnessCardSrc = fs.readFileSync(path.resolve('src/components/health/WellnessCard.tsx'), 'utf-8');
      expect(wellnessCardSrc).not.toMatch(/window\.dispatchEvent\(new CustomEvent\('singularity-refresh'\)\);\s*\n\s*if \(onRefresh\)/);

      const foodCardSrc = fs.readFileSync(path.resolve('src/components/health/FoodQualityScoreCard.tsx'), 'utf-8');
      expect(foodCardSrc).not.toMatch(/if \(onRefresh\) onRefresh\(\);\s*\n\s*if \(typeof window !== 'undefined'\)/);
    });

    it('P2-2: 5 sağlık modalında bloklayıcı alert() çağrısı kalmamalıdır', () => {
      const modalFiles = [
        'src/components/modals/BarcodeScanModal.tsx',
        'src/components/modals/SmartScaleScanModal.tsx',
        'src/components/modals/AddMealModal.tsx',
        'src/components/modals/AddSupplementModal.tsx',
        'src/components/modals/DietPlanModal.tsx',
      ];
      for (const rel of modalFiles) {
        const src = fs.readFileSync(path.resolve(rel), 'utf-8');
        expect(src, `${rel} içinde alert() bulundu`).not.toMatch(/\balert\s*\(/);
      }
    });
  });

  describe('P0-3: Paketli Gıda Barkod AI Onay Kalkanı & URL Güvenliği', () => {
    it('geçersiz/enjeksiyon karakterli barkodları 400 ile reddetmelidir', async () => {
      const badRes = await postScanFood(
        new Request('http://localhost/api/health/scan-food', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'packaged_barcode', barcode_text: '../../etc/passwd' }),
        })
      );
      expect(badRes.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('packaged_barcode taraması DB ye onaysız yazmamalı, yalnızca save_packaged_scan onayında yazmalıdır', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
      const scanRes = await postScanFood(
        new Request('http://localhost/api/health/scan-food', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'packaged_barcode', barcode_text: '8690000111222' }),
        })
      );
      fetchSpy.mockRestore();

      const scanJson = await scanRes.json();
      expect(scanRes.status).toBe(200);
      expect(scanJson.draft).toBe(true);
      expect(scanJson.not_found).toBe(true);
      expect(mockInsert).not.toHaveBeenCalled();

      const saveRes = await postScanFood(
        new Request('http://localhost/api/health/scan-food', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_packaged_scan',
            product_name: 'Doğal Yulaf Ezmesi',
            barcode: '8690000111222',
            health_score: 92,
            risk_level: 'clean',
            decision: 'consumed',
          }),
        })
      );
      expect(saveRes.status).toBe(200);
      expect(mockInsert).toHaveBeenCalledTimes(1);
    });
  });

  describe('P1-1: Çoklu Aile Üyesi (member_id) Kapsam İzolasyonu', () => {
    it('resolveAuthorizedMemberId boş member_id durumunda başka aile üyesine (eş/çocuk) fallback yapmamalıdır', async () => {
      mockSelect.mockReturnValueOnce(createSelectChain([])); // kullanıcının kendi family_members satırı yok
      const resolved = await resolveAuthorizedMemberId('usr-1', 'fam-1', null);
      expect(resolved).toEqual({ memberId: null, authorized: true, isPrimarySelf: true });
      expect(mockSelect).toHaveBeenCalledTimes(1);
    });

    it('ikincil aile üyesi için su ve antrenman kaydı hesap sahibinin kişisel alışkanlık olaylarını tetiklememelidir', async () => {
      // 1. İkincil üye için su ekleme
      mockSelect
        .mockReturnValueOnce(createSelectChain([{ id: 'fm-child', user_id: null }])) // resolveOptionalHealthMemberScope -> isPrimarySelf: false
        .mockReturnValueOnce(createSelectChain([])) // findScopedHealthProfile
        .mockReturnValueOnce(createSelectChain([])); // findScopedTodayWaterLog

      const waterRes = await postWater(
        new Request('http://localhost/api/health/water', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount_ml: 500, member_id: 'fm-child' }),
        })
      );
      expect(waterRes.status).toBe(200);
      expect(mockEmitEvent).not.toHaveBeenCalled();

      // 2. İkincil üye için antrenman ekleme
      mockSelect.mockReturnValueOnce(createSelectChain([{ id: 'fm-child', user_id: null }])); // resolveOptionalHealthMemberScope -> isPrimarySelf: false
      const wkRes = await postWorkouts(
        new Request('http://localhost/api/health/workouts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create',
            member_id: 'fm-child',
            sport_type: 'running',
            title: 'Çocuk Koşusu',
            duration_minutes: 20,
          }),
        })
      );
      expect(wkRes.status).toBe(200);
      expect(mockEmitEvent).not.toHaveBeenCalled();

      // 3. events.ts water alışkanlığında || rows[0] sızıntısı olmamalıdır
      const eventsSrc = fs.readFileSync(path.resolve('src/lib/events.ts'), 'utf-8');
      expect(eventsSrc).not.toContain('rows.find((r) => !r.member_id) || rows[0]');
      expect(eventsSrc).toContain('isNull(waterIntakeLogs.member_id)');
      expect(eventsSrc).toContain('isNull(userHealthProfile.member_id)');
    });
  });
});
