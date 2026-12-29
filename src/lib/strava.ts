import { db, initDatabase } from '@/db';
import { appSettings } from '@/db/schema';
import { inArray } from 'drizzle-orm';

export interface StravaTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  athleteId?: string;
}

/**
 * Veritabanından veya ortam değişkenlerinden Strava ayarlarını çeker.
 * Çok kullanıcılı izolasyon için userId parametresini destekler.
 */
export async function getStravaConfig(userId?: string) {
  await initDatabase();
  // Kullanıcıya özel token anahtarları (varsa öncelikli al)
  const userAccessKey = userId ? `strava_access_token_${userId}` : 'strava_access_token';
  const userRefreshKey = userId ? `strava_refresh_token_${userId}` : 'strava_refresh_token';
  const userExpiresKey = userId ? `strava_expires_at_${userId}` : 'strava_expires_at';
  const userAthleteKey = userId ? `strava_athlete_id_${userId}` : 'strava_athlete_id';

  const keysToFetch = [
    'strava_client_id',
    'strava_client_secret',
    userAccessKey,
    userRefreshKey,
    userExpiresKey,
    userAthleteKey,
  ];
  const settings = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, keysToFetch));
  const settingsMap: Record<string, string> = {};
  settings.forEach(s => {
    settingsMap[s.key] = s.value;
  });

  const clientId = settingsMap['strava_client_id'] || process.env.STRAVA_CLIENT_ID || '';
  const clientSecret = settingsMap['strava_client_secret'] || process.env.STRAVA_CLIENT_SECRET || '';

  const accessToken = userId ? (settingsMap[userAccessKey] || '') : (settingsMap['strava_access_token'] || '');
  const refreshToken = userId ? (settingsMap[userRefreshKey] || '') : (settingsMap['strava_refresh_token'] || '');
  const expiresAt = Number((userId ? settingsMap[userExpiresKey] : settingsMap['strava_expires_at']) || '0');
  const athleteId = (userId ? settingsMap[userAthleteKey] : settingsMap['strava_athlete_id']) || '';

  return {
    clientId,
    clientSecret,
    accessToken,
    refreshToken,
    expiresAt,
    athleteId,
    isConnected: !!(accessToken && refreshToken)
  };
}

/**
 * Strava Token yenileme (Refresh Token Flow)
 */
export async function getValidStravaAccessToken(userId?: string): Promise<string | null> {
  const config = await getStravaConfig(userId);
  if (!config.refreshToken || !config.clientId || !config.clientSecret) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  // Eğer token geçerliyse mevcut olanı dön
  if (config.accessToken && config.expiresAt > nowSeconds + 60) {
    return config.accessToken;
  }

  // Token süresi dolmuşsa yenile
  try {
    const res = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: config.refreshToken
      })
    });

    if (!res.ok) {
      console.error(`Strava token refresh failed with status HTTP ${res.status}`);
      return null;
    }

    const data = await res.json();
    const now = new Date().toISOString();

    const updates = [
      { key: userId ? `strava_access_token_${userId}` : 'strava_access_token', value: data.access_token },
      { key: userId ? `strava_refresh_token_${userId}` : 'strava_refresh_token', value: data.refresh_token },
      { key: userId ? `strava_expires_at_${userId}` : 'strava_expires_at', value: String(data.expires_at) }
    ];

    for (const u of updates) {
      await db.insert(appSettings).values({
        key: u.key,
        value: u.value,
        updated_at: now
      }).onConflictDoUpdate({
        target: appSettings.key,
        set: { value: u.value, updated_at: now }
      });
    }

    return data.access_token;
  } catch (err) {
    console.error('Strava refresh error:', err);
    return null;
  }
}

/**
 * Strava Aktivitesini Singularity WorkoutSessions modeline dönüştürür.
 */
export interface StravaActivityInput {
  id: string | number;
  name?: string | null;
  sport_type?: string | null;
  type?: string | null;
  moving_time?: number | null;
  elapsed_time?: number | null;
  distance?: number | null;
  average_speed?: number | null;
  max_speed?: number | null;
  start_date_local?: string | null;
  start_date?: string | null;
  calories?: number | null;
  average_heartrate?: number | null;
  max_heartrate?: number | null;
  total_elevation_gain?: number | null;
  average_cadence?: number | null;
  map?: { summary_polyline?: string | null } | null;
  description?: string | null;
  kudos_count?: number | null;
}

export function mapStravaActivityToWorkout(act: StravaActivityInput, userId?: string | null) {
  const typeMap: Record<string, string> = {
    'Run': 'running',
    'Ride': 'cycling',
    'VirtualRide': 'cycling',
    'Walk': 'walking',
    'Hike': 'walking',
    'Swim': 'swimming',
    'WeightTraining': 'strength',
    'Workout': 'hiit'
  };

  const sportType = typeMap[act.sport_type || act.type || ''] || 'other';
  const durationMinutes = Math.round((act.moving_time || act.elapsed_time || 0) / 60);
  const distanceKm = Number(((act.distance || 0) / 1000).toFixed(2));
  const avgSpeedKmh = act.average_speed ? Number((act.average_speed * 3.6).toFixed(1)) : undefined;
  const maxSpeedKmh = act.max_speed ? Number((act.max_speed * 3.6).toFixed(1)) : undefined;

  let avgPace: string | undefined = undefined;
  if (sportType === 'running' || sportType === 'walking') {
    if (act.average_speed && act.average_speed > 0) {
      const paceSec = 1000 / act.average_speed;
      const m = Math.floor(paceSec / 60);
      const s = Math.round(paceSec % 60);
      avgPace = `${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}" /km`;
    }
  } else if (sportType === 'swimming') {
    if (act.average_speed && act.average_speed > 0) {
      const pace100Sec = 100 / act.average_speed;
      const m = Math.floor(pace100Sec / 60);
      const s = Math.round(pace100Sec % 60);
      avgPace = `${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}" /100 m`;
    }
  }

  const startDate = act.start_date_local || act.start_date || new Date().toISOString();
  const dateStr = startDate.split('T')[0];
  const startTimeStr = startDate.split('T')[1]?.substring(0, 5);

  const durationSeconds = Math.round(act.moving_time || act.elapsed_time || 0);
  const hrs = Math.floor(durationSeconds / 3600);
  const mins = Math.floor((durationSeconds % 3600) / 60);
  const secs = Math.round(durationSeconds % 60);
  const formattedDuration = hrs > 0
    ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const distanceMeters = Math.round(act.distance || 0);
  const formattedDistance = (sportType === 'swimming' || distanceMeters < 1000)
    ? `${distanceMeters} m`
    : `${(distanceMeters / 1000).toFixed(2).replace('.', ',')} km`;

  const now = new Date().toISOString();

  return {
    id: userId ? `wk-strava-${userId}-${act.id}` : `wk-strava-${act.id}`,
    title: act.name || `${sportType.toUpperCase()} Antrenmanı`,
    sport_type: sportType,
    date: dateStr,
    start_time: startTimeStr,
    duration_minutes: durationMinutes,
    duration_seconds: durationSeconds,
    formatted_duration: formattedDuration,
    distance_km: distanceKm,
    distance_meters: distanceMeters,
    formatted_distance: formattedDistance,
    calories: act.calories ? Math.round(act.calories) : 0,
    avg_speed_kmh: avgSpeedKmh,
    max_speed_kmh: maxSpeedKmh,
    avg_pace: avgPace,
    avg_heart_rate: act.average_heartrate ? Math.round(act.average_heartrate) : undefined,
    max_heart_rate: act.max_heartrate ? Math.round(act.max_heartrate) : undefined,
    elevation_gain_m: act.total_elevation_gain ? Math.round(act.total_elevation_gain) : undefined,
    cadence_spm: act.average_cadence ? Math.round(act.average_cadence * (sportType === 'running' ? 2 : 1)) : undefined,
    map_polyline: act.map?.summary_polyline || undefined,
    source: 'strava',
    external_id: `strava-${act.id}`,
    notes: act.description || `Strava üzerinden senkronize edildi. (Kudos: ${act.kudos_count || 0})`,
    created_at: now,
    updated_at: now,
    user_id: userId || null
  };
}
