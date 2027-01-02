import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

let databaseUrl = process.env.DATABASE_URL || '';

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is not set. Please add it to your Vercel project settings.');
}

// Supabase Direct IPv6 host -> IPv4 Pooler Host rewrite (prevents DNS ENOENT / connection timeouts on Vercel serverless)
if (databaseUrl.includes('db.xehnmpsaitliyekoahpl.supabase.co')) {
  databaseUrl = databaseUrl
    .replace('db.xehnmpsaitliyekoahpl.supabase.co:5432', 'aws-0-eu-central-1.pooler.supabase.com:6543')
    .replace('postgresql://postgres:', 'postgresql://postgres.xehnmpsaitliyekoahpl:');
}

const pgClient = postgres(databaseUrl, {
  ssl: 'require',
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false
});
export const db = drizzle(pgClient, { schema });
export const client = pgClient;

let _initPromise: Promise<void> | null = null;

/** DB tablolarını oluşturur. Üretimde cold-start bloklamasını önlemek için varsayılan olarak atlanır (RUN_DB_INIT=true ile açılabilir). */
export function initDatabase(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && process.env.RUN_DB_INIT !== 'true') {
    return Promise.resolve();
  }
  if (!_initPromise) {
    _initPromise = _runInit();
  }
  return _initPromise;
}

async function _runInit(): Promise<void> {
  try {
    const createTablesSQL = `
      CREATE TABLE IF NOT EXISTS families (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_by_user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS family_members (
        id TEXT PRIMARY KEY,
        family_id TEXT,
        user_id TEXT,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'admin',
        relationship_type TEXT DEFAULT 'member',
        avatar TEXT DEFAULT '👤',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client'
      );

      CREATE TABLE IF NOT EXISTS family_invites (
        id TEXT PRIMARY KEY,
        family_id TEXT,
        invite_code TEXT NOT NULL UNIQUE,
        created_by_user_id TEXT NOT NULL,
        family_role TEXT NOT NULL DEFAULT 'member',
        relationship_type TEXT DEFAULT 'spouse',
        target_name TEXT,
        expires_at TEXT NOT NULL,
        is_used INTEGER NOT NULL DEFAULT 0,
        used_by_user_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wallets_accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        balance DOUBLE PRECISION NOT NULL DEFAULT 0,
        credit_limit DOUBLE PRECISION DEFAULT 0,
        cutoff_day INTEGER,
        due_day INTEGER,
        loan_original_amount DOUBLE PRECISION DEFAULT 0,
        loan_total_repayment DOUBLE PRECISION DEFAULT 0,
        monthly_installment_amount DOUBLE PRECISION DEFAULT 0,
        total_installments INTEGER DEFAULT 1,
        first_installment_date TEXT,
        deposited_account_id TEXT,
        currency TEXT NOT NULL DEFAULT 'TRY',
        color TEXT DEFAULT '#111827',
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client',
        maturity_date TEXT,
        interest_rate DOUBLE PRECISION,
        interest_type TEXT,
        interest_rate_contractual DOUBLE PRECISION DEFAULT 4.25,
        interest_rate_late DOUBLE PRECISION DEFAULT 4.55,
        min_payment_percent DOUBLE PRECISION DEFAULT 20,
        overdraft_limit DOUBLE PRECISION DEFAULT 0,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS personal_debts_receivables (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        person_name TEXT NOT NULL,
        description TEXT,
        index_type TEXT NOT NULL DEFAULT 'TRY',
        index_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        interest_rate DOUBLE PRECISION DEFAULT 0,
        interest_period TEXT DEFAULT 'yearly',
        due_date TEXT,
        connected_wallet_id TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        paid_amount DOUBLE PRECISION DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        monthly_budget_limit DOUBLE PRECISION DEFAULT 0,
        group_50_30_20 TEXT DEFAULT 'needs',
        icon TEXT DEFAULT '🏷️',
        color TEXT DEFAULT '#10B981',
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client'
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        wallet_id TEXT NOT NULL REFERENCES wallets_accounts(id),
        category_id TEXT REFERENCES categories(id),
        member_id TEXT REFERENCES family_members(id),
        merchant TEXT DEFAULT 'Diğer',
        amount DOUBLE PRECISION NOT NULL,
        currency TEXT NOT NULL DEFAULT 'TRY',
        transaction_date TEXT NOT NULL,
        notes TEXT,
        is_installment INTEGER NOT NULL DEFAULT 0,
        installment_number INTEGER DEFAULT 1,
        total_installments INTEGER DEFAULT 1,
        parent_transaction_id TEXT,
        receipt_image_url TEXT,
        is_verified INTEGER NOT NULL DEFAULT 1,
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client',
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS sinking_funds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_amount DOUBLE PRECISION NOT NULL,
        current_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        target_date TEXT,
        icon TEXT DEFAULT '🎯',
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client'
      );

      CREATE TABLE IF NOT EXISTS sync_queue (
        id TEXT PRIMARY KEY,
        table_name TEXT NOT NULL,
        record_id TEXT NOT NULL,
        action TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        plate TEXT NOT NULL,
        make TEXT NOT NULL,
        model TEXT NOT NULL,
        year INTEGER NOT NULL,
        current_km DOUBLE PRECISION NOT NULL DEFAULT 0,
        fuel_type TEXT NOT NULL DEFAULT 'Benzin',
        color TEXT DEFAULT '#3B82F6',
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client',
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS vehicle_maintenance_records (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
        type TEXT NOT NULL DEFAULT 'periyodik_bakim',
        km_at_service DOUBLE PRECISION NOT NULL,
        service_date TEXT NOT NULL,
        next_service_km DOUBLE PRECISION,
        next_service_date TEXT,
        description TEXT NOT NULL,
        cost DOUBLE PRECISION NOT NULL DEFAULT 0,
        service_provider TEXT DEFAULT 'Özel Servis',
        receipt_image_url TEXT,
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client'
      );

      CREATE TABLE IF NOT EXISTS vehicle_fuel_logs (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
        km DOUBLE PRECISION NOT NULL,
        fuel_station TEXT NOT NULL DEFAULT '',
        liters DOUBLE PRECISION NOT NULL,
        price_per_liter DOUBLE PRECISION NOT NULL,
        total_amount DOUBLE PRECISION NOT NULL,
        fuel_date TEXT NOT NULL,
        is_full_tank INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client'
      );

      CREATE TABLE IF NOT EXISTS vehicle_legal_reminders (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
        type TEXT NOT NULL,
        due_date TEXT NOT NULL,
        policy_no TEXT,
        cost_estimate DOUBLE PRECISION DEFAULT 0,
        is_completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS home_maintenance_records (
        id TEXT PRIMARY KEY,
        item_type TEXT NOT NULL,
        title TEXT NOT NULL,
        last_serviced_date TEXT NOT NULL,
        next_due_date TEXT NOT NULL,
        interval_months INTEGER NOT NULL DEFAULT 6,
        cost_estimate DOUBLE PRECISION DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ok',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS home_appliances (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        brand TEXT,
        model TEXT,
        purchase_date TEXT,
        warranty_months INTEGER DEFAULT 24,
        warranty_expiry_date TEXT,
        service_phone TEXT,
        receipt_url TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS books (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        translator TEXT,
        publisher TEXT,
        total_pages INTEGER NOT NULL DEFAULT 0,
        current_page INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'reading',
        format TEXT NOT NULL DEFAULT 'physical',
        shelf_location TEXT DEFAULT '',
        words_per_page INTEGER DEFAULT 250,
        is_lent_out INTEGER NOT NULL DEFAULT 0,
        lent_to_name TEXT,
        lent_date TEXT,
        cover_url TEXT,
        isbn TEXT,
        summary TEXT,
        rating INTEGER DEFAULT 5,
        category TEXT DEFAULT 'Kişisel Gelişim',
        language TEXT DEFAULT 'Türkçe',
        start_date TEXT,
        finish_date TEXT,
        purchased_date TEXT,
        purchased_from TEXT,
        purchase_price DOUBLE PRECISION,
        notes TEXT,
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client',
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS reading_sessions (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id),
        start_page INTEGER NOT NULL,
        end_page INTEGER NOT NULL,
        pages_read INTEGER NOT NULL,
        duration_minutes DOUBLE PRECISION NOT NULL,
        session_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS book_quotes (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id),
        page_number INTEGER,
        quote_text TEXT NOT NULL,
        reflection_note TEXT,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS user_reading_profile (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        yearly_target_books INTEGER NOT NULL DEFAULT 24,
        calibrated_avg_wpm DOUBLE PRECISION NOT NULL DEFAULT 220,
        avg_seconds_per_page DOUBLE PRECISION NOT NULL DEFAULT 84,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS nutrition_meals (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        name TEXT NOT NULL,
        meal_type TEXT NOT NULL DEFAULT 'lunch',
        calories DOUBLE PRECISION NOT NULL DEFAULT 0,
        protein_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        carbs_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        fat_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        portion_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1.0,
        image_url TEXT,
        date TEXT NOT NULL,
        is_verified INTEGER NOT NULL DEFAULT 1,
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'synced',
        device_id TEXT DEFAULT 'web-client',
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS nutrition_meal_items (
        id TEXT PRIMARY KEY,
        meal_id TEXT NOT NULL REFERENCES nutrition_meals(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        grams DOUBLE PRECISION DEFAULT 100,
        calories DOUBLE PRECISION NOT NULL DEFAULT 0,
        protein_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        carbs_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        fat_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS food_nutrient_profiles (
        id TEXT PRIMARY KEY,
        food_name TEXT NOT NULL,
        portion_g DOUBLE PRECISION NOT NULL DEFAULT 100,
        categories_data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS fasting_sessions (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        protocol TEXT NOT NULL DEFAULT '16:8',
        start_time TEXT NOT NULL,
        target_end_time TEXT NOT NULL,
        actual_end_time TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS packaged_food_scans (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        product_name TEXT NOT NULL,
        brand TEXT DEFAULT 'Genel',
        barcode TEXT,
        health_score INTEGER NOT NULL DEFAULT 50,
        risk_level TEXT NOT NULL DEFAULT 'clean',
        additives_detected TEXT,
        pesticide_risk_summary TEXT,
        alternative_suggestions TEXT,
        decision TEXT DEFAULT 'pending',
        image_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS diet_meal_options (
        id TEXT PRIMARY KEY,
        meal_type TEXT NOT NULL,
        option_number INTEGER NOT NULL DEFAULT 1,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        items_checklist TEXT NOT NULL,
        calories DOUBLE PRECISION NOT NULL DEFAULT 0,
        protein_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        carbs_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        fat_g DOUBLE PRECISION NOT NULL DEFAULT 0,
        user_id TEXT,
        family_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_health_profile (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        daily_calorie_target DOUBLE PRECISION NOT NULL DEFAULT 2200,
        target_protein_g DOUBLE PRECISION NOT NULL DEFAULT 140,
        target_carbs_g DOUBLE PRECISION NOT NULL DEFAULT 180,
        target_fat_g DOUBLE PRECISION NOT NULL DEFAULT 65,
        daily_water_target_ml DOUBLE PRECISION NOT NULL DEFAULT 2500,
        consumed_water_ml DOUBLE PRECISION NOT NULL DEFAULT 0,
        active_fasting_protocol TEXT NOT NULL DEFAULT '16:8',
        gender TEXT,
        height_cm INTEGER,
        age_years INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS workout_sessions (
        id TEXT PRIMARY KEY,
        member_id TEXT REFERENCES family_members(id),
        title TEXT NOT NULL,
        sport_type TEXT NOT NULL DEFAULT 'strength',
        date TEXT NOT NULL,
        start_time TEXT,
        end_time TEXT,
        duration_minutes INTEGER DEFAULT 45,
        duration_seconds INTEGER,
        formatted_duration TEXT,
        total_volume_kg DOUBLE PRECISION DEFAULT 0,
        distance_km DOUBLE PRECISION DEFAULT 0,
        distance_meters DOUBLE PRECISION,
        formatted_distance TEXT,
        calories DOUBLE PRECISION DEFAULT 0,
        avg_speed_kmh DOUBLE PRECISION,
        max_speed_kmh DOUBLE PRECISION,
        avg_pace TEXT,
        avg_heart_rate INTEGER,
        max_heart_rate INTEGER,
        vo2_max DOUBLE PRECISION,
        elevation_gain_m DOUBLE PRECISION,
        elevation_loss_m DOUBLE PRECISION,
        step_count INTEGER,
        cadence_spm INTEGER,
        sweat_loss_ml INTEGER,
        swim_pool_length_m INTEGER,
        swim_total_lengths INTEGER,
        swim_stroke_count INTEGER,
        swim_avg_swolf INTEGER,
        swim_best_swolf INTEGER,
        swim_style TEXT,
        heart_rate_zones TEXT,
        splits_data TEXT,
        running_dynamics TEXT,
        source TEXT DEFAULT 'manual',
        external_id TEXT,
        map_polyline TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS workout_exercise_logs (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL,
        exercise_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'gogus',
        equipment TEXT NOT NULL DEFAULT 'dumbbell',
        sets_data TEXT NOT NULL,
        max_weight_kg DOUBLE PRECISION DEFAULT 0,
        total_reps INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS digital_vault_items (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        type TEXT NOT NULL,
        owner TEXT DEFAULT 'Kullanıcı',
        issuer TEXT,
        issue_date TEXT,
        expiry_date TEXT,
        remind_days_before INTEGER DEFAULT 30,
        document_number TEXT,
        document_image_url TEXT,
        notes TEXT,
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS important_dates (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        person_name TEXT NOT NULL,
        event_type TEXT NOT NULL,
        event_date TEXT NOT NULL,
        is_recurring INTEGER NOT NULL DEFAULT 1,
        remind_days_before INTEGER DEFAULT 7,
        gift_ideas TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS pet_records (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        species TEXT NOT NULL,
        breed TEXT,
        birth_date TEXT,
        chip_no TEXT,
        vaccinations TEXT,
        vet_name TEXT,
        vet_phone TEXT,
        vet_next_date TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS supplement_routines (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        name TEXT NOT NULL,
        dose TEXT NOT NULL,
        timing TEXT NOT NULL,
        frequency_type TEXT NOT NULL DEFAULT 'daily',
        interval_days INTEGER NOT NULL DEFAULT 1,
        is_taken_today INTEGER NOT NULL DEFAULT 0,
        streak_days INTEGER NOT NULL DEFAULT 0,
        remaining_pills INTEGER,
        total_pills INTEGER,
        last_taken_date TEXT,
        notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        form_type TEXT DEFAULT 'capsule',
        unit TEXT DEFAULT 'kapsül',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS supplement_intake_logs (
        id TEXT PRIMARY KEY,
        supplement_id TEXT NOT NULL,
        user_id TEXT,
        family_id TEXT,
        member_id TEXT,
        supplement_name TEXT NOT NULL,
        dose TEXT,
        timing TEXT,
        date TEXT NOT NULL,
        taken_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sleep_logs (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        bedtime TEXT NOT NULL,
        wake_time TEXT NOT NULL,
        duration_hours DOUBLE PRECISION NOT NULL,
        quality_rating INTEGER NOT NULL DEFAULT 3,
        notes TEXT,
        date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mood_logs (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        mood_emoji TEXT NOT NULL,
        mood_score INTEGER NOT NULL,
        energy_level INTEGER DEFAULT 3,
        stress_level INTEGER DEFAULT 2,
        note TEXT,
        date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS water_intake_logs (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        date TEXT NOT NULL,
        amount_ml INTEGER NOT NULL DEFAULT 0,
        goal_ml INTEGER NOT NULL DEFAULT 2500,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS biometrics (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        weight_kg DOUBLE PRECISION,
        waist_cm DOUBLE PRECISION,
        body_fat_percent DOUBLE PRECISION,
        blood_pressure_sys INTEGER,
        blood_pressure_dia INTEGER,
        resting_heart_rate INTEGER,
        date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS smart_scale_logs (
        id TEXT PRIMARY KEY,
        member_id TEXT,
        user_id TEXT,
        measurement_date TEXT NOT NULL,
        weight_kg DOUBLE PRECISION NOT NULL,
        bmi DOUBLE PRECISION,
        body_fat_percent DOUBLE PRECISION,
        body_fat_mass_kg DOUBLE PRECISION,
        skeletal_muscle_percent DOUBLE PRECISION,
        skeletal_muscle_mass_kg DOUBLE PRECISION,
        muscle_percent DOUBLE PRECISION,
        muscle_mass_kg DOUBLE PRECISION,
        water_percent DOUBLE PRECISION,
        water_mass_kg DOUBLE PRECISION,
        visceral_fat_rating DOUBLE PRECISION,
        bone_mass_kg DOUBLE PRECISION,
        bmr_calories DOUBLE PRECISION,
        protein_percent DOUBLE PRECISION,
        obesity_degree_percent DOUBLE PRECISION,
        metabolic_age DOUBLE PRECISION,
        fat_free_mass_kg DOUBLE PRECISION,
        actual_age INTEGER,
        height_cm INTEGER,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shopping_list_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        quantity TEXT NOT NULL DEFAULT '1',
        unit TEXT DEFAULT 'adet',
        category TEXT DEFAULT 'Market',
        is_checked INTEGER NOT NULL DEFAULT 0,
        source TEXT DEFAULT 'manual',
        source_ref TEXT,
        estimated_price DOUBLE PRECISION DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id TEXT
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        email TEXT,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        pin_salt TEXT,
        quick_pin_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'admin',
        avatar_emoji TEXT DEFAULT '👤',
        is_master_account INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        expires_at TEXT NOT NULL,
        device_name TEXT DEFAULT 'web-client',
        is_locked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recurring_bills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'utility',
        billing_day INTEGER,
        due_day INTEGER NOT NULL,
        period TEXT NOT NULL DEFAULT 'monthly',
        due_month INTEGER,
        amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        amount_type TEXT NOT NULL DEFAULT 'fixed',
        is_auto_pay INTEGER DEFAULT 0,
        auto_pay_wallet_id TEXT REFERENCES wallets_accounts(id),
        category_id TEXT REFERENCES categories(id),
        last_paid_month TEXT,
        last_paid_date TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        notes TEXT,
        user_id TEXT,
        family_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        priority TEXT NOT NULL DEFAULT 'medium',
        pillar TEXT NOT NULL DEFAULT 'general',
        is_mit INTEGER NOT NULL DEFAULT 0,
        due_date TEXT,
        due_time TEXT,
        recurrence TEXT NOT NULL DEFAULT 'none',
        recurrence_rule_json TEXT,
        subtasks_json TEXT DEFAULT '[]',
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        assigned_member_id TEXT REFERENCES family_members(id) ON DELETE SET NULL,
        source_module TEXT DEFAULT 'manual',
        source_ref_id TEXT,
        completed_at TEXT,
        focus_started_at TEXT,
        focus_planned_minutes INTEGER DEFAULT 25,
        focus_logged_minutes INTEGER NOT NULL DEFAULT 0,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS habits (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Sağlık & Beden',
        color TEXT NOT NULL DEFAULT '#10B981',
        icon TEXT NOT NULL DEFAULT 'check',
        target_type TEXT NOT NULL DEFAULT 'boolean',
        target_value DOUBLE PRECISION NOT NULL DEFAULT 1,
        unit_label TEXT NOT NULL DEFAULT 'kez',
        frequency_type TEXT NOT NULL DEFAULT 'daily',
        frequency_days_json TEXT DEFAULT '[]',
        weekly_target_count INTEGER NOT NULL DEFAULT 7,
        time_of_day TEXT NOT NULL DEFAULT 'all_day',
        linked_module TEXT,
        is_archived INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS habit_logs (
        id TEXT PRIMARY KEY,
        habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        value DOUBLE PRECISION NOT NULL DEFAULT 1,
        is_completed INTEGER NOT NULL DEFAULT 0,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS note_folders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '📁',
        color TEXT NOT NULL DEFAULT '#6366F1',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES note_folders(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        linked_book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
        linked_task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
        linked_sinking_fund_id TEXT REFERENCES sinking_funds(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workout_routines (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        sport_type TEXT NOT NULL DEFAULT 'strength',
        exercises_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS book_bookmarks (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        page_number INTEGER NOT NULL,
        title TEXT NOT NULL,
        note TEXT,
        color TEXT NOT NULL DEFAULT '#F59E0B',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS book_covers (
        id TEXT PRIMARY KEY,
        book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
        mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
        image_base64 TEXT NOT NULL,
        byte_size INTEGER NOT NULL DEFAULT 0,
        source_url TEXT,
        is_family_shared INTEGER NOT NULL DEFAULT 1,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS time_blocks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'deep_work',
        date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#3B82F6',
        is_completed INTEGER NOT NULL DEFAULT 0,
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        linked_task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
        linked_book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
        linked_habit_id TEXT REFERENCES habits(id) ON DELETE SET NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS okr_objectives (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES families(id) ON DELETE CASCADE,
        pillar_id TEXT NOT NULL DEFAULT 'pillar_career',
        period TEXT NOT NULL DEFAULT '2026-Q4',
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'in_progress',
        confidence TEXT NOT NULL DEFAULT 'on_track',
        is_family_shared INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS okr_key_results (
        id TEXT PRIMARY KEY,
        objective_id TEXT NOT NULL REFERENCES okr_objectives(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        kr_type TEXT NOT NULL DEFAULT 'numeric',
        start_value DOUBLE PRECISION NOT NULL DEFAULT 0,
        target_value DOUBLE PRECISION NOT NULL DEFAULT 100,
        current_value DOUBLE PRECISION NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'adet',
        weight DOUBLE PRECISION NOT NULL DEFAULT 1,
        confidence TEXT NOT NULL DEFAULT 'on_track',
        linked_module TEXT,
        linked_ref_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS okr_check_ins (
        id TEXT PRIMARY KEY,
        key_result_id TEXT NOT NULL REFERENCES okr_key_results(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        previous_value DOUBLE PRECISION NOT NULL DEFAULT 0,
        new_value DOUBLE PRECISION NOT NULL DEFAULT 0,
        confidence TEXT NOT NULL DEFAULT 'on_track',
        note TEXT DEFAULT '',
        check_in_date TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `;

    const migrateGlobalCategoriesSQL = `
      DO $$
      DECLARE
        fam_rec RECORD;
        tmpl RECORD;
        target_id TEXT;
        legacy_row categories%ROWTYPE;
        has_legacy_row BOOLEAN;
        should_keep_custom BOOLEAN;
        family_count INTEGER;
      BEGIN
        SELECT COUNT(DISTINCT id) INTO family_count FROM families;

        FOR fam_rec IN
          SELECT DISTINCT fid FROM (
            SELECT id AS fid FROM families WHERE id IS NOT NULL AND id <> ''
            UNION
            SELECT COALESCE(NULLIF(family_id, ''), 'fam-' || id) AS fid FROM users WHERE id IS NOT NULL AND id <> ''
            UNION
            SELECT family_id AS fid FROM wallets_accounts WHERE family_id IS NOT NULL AND family_id <> ''
            UNION
            SELECT family_id AS fid FROM transactions WHERE family_id IS NOT NULL AND family_id <> ''
            UNION
            SELECT family_id AS fid FROM recurring_bills WHERE family_id IS NOT NULL AND family_id <> ''
          ) AS all_fams
        LOOP
          FOR tmpl IN
            SELECT * FROM (VALUES
              ('cat-maas', 'Maaş & Gelir', 'income', 0::double precision, 'income', '💰', '#10B981'),
              ('cat-market', 'Market & Gıda', 'expense', 0::double precision, 'needs', '🛒', '#F59E0B'),
              ('cat-kira', 'Kira & Konut', 'expense', 0::double precision, 'needs', '🏠', '#EF4444'),
              ('cat-fatura', 'Faturalar & Abonelikler', 'expense', 0::double precision, 'needs', '⚡', '#3B82F6'),
              ('cat-ulasim', 'Ulaşım & Yakıt', 'expense', 0::double precision, 'needs', '🚗', '#8B5CF6'),
              ('cat-eeglence', 'Eğlence & Dışarıda Yeme', 'expense', 0::double precision, 'wants', '🍔', '#EC4899'),
              ('cat-saglik', 'Sağlık & Kişisel Bakım', 'expense', 0::double precision, 'needs', '💊', '#06B6D4'),
              ('cat-diger', 'Diğer Harcamalar', 'expense', 0::double precision, 'wants', '🏷️', '#6B7280')
            ) AS t(base_id, name, type, monthly_budget_limit, group_50_30_20, icon, color)
          LOOP
            target_id := tmpl.base_id || '-' || fam_rec.fid;

            SELECT * INTO legacy_row FROM categories WHERE id = tmpl.base_id AND (family_id IS NULL OR family_id = '') LIMIT 1;
            has_legacy_row := FOUND;

            should_keep_custom := has_legacy_row AND (
              family_count <= 1
              OR EXISTS (
                SELECT 1 FROM transactions t
                WHERE t.category_id = tmpl.base_id
                  AND (
                    t.family_id = fam_rec.fid
                    OR ((t.family_id IS NULL OR t.family_id = '') AND t.user_id IN (
                      SELECT id FROM users WHERE COALESCE(NULLIF(family_id, ''), 'fam-' || id) = fam_rec.fid
                    ))
                  )
              )
              OR EXISTS (
                SELECT 1 FROM recurring_bills r
                WHERE r.category_id = tmpl.base_id
                  AND (
                    r.family_id = fam_rec.fid
                    OR ((r.family_id IS NULL OR r.family_id = '') AND r.user_id IN (
                      SELECT id FROM users WHERE COALESCE(NULLIF(family_id, ''), 'fam-' || id) = fam_rec.fid
                    ))
                  )
              )
            );

            INSERT INTO categories (
              id, name, type, monthly_budget_limit, group_50_30_20, icon, color,
              is_family_shared, family_id, created_at, updated_at, sync_status, device_id
            ) VALUES (
              target_id,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.name, tmpl.name) ELSE tmpl.name END,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.type, tmpl.type) ELSE tmpl.type END,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.monthly_budget_limit, tmpl.monthly_budget_limit) ELSE tmpl.monthly_budget_limit END,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.group_50_30_20, tmpl.group_50_30_20) ELSE tmpl.group_50_30_20 END,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.icon, tmpl.icon) ELSE tmpl.icon END,
              CASE WHEN should_keep_custom THEN COALESCE(legacy_row.color, tmpl.color) ELSE tmpl.color END,
              1,
              fam_rec.fid,
              CASE WHEN has_legacy_row THEN COALESCE(legacy_row.created_at, '2026-01-01T00:00:00.000Z') ELSE '2026-01-01T00:00:00.000Z' END,
              NOW()::text,
              'synced',
              'migration'
            )
            ON CONFLICT (id) DO NOTHING;

            UPDATE transactions
            SET category_id = target_id
            WHERE category_id = tmpl.base_id
              AND (
                family_id = fam_rec.fid
                OR ((family_id IS NULL OR family_id = '') AND user_id IN (
                  SELECT id FROM users WHERE COALESCE(NULLIF(family_id, ''), 'fam-' || id) = fam_rec.fid
                ))
              );

            UPDATE recurring_bills
            SET category_id = target_id
            WHERE category_id = tmpl.base_id
              AND (
                family_id = fam_rec.fid
                OR ((family_id IS NULL OR family_id = '') AND user_id IN (
                  SELECT id FROM users WHERE COALESCE(NULLIF(family_id, ''), 'fam-' || id) = fam_rec.fid
                ))
              );
          END LOOP;
        END LOOP;

        -- Sahipliği taşınmış ve artık hiçbir işlem/fatura tarafından kullanılmayan küresel seed kategorileri temizle
        DELETE FROM categories c
        WHERE (c.family_id IS NULL OR c.family_id = '')
          AND c.id IN ('cat-maas', 'cat-market', 'cat-kira', 'cat-fatura', 'cat-ulasim', 'cat-eeglence', 'cat-saglik', 'cat-diger')
          AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM recurring_bills r WHERE r.category_id = c.id);
      END $$;
    `;

    const alterMissingColumnsSQL = `
      ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS is_locked INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS purchased_date TEXT;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS purchased_from TEXT;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS purchase_price DOUBLE PRECISION;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS purchase_url TEXT;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium';
      ALTER TABLE books ADD COLUMN IF NOT EXISTS estimated_price DOUBLE PRECISION;
      ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS relationship_type TEXT DEFAULT 'leader';
      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS relationship_type TEXT DEFAULT 'member';
      ALTER TABLE family_invites ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE family_invites ADD COLUMN IF NOT EXISTS relationship_type TEXT DEFAULT 'spouse';
      ALTER TABLE wallets_accounts ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE transactions ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE personal_debts_receivables ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE categories ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE sinking_funds ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE sinking_funds ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE sinking_funds ADD COLUMN IF NOT EXISTS color TEXT DEFAULT '#10B981';
      ALTER TABLE books ADD COLUMN IF NOT EXISTS target_finish_date TEXT;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'Türkçe';
      ALTER TABLE home_maintenance_records ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE home_appliances ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE vehicle_fuel_logs ADD COLUMN IF NOT EXISTS is_full_tank INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE digital_vault_items ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE important_dates ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE pet_records ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE sleep_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE mood_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE water_intake_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE biometrics ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE shopping_list_items ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE books ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE reading_sessions ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE reading_sessions ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE book_quotes ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE user_reading_profile ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE user_reading_profile ADD COLUMN IF NOT EXISTS monthly_target_books INTEGER NOT NULL DEFAULT 2;
      ALTER TABLE user_reading_profile ADD COLUMN IF NOT EXISTS daily_target_pages INTEGER NOT NULL DEFAULT 30;
      ALTER TABLE user_reading_profile ADD COLUMN IF NOT EXISTS evaluation_window_days INTEGER NOT NULL DEFAULT 7;
      ALTER TABLE user_reading_profile ADD COLUMN IF NOT EXISTS coach_dismissed_until TEXT;
      ALTER TABLE nutrition_meals ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE nutrition_meals ADD COLUMN IF NOT EXISTS micronutrient_data TEXT;
      ALTER TABLE nutrition_meals ALTER COLUMN calories TYPE DOUBLE PRECISION USING calories::double precision;
      ALTER TABLE nutrition_meals ALTER COLUMN protein_g TYPE DOUBLE PRECISION USING protein_g::double precision;
      ALTER TABLE nutrition_meals ALTER COLUMN carbs_g TYPE DOUBLE PRECISION USING carbs_g::double precision;
      ALTER TABLE nutrition_meals ALTER COLUMN fat_g TYPE DOUBLE PRECISION USING fat_g::double precision;
      ALTER TABLE nutrition_meals ALTER COLUMN portion_multiplier TYPE DOUBLE PRECISION USING portion_multiplier::double precision;
      ALTER TABLE nutrition_meal_items ALTER COLUMN grams TYPE DOUBLE PRECISION USING grams::double precision;
      ALTER TABLE nutrition_meal_items ALTER COLUMN calories TYPE DOUBLE PRECISION USING calories::double precision;
      ALTER TABLE nutrition_meal_items ALTER COLUMN protein_g TYPE DOUBLE PRECISION USING protein_g::double precision;
      ALTER TABLE nutrition_meal_items ALTER COLUMN carbs_g TYPE DOUBLE PRECISION USING carbs_g::double precision;
      ALTER TABLE nutrition_meal_items ALTER COLUMN fat_g TYPE DOUBLE PRECISION USING fat_g::double precision;
      ALTER TABLE food_nutrient_profiles ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE food_nutrient_profiles ALTER COLUMN portion_g TYPE DOUBLE PRECISION USING portion_g::double precision;
      ALTER TABLE packaged_food_scans ADD COLUMN IF NOT EXISTS micronutrient_profile TEXT;
      ALTER TABLE nutrition_meal_items DROP CONSTRAINT IF EXISTS nutrition_meal_items_meal_id_fkey;
      ALTER TABLE nutrition_meal_items ADD CONSTRAINT nutrition_meal_items_meal_id_fkey FOREIGN KEY (meal_id) REFERENCES nutrition_meals(id) ON DELETE CASCADE;
      ALTER TABLE nutrition_meals DROP CONSTRAINT IF EXISTS nutrition_meals_member_id_fkey;
      ALTER TABLE nutrition_meals ADD CONSTRAINT nutrition_meals_member_id_fkey FOREIGN KEY (member_id) REFERENCES family_members(id) ON DELETE SET NULL;
      ALTER TABLE diet_meal_options ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE diet_meal_options ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE diet_meal_options ALTER COLUMN calories TYPE DOUBLE PRECISION USING calories::double precision;
      ALTER TABLE diet_meal_options ALTER COLUMN protein_g TYPE DOUBLE PRECISION USING protein_g::double precision;
      ALTER TABLE diet_meal_options ALTER COLUMN carbs_g TYPE DOUBLE PRECISION USING carbs_g::double precision;
      ALTER TABLE diet_meal_options ALTER COLUMN fat_g TYPE DOUBLE PRECISION USING fat_g::double precision;
      ALTER TABLE recurring_bills ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE recurring_bills ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS focus_started_at TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS focus_planned_minutes INTEGER DEFAULT 25;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS focus_logged_minutes INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE fasting_sessions ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE user_health_profile ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE supplement_routines ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE supplement_routines ADD COLUMN IF NOT EXISTS form_type TEXT DEFAULT 'capsule';
      ALTER TABLE supplement_routines ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'kapsül';
      ALTER TABLE sleep_logs ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE mood_logs ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE water_intake_logs ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE biometrics ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE smart_scale_logs ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE recurring_bills ADD COLUMN IF NOT EXISTS amount_type TEXT DEFAULT 'fixed';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_salt TEXT;
      ALTER TABLE supplement_intake_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
      ALTER TABLE supplement_intake_logs ADD COLUMN IF NOT EXISTS family_id TEXT;
      ALTER TABLE supplement_intake_logs ADD COLUMN IF NOT EXISTS member_id TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_bot_token TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_secret_token TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_enabled INTEGER DEFAULT 0;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS sport_type TEXT DEFAULT 'strength';
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS distance_km DOUBLE PRECISION DEFAULT 0;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS calories DOUBLE PRECISION DEFAULT 0;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS avg_speed_kmh DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS max_speed_kmh DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS avg_pace TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS avg_heart_rate INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS max_heart_rate INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS vo2_max DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS elevation_gain_m DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS elevation_loss_m DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS step_count INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS cadence_spm INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS sweat_loss_ml INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_pool_length_m INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_total_lengths INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_stroke_count INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_avg_swolf INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_best_swolf INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS swim_style TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS heart_rate_zones TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS splits_data TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS running_dynamics TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual';
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS duration_seconds DOUBLE PRECISION;
      ALTER TABLE workout_sessions ALTER COLUMN duration_seconds TYPE DOUBLE PRECISION USING duration_seconds::double precision;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS duration_centiseconds INTEGER;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS formatted_duration TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS distance_meters DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS distance_cm DOUBLE PRECISION;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS formatted_distance TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS external_id TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS map_polyline TEXT;
      ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS member_id TEXT;
      ALTER TABLE packaged_food_scans ADD COLUMN IF NOT EXISTS member_id TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS linked_habit_id TEXT REFERENCES habits(id) ON DELETE SET NULL;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS recurrence_rule_json TEXT;
      ALTER TABLE user_health_profile ADD COLUMN IF NOT EXISTS gender TEXT;
      ALTER TABLE user_health_profile ADD COLUMN IF NOT EXISTS height_cm INTEGER;
      ALTER TABLE user_health_profile ADD COLUMN IF NOT EXISTS age_years INTEGER;
    `;

    const createIndexesSQL = `
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
      CREATE INDEX IF NOT EXISTS idx_users_family_id ON users (family_id);
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions (user_id);
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions (expires_at);
      CREATE INDEX IF NOT EXISTS idx_family_members_family_user ON family_members (family_id, user_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_family_date ON transactions (family_id, transaction_date DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_wallet_date ON transactions (wallet_id, transaction_date DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_category_id ON transactions (category_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_parent_id ON transactions (parent_transaction_id);
      CREATE INDEX IF NOT EXISTS idx_wallets_family_id ON wallets_accounts (family_id);
      CREATE INDEX IF NOT EXISTS idx_categories_family_id ON categories (family_id);
      CREATE INDEX IF NOT EXISTS idx_recurring_bills_family_id ON recurring_bills (family_id);
      CREATE INDEX IF NOT EXISTS idx_personal_debts_family_id ON personal_debts_receivables (family_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks (user_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_family_id ON tasks (family_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks (due_date);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks (status);
      CREATE INDEX IF NOT EXISTS idx_tasks_linked_habit_id ON tasks (linked_habit_id);
      CREATE INDEX IF NOT EXISTS idx_nutrition_meals_user_id ON nutrition_meals (user_id);
      CREATE INDEX IF NOT EXISTS idx_nutrition_meals_family_id ON nutrition_meals (family_id);
      CREATE INDEX IF NOT EXISTS idx_nutrition_meal_items_meal_id ON nutrition_meal_items (meal_id);
      CREATE INDEX IF NOT EXISTS idx_food_nutrient_profiles_user_id ON food_nutrient_profiles (user_id);
      CREATE INDEX IF NOT EXISTS idx_diet_meal_options_user_id ON diet_meal_options (user_id);
      CREATE INDEX IF NOT EXISTS idx_diet_meal_options_family_id ON diet_meal_options (family_id);
      CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits (user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_habit_logs_habit_date ON habit_logs (habit_id, date);
      CREATE INDEX IF NOT EXISTS idx_habit_logs_user_date ON habit_logs (user_id, date);
      CREATE INDEX IF NOT EXISTS idx_note_folders_user_id ON note_folders (user_id);
      CREATE INDEX IF NOT EXISTS idx_notes_user_id ON notes (user_id);
      CREATE INDEX IF NOT EXISTS idx_notes_family_id ON notes (family_id);
      CREATE INDEX IF NOT EXISTS idx_notes_folder_id ON notes (folder_id);
      CREATE INDEX IF NOT EXISTS idx_workout_routines_user_id ON workout_routines (user_id);
      CREATE INDEX IF NOT EXISTS idx_book_bookmarks_book_id ON book_bookmarks (book_id);
      CREATE INDEX IF NOT EXISTS idx_book_bookmarks_user_id ON book_bookmarks (user_id);
      CREATE INDEX IF NOT EXISTS idx_book_covers_book_id ON book_covers (book_id);
      CREATE INDEX IF NOT EXISTS idx_book_covers_user_id ON book_covers (user_id);
      CREATE INDEX IF NOT EXISTS idx_book_covers_family_id ON book_covers (family_id);
      CREATE INDEX IF NOT EXISTS idx_time_blocks_user_date ON time_blocks (user_id, date);
      CREATE INDEX IF NOT EXISTS idx_time_blocks_family_date ON time_blocks (family_id, date);
      CREATE INDEX IF NOT EXISTS idx_time_blocks_linked_task_id ON time_blocks (linked_task_id);
      CREATE INDEX IF NOT EXISTS idx_okr_objectives_user_id ON okr_objectives (user_id);
      CREATE INDEX IF NOT EXISTS idx_okr_objectives_family_id ON okr_objectives (family_id);
      CREATE INDEX IF NOT EXISTS idx_okr_key_results_obj_id ON okr_key_results (objective_id);
      CREATE INDEX IF NOT EXISTS idx_okr_check_ins_kr_id ON okr_check_ins (key_result_id);
    `;

    await pgClient.unsafe(createTablesSQL);
    await pgClient.unsafe(alterMissingColumnsSQL);
    await pgClient.unsafe(migrateGlobalCategoriesSQL);
    await pgClient.unsafe(createIndexesSQL);
    await pgClient.unsafe(ENABLE_PUBLIC_RLS_SQL);
  } catch (err) {
    _initPromise = null; // Hata durumunda sıfırla, bir sonraki istekte tekrar denensin
    console.warn('initDatabase notice:', err);
  }
}

// Supabase public şemasındaki tüm tablolar için varsayılan DENY ALL modunda RLS etkinleştirme
// (Sunucu tarafı Drizzle postgres bağlantısı etkilenmez; PostgREST anon/authenticated erişimi kapanır)
export const ENABLE_PUBLIC_RLS_SQL = `
  DO $$
  DECLARE
    tbl TEXT;
  BEGIN
    FOR tbl IN
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    LOOP
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END LOOP;
  END $$;
`;
