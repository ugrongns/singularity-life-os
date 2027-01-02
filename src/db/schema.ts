import { pgTable, text, integer, doublePrecision, index } from 'drizzle-orm/pg-core';

// ==========================================
// 0. ÇEKİRDEK KİMLİK & HANE OMURGASI (MULTI-TENANT HOUSEHOLD)
// ==========================================

export const families = pgTable('families', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  created_by_user_id: text('created_by_user_id').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  full_name: text('full_name').notNull(),
  email: text('email'),
  password_hash: text('password_hash').notNull(),
  password_salt: text('password_salt').notNull(),
  pin_salt: text('pin_salt'),
  quick_pin_hash: text('quick_pin_hash').notNull(),
  role: text('role').notNull().default('admin'),
  relationship_type: text('relationship_type').default('leader'),
  avatar_emoji: text('avatar_emoji').default('👤'),
  is_master_account: integer('is_master_account').notNull().default(1),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  telegram_bot_token: text('telegram_bot_token'),
  telegram_chat_id: text('telegram_chat_id'),
  telegram_secret_token: text('telegram_secret_token'),
  telegram_enabled: integer('telegram_enabled').default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_users_username').on(table.username),
  index('idx_users_email').on(table.email),
  index('idx_users_family_id').on(table.family_id)
]);

export const authSessions = pgTable('auth_sessions', {
  token: text('token').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expires_at: text('expires_at').notNull(),
  device_name: text('device_name').default('web-client'),
  is_locked: integer('is_locked').notNull().default(0),
  created_at: text('created_at').notNull()
}, (table) => [
  index('idx_auth_sessions_user_id').on(table.user_id),
  index('idx_auth_sessions_expires_at').on(table.expires_at)
]);

// 1. Aile Üyeleri & Davetler
export const familyMembers = pgTable('family_members', {
  id: text('id').primaryKey(),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  role: text('role').notNull().default('admin'),
  relationship_type: text('relationship_type').default('member'),
  avatar: text('avatar').default('👤'),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client')
}, (table) => [
  index('idx_family_members_family_user').on(table.family_id, table.user_id)
]);

export const familyInvites = pgTable('family_invites', {
  id: text('id').primaryKey(),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  invite_code: text('invite_code').notNull().unique(),
  created_by_user_id: text('created_by_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_role: text('family_role').notNull().default('member'),
  relationship_type: text('relationship_type').default('spouse'),
  target_name: text('target_name'),
  expires_at: text('expires_at').notNull(),
  is_used: integer('is_used').notNull().default(0),
  used_by_user_id: text('used_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  created_at: text('created_at').notNull()
}, (table) => [
  index('idx_family_invites_family_id').on(table.family_id),
  index('idx_family_invites_code').on(table.invite_code)
]);

// ==========================================
// 2. FİNANS, VARLIKLAR & BÜTÇE TABLOLARI
// ==========================================

export const walletsAccounts = pgTable('wallets_accounts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  balance: doublePrecision('balance').notNull().default(0),
  credit_limit: doublePrecision('credit_limit').default(0),
  cutoff_day: integer('cutoff_day'),
  due_day: integer('due_day'),
  loan_original_amount: doublePrecision('loan_original_amount').default(0),
  loan_total_repayment: doublePrecision('loan_total_repayment').default(0),
  monthly_installment_amount: doublePrecision('monthly_installment_amount').default(0),
  total_installments: integer('total_installments').default(1),
  first_installment_date: text('first_installment_date'),
  deposited_account_id: text('deposited_account_id'),
  currency: text('currency').notNull().default('TRY'),
  color: text('color').default('#111827'),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  maturity_date: text('maturity_date'),
  interest_rate: doublePrecision('interest_rate'),
  interest_type: text('interest_type'),
  interest_rate_contractual: doublePrecision('interest_rate_contractual').default(4.25),
  interest_rate_late: doublePrecision('interest_rate_late').default(4.55),
  min_payment_percent: doublePrecision('min_payment_percent').default(20),
  overdraft_limit: doublePrecision('overdraft_limit').default(0),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_wallets_family_id').on(table.family_id),
  index('idx_wallets_user_id').on(table.user_id)
]);

export const personalDebtsReceivables = pgTable('personal_debts_receivables', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  person_name: text('person_name').notNull(),
  description: text('description'),
  index_type: text('index_type').notNull().default('TRY'),
  index_amount: doublePrecision('index_amount').notNull().default(0),
  interest_rate: doublePrecision('interest_rate').default(0),
  interest_period: text('interest_period').default('yearly'),
  due_date: text('due_date'),
  connected_wallet_id: text('connected_wallet_id').references(() => walletsAccounts.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('active'),
  paid_amount: doublePrecision('paid_amount').default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_personal_debts_family_id').on(table.family_id),
  index('idx_personal_debts_user_id').on(table.user_id)
]);

export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  monthly_budget_limit: doublePrecision('monthly_budget_limit').default(0),
  group_50_30_20: text('group_50_30_20').default('needs'),
  icon: text('icon').default('🏷️'),
  color: text('color').default('#10B981'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_categories_family_id').on(table.family_id)
]);

export const transactions = pgTable('transactions', {
  id: text('id').primaryKey(),
  wallet_id: text('wallet_id').notNull().references(() => walletsAccounts.id, { onDelete: 'cascade' }),
  category_id: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  merchant: text('merchant').default('Diğer'),
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('TRY'),
  transaction_date: text('transaction_date').notNull(),
  notes: text('notes'),
  is_installment: integer('is_installment').notNull().default(0),
  installment_number: integer('installment_number').default(1),
  total_installments: integer('total_installments').default(1),
  parent_transaction_id: text('parent_transaction_id'),
  receipt_image_url: text('receipt_image_url'),
  is_verified: integer('is_verified').notNull().default(1),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_transactions_family_date').on(table.family_id, table.transaction_date),
  index('idx_transactions_wallet_id').on(table.wallet_id),
  index('idx_transactions_category_id').on(table.category_id),
  index('idx_transactions_parent_id').on(table.parent_transaction_id)
]);

export const sinkingFunds = pgTable('sinking_funds', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  target_amount: doublePrecision('target_amount').notNull(),
  current_amount: doublePrecision('current_amount').notNull().default(0),
  target_date: text('target_date'),
  icon: text('icon').default('🎯'),
  color: text('color').default('#10B981'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_sinking_funds_family_id').on(table.family_id),
  index('idx_sinking_funds_user_id').on(table.user_id)
]);

export const syncQueue = pgTable('sync_queue', {
  id: text('id').primaryKey(),
  table_name: text('table_name').notNull(),
  record_id: text('record_id').notNull(),
  action: text('action').notNull(),
  payload: text('payload').notNull(),
  status: text('status').notNull().default('pending'),
  created_at: text('created_at').notNull()
});

// ==========================================
// 🚗 FAZ 2: ARAÇ & EV FİLOSU TABLOLARI
// ==========================================

export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  plate: text('plate').notNull(),
  make: text('make').notNull(),
  model: text('model').notNull(),
  year: integer('year').notNull(),
  current_km: doublePrecision('current_km').notNull().default(0),
  fuel_type: text('fuel_type').notNull().default('Benzin'),
  color: text('color').default('#3B82F6'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_vehicles_family_id').on(table.family_id),
  index('idx_vehicles_user_id').on(table.user_id)
]);

export const vehicleMaintenanceRecords = pgTable('vehicle_maintenance_records', {
  id: text('id').primaryKey(),
  vehicle_id: text('vehicle_id').notNull().references(() => vehicles.id, { onDelete: 'cascade' }),
  type: text('type').notNull().default('periyodik_bakim'),
  km_at_service: doublePrecision('km_at_service').notNull(),
  service_date: text('service_date').notNull(),
  next_service_km: doublePrecision('next_service_km'),
  next_service_date: text('next_service_date'),
  description: text('description').notNull(),
  cost: doublePrecision('cost').notNull().default(0),
  service_provider: text('service_provider').default('Özel Servis'),
  receipt_image_url: text('receipt_image_url'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client')
}, (table) => [
  index('idx_vehicle_maintenance_vehicle_id').on(table.vehicle_id)
]);

export const vehicleFuelLogs = pgTable('vehicle_fuel_logs', {
  id: text('id').primaryKey(),
  vehicle_id: text('vehicle_id').notNull().references(() => vehicles.id, { onDelete: 'cascade' }),
  km: doublePrecision('km').notNull(),
  fuel_station: text('fuel_station').notNull().default(''),
  liters: doublePrecision('liters').notNull(),
  price_per_liter: doublePrecision('price_per_liter').notNull(),
  total_amount: doublePrecision('total_amount').notNull(),
  fuel_date: text('fuel_date').notNull(),
  is_full_tank: integer('is_full_tank').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client')
}, (table) => [
  index('idx_vehicle_fuel_vehicle_id').on(table.vehicle_id)
]);

export const vehicleLegalReminders = pgTable('vehicle_legal_reminders', {
  id: text('id').primaryKey(),
  vehicle_id: text('vehicle_id').notNull().references(() => vehicles.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  due_date: text('due_date').notNull(),
  policy_no: text('policy_no'),
  cost_estimate: doublePrecision('cost_estimate').default(0),
  is_completed: integer('is_completed').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_vehicle_legal_vehicle_id').on(table.vehicle_id)
]);

export const homeMaintenanceRecords = pgTable('home_maintenance_records', {
  id: text('id').primaryKey(),
  item_type: text('item_type').notNull(),
  title: text('title').notNull(),
  last_serviced_date: text('last_serviced_date').notNull(),
  next_due_date: text('next_due_date').notNull(),
  interval_months: integer('interval_months').notNull().default(6),
  cost_estimate: doublePrecision('cost_estimate').default(0),
  status: text('status').notNull().default('ok'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_home_maintenance_family_id').on(table.family_id)
]);

export const homeAppliances = pgTable('home_appliances', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  brand: text('brand'),
  model: text('model'),
  purchase_date: text('purchase_date'),
  warranty_months: integer('warranty_months').default(24),
  warranty_expiry_date: text('warranty_expiry_date'),
  service_phone: text('service_phone'),
  receipt_url: text('receipt_url'),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_home_appliances_family_id').on(table.family_id)
]);

// ==========================================
// 📚 FAZ 4: DİJİTAL KÜTÜPHANE TABLOLARI
// ==========================================

export const books = pgTable('books', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  author: text('author').notNull(),
  translator: text('translator'),
  publisher: text('publisher'),
  total_pages: integer('total_pages').notNull().default(0),
  current_page: integer('current_page').notNull().default(0),
  status: text('status').notNull().default('reading'),
  format: text('format').notNull().default('physical'),
  shelf_location: text('shelf_location').default(''),
  words_per_page: integer('words_per_page').default(250),
  is_lent_out: integer('is_lent_out').notNull().default(0),
  lent_to_name: text('lent_to_name'),
  lent_date: text('lent_date'),
  cover_url: text('cover_url'),
  isbn: text('isbn'),
  summary: text('summary'),
  rating: integer('rating').default(5),
  category: text('category').default('Kişisel Gelişim'),
  language: text('language').default('Türkçe'),
  start_date: text('start_date'),
  finish_date: text('finish_date'),
  target_finish_date: text('target_finish_date'),
  purchased_date: text('purchased_date'),
  purchased_from: text('purchased_from'),
  purchase_price: doublePrecision('purchase_price'),
  purchase_url: text('purchase_url'),
  priority: text('priority').default('medium'),
  estimated_price: doublePrecision('estimated_price'),
  notes: text('notes'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_books_family_id').on(table.family_id),
  index('idx_books_user_id').on(table.user_id)
]);

export const readingSessions = pgTable('reading_sessions', {
  id: text('id').primaryKey(),
  book_id: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  start_page: integer('start_page').notNull(),
  end_page: integer('end_page').notNull(),
  pages_read: integer('pages_read').notNull(),
  duration_minutes: doublePrecision('duration_minutes').notNull(),
  session_date: text('session_date').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_reading_sessions_book_id').on(table.book_id),
  index('idx_reading_sessions_user_id').on(table.user_id)
]);

export const bookQuotes = pgTable('book_quotes', {
  id: text('id').primaryKey(),
  book_id: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  page_number: integer('page_number'),
  quote_text: text('quote_text').notNull(),
  reflection_note: text('reflection_note'),
  is_favorite: integer('is_favorite').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_book_quotes_book_id').on(table.book_id)
]);

export const userReadingProfile = pgTable('user_reading_profile', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'cascade' }),
  yearly_target_books: integer('yearly_target_books').notNull().default(24),
  monthly_target_books: integer('monthly_target_books').notNull().default(2),
  daily_target_pages: integer('daily_target_pages').notNull().default(30),
  evaluation_window_days: integer('evaluation_window_days').notNull().default(7),
  coach_dismissed_until: text('coach_dismissed_until'),
  calibrated_avg_wpm: doublePrecision('calibrated_avg_wpm').notNull().default(220),
  avg_seconds_per_page: doublePrecision('avg_seconds_per_page').notNull().default(84),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
});

// ==========================================
// 🧬 FAZ 5: SAĞLIK, BESLENME & DİYET TABLOLARI
// ==========================================

export const nutritionMeals = pgTable('nutrition_meals', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  meal_type: text('meal_type').notNull().default('lunch'),
  calories: doublePrecision('calories').notNull().default(0),
  protein_g: doublePrecision('protein_g').notNull().default(0),
  carbs_g: doublePrecision('carbs_g').notNull().default(0),
  fat_g: doublePrecision('fat_g').notNull().default(0),
  portion_multiplier: doublePrecision('portion_multiplier').notNull().default(1.0),
  image_url: text('image_url'),
  date: text('date').notNull(),
  is_verified: integer('is_verified').notNull().default(1),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  sync_status: text('sync_status').notNull().default('synced'),
  device_id: text('device_id').default('web-client'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  micronutrient_data: text('micronutrient_data')
}, (table) => [
  index('idx_nutrition_meals_family_id').on(table.family_id),
  index('idx_nutrition_meals_user_id').on(table.user_id)
]);

export const foodNutrientProfiles = pgTable('food_nutrient_profiles', {
  id: text('id').primaryKey(),
  food_name: text('food_name').notNull(),
  portion_g: doublePrecision('portion_g').notNull().default(100),
  categories_data: text('categories_data').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' })
});

export const nutritionMealItems = pgTable('nutrition_meal_items', {
  id: text('id').primaryKey(),
  meal_id: text('meal_id').notNull().references(() => nutritionMeals.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  grams: doublePrecision('grams').default(100),
  calories: doublePrecision('calories').notNull().default(0),
  protein_g: doublePrecision('protein_g').notNull().default(0),
  carbs_g: doublePrecision('carbs_g').notNull().default(0),
  fat_g: doublePrecision('fat_g').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_nutrition_meal_items_meal_id').on(table.meal_id)
]);

export const fastingSessions = pgTable('fasting_sessions', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  protocol: text('protocol').notNull().default('16:8'),
  start_time: text('start_time').notNull(),
  target_end_time: text('target_end_time').notNull(),
  actual_end_time: text('actual_end_time'),
  is_active: integer('is_active').notNull().default(1),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_fasting_sessions_user_id').on(table.user_id)
]);

export const packagedFoodScans = pgTable('packaged_food_scans', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  product_name: text('product_name').notNull(),
  brand: text('brand').default('Genel'),
  barcode: text('barcode'),
  health_score: integer('health_score').notNull().default(50),
  risk_level: text('risk_level').notNull().default('clean'),
  additives_detected: text('additives_detected'),
  pesticide_risk_summary: text('pesticide_risk_summary'),
  alternative_suggestions: text('alternative_suggestions'),
  decision: text('decision').default('pending'),
  image_url: text('image_url'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  micronutrient_profile: text('micronutrient_profile')
});

export const dietMealOptions = pgTable('diet_meal_options', {
  id: text('id').primaryKey(),
  meal_type: text('meal_type').notNull(),
  option_number: integer('option_number').notNull().default(1),
  title: text('title').notNull(),
  description: text('description').notNull(),
  items_checklist: text('items_checklist').notNull(),
  calories: doublePrecision('calories').notNull().default(0),
  protein_g: doublePrecision('protein_g').notNull().default(0),
  carbs_g: doublePrecision('carbs_g').notNull().default(0),
  fat_g: doublePrecision('fat_g').notNull().default(0),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
});

export const userHealthProfile = pgTable('user_health_profile', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'cascade' }),
  daily_calorie_target: doublePrecision('daily_calorie_target').notNull().default(2200),
  target_protein_g: doublePrecision('target_protein_g').notNull().default(140),
  target_carbs_g: doublePrecision('target_carbs_g').notNull().default(180),
  target_fat_g: doublePrecision('target_fat_g').notNull().default(65),
  daily_water_target_ml: doublePrecision('daily_water_target_ml').notNull().default(2500),
  consumed_water_ml: doublePrecision('consumed_water_ml').notNull().default(0),
  active_fasting_protocol: text('active_fasting_protocol').notNull().default('16:8'),
  gender: text('gender'),
  height_cm: doublePrecision('height_cm'),
  age_years: integer('age_years'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
});

export const workoutSessions = pgTable('workout_sessions', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  sport_type: text('sport_type').notNull().default('strength'),
  date: text('date').notNull(),
  start_time: text('start_time'),
  end_time: text('end_time'),
  duration_minutes: integer('duration_minutes').default(45),
  duration_seconds: doublePrecision('duration_seconds'),
  duration_centiseconds: integer('duration_centiseconds'),
  formatted_duration: text('formatted_duration'),
  total_volume_kg: doublePrecision('total_volume_kg').default(0),
  distance_km: doublePrecision('distance_km').default(0),
  distance_meters: doublePrecision('distance_meters'),
  distance_cm: doublePrecision('distance_cm'),
  formatted_distance: text('formatted_distance'),
  calories: doublePrecision('calories').default(0),
  avg_speed_kmh: doublePrecision('avg_speed_kmh'),
  max_speed_kmh: doublePrecision('max_speed_kmh'),
  avg_pace: text('avg_pace'),
  avg_heart_rate: integer('avg_heart_rate'),
  max_heart_rate: integer('max_heart_rate'),
  vo2_max: doublePrecision('vo2_max'),
  elevation_gain_m: doublePrecision('elevation_gain_m'),
  elevation_loss_m: doublePrecision('elevation_loss_m'),
  step_count: integer('step_count'),
  cadence_spm: integer('cadence_spm'),
  sweat_loss_ml: integer('sweat_loss_ml'),
  swim_pool_length_m: integer('swim_pool_length_m'),
  swim_total_lengths: integer('swim_total_lengths'),
  swim_stroke_count: integer('swim_stroke_count'),
  swim_avg_swolf: integer('swim_avg_swolf'),
  swim_best_swolf: integer('swim_best_swolf'),
  swim_style: text('swim_style'),
  heart_rate_zones: text('heart_rate_zones'),
  splits_data: text('splits_data'),
  running_dynamics: text('running_dynamics'),
  source: text('source').default('manual'),
  external_id: text('external_id'),
  map_polyline: text('map_polyline'),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_workout_sessions_user_id').on(table.user_id),
  index('idx_workout_sessions_date').on(table.date)
]);

export const workoutExerciseLogs = pgTable('workout_exercise_logs', {
  id: text('id').primaryKey(),
  workout_id: text('workout_id').notNull().references(() => workoutSessions.id, { onDelete: 'cascade' }),
  exercise_name: text('exercise_name').notNull(),
  category: text('category').notNull().default('gogus'),
  equipment: text('equipment').notNull().default('dumbbell'),
  sets_data: text('sets_data').notNull(),
  max_weight_kg: doublePrecision('max_weight_kg').default(0),
  total_reps: integer('total_reps').default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_workout_exercise_logs_workout_id').on(table.workout_id)
]);

// ==========================================
// 🗂️ FAZ 6: DİJİTAL KASA & EVRAK YÖNETİMİ
// ==========================================

export const digitalVaultItems = pgTable('digital_vault_items', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  type: text('type').notNull(),
  owner: text('owner').default('Kullanıcı'),
  issuer: text('issuer'),
  issue_date: text('issue_date'),
  expiry_date: text('expiry_date'),
  remind_days_before: integer('remind_days_before').default(30),
  document_number: text('document_number'),
  document_image_url: text('document_image_url'),
  notes: text('notes'),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_digital_vault_family_id').on(table.family_id),
  index('idx_digital_vault_user_id').on(table.user_id)
]);

export const importantDates = pgTable('important_dates', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  person_name: text('person_name').notNull(),
  event_type: text('event_type').notNull(),
  event_date: text('event_date').notNull(),
  is_recurring: integer('is_recurring').notNull().default(1),
  remind_days_before: integer('remind_days_before').default(7),
  gift_ideas: text('gift_ideas'),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_important_dates_family_id').on(table.family_id)
]);

export const petRecords = pgTable('pet_records', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  species: text('species').notNull(),
  breed: text('breed'),
  birth_date: text('birth_date'),
  chip_no: text('chip_no'),
  vaccinations: text('vaccinations'),
  vet_name: text('vet_name'),
  vet_phone: text('vet_phone'),
  vet_next_date: text('vet_next_date'),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_pet_records_family_id').on(table.family_id)
]);

// ==========================================
// 💊 FAZ 6: WELLNESS — TAKVİYE, UYKU & RUH HALİ
// ==========================================

export const supplementRoutines = pgTable('supplement_routines', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  dose: text('dose').notNull(),
  timing: text('timing').notNull(),
  frequency_type: text('frequency_type').notNull().default('daily'),
  interval_days: integer('interval_days').notNull().default(1),
  is_taken_today: integer('is_taken_today').notNull().default(0),
  streak_days: integer('streak_days').notNull().default(0),
  remaining_pills: integer('remaining_pills'),
  total_pills: integer('total_pills'),
  last_taken_date: text('last_taken_date'),
  notes: text('notes'),
  is_active: integer('is_active').notNull().default(1),
  form_type: text('form_type').default('capsule'),
  unit: text('unit').default('kapsül'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_supplement_routines_family_id').on(table.family_id),
  index('idx_supplement_routines_user_id').on(table.user_id)
]);

export const supplementIntakeLogs = pgTable('supplement_intake_logs', {
  id: text('id').primaryKey(),
  supplement_id: text('supplement_id').notNull().references(() => supplementRoutines.id, { onDelete: 'cascade' }),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  supplement_name: text('supplement_name').notNull(),
  dose: text('dose'),
  timing: text('timing'),
  date: text('date').notNull(),
  taken_at: text('taken_at').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_supplement_logs_supplement_id').on(table.supplement_id),
  index('idx_supplement_logs_user_id').on(table.user_id)
]);

export const sleepLogs = pgTable('sleep_logs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  bedtime: text('bedtime').notNull(),
  wake_time: text('wake_time').notNull(),
  duration_hours: doublePrecision('duration_hours').notNull(),
  quality_rating: integer('quality_rating').notNull().default(3),
  notes: text('notes'),
  date: text('date').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_sleep_logs_family_id').on(table.family_id),
  index('idx_sleep_logs_user_id').on(table.user_id)
]);

export const moodLogs = pgTable('mood_logs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  mood_emoji: text('mood_emoji').notNull(),
  mood_score: integer('mood_score').notNull(),
  energy_level: integer('energy_level').default(3),
  stress_level: integer('stress_level').default(2),
  note: text('note'),
  date: text('date').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_mood_logs_family_id').on(table.family_id),
  index('idx_mood_logs_user_id').on(table.user_id)
]);

export const waterIntakeLogs = pgTable('water_intake_logs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  date: text('date').notNull(),
  amount_ml: integer('amount_ml').notNull().default(0),
  goal_ml: integer('goal_ml').notNull().default(2500),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_water_intake_logs_family_id').on(table.family_id),
  index('idx_water_intake_logs_user_id').on(table.user_id)
]);

export const biometrics = pgTable('biometrics', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  weight_kg: doublePrecision('weight_kg'),
  waist_cm: doublePrecision('waist_cm'),
  body_fat_percent: doublePrecision('body_fat_percent'),
  blood_pressure_sys: integer('blood_pressure_sys'),
  blood_pressure_dia: integer('blood_pressure_dia'),
  resting_heart_rate: integer('resting_heart_rate'),
  date: text('date').notNull(),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_biometrics_family_id').on(table.family_id),
  index('idx_biometrics_user_id').on(table.user_id)
]);

export const smartScaleLogs = pgTable('smart_scale_logs', {
  id: text('id').primaryKey(),
  member_id: text('member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  measurement_date: text('measurement_date').notNull(),
  weight_kg: doublePrecision('weight_kg').notNull(),
  bmi: doublePrecision('bmi'),
  body_fat_percent: doublePrecision('body_fat_percent'),
  body_fat_mass_kg: doublePrecision('body_fat_mass_kg'),
  skeletal_muscle_percent: doublePrecision('skeletal_muscle_percent'),
  skeletal_muscle_mass_kg: doublePrecision('skeletal_muscle_mass_kg'),
  muscle_percent: doublePrecision('muscle_percent'),
  muscle_mass_kg: doublePrecision('muscle_mass_kg'),
  water_percent: doublePrecision('water_percent'),
  water_mass_kg: doublePrecision('water_mass_kg'),
  visceral_fat_rating: doublePrecision('visceral_fat_rating'),
  bone_mass_kg: doublePrecision('bone_mass_kg'),
  bmr_calories: doublePrecision('bmr_calories'),
  protein_percent: doublePrecision('protein_percent'),
  obesity_degree_percent: doublePrecision('obesity_degree_percent'),
  metabolic_age: doublePrecision('metabolic_age'),
  fat_free_mass_kg: doublePrecision('fat_free_mass_kg'),
  actual_age: integer('actual_age'),
  height_cm: integer('height_cm'),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_smart_scale_logs_family_id').on(table.family_id),
  index('idx_smart_scale_logs_user_id').on(table.user_id)
]);

// ==========================================
// 🛒 FAZ 6: AKILLI MARKET LİSTESİ
// ==========================================

export const shoppingListItems = pgTable('shopping_list_items', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  quantity: text('quantity').notNull().default('1'),
  unit: text('unit').default('adet'),
  category: text('category').default('Market'),
  is_checked: integer('is_checked').notNull().default(0),
  source: text('source').default('manual'),
  source_ref: text('source_ref'),
  estimated_price: doublePrecision('estimated_price').default(0),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' })
}, (table) => [
  index('idx_shopping_list_family_id').on(table.family_id),
  index('idx_shopping_list_user_id').on(table.user_id)
]);

// ==========================================
// ⚙️ FAZ 13: SİSTEM & TELEGRAM AYARLARI
// ==========================================

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updated_at: text('updated_at').notNull()
});

// ==========================================
// 🧾 FAZ 16: PERİYODİK FATURA & ABONELİK TAKVİMİ
// ==========================================

export const recurringBills = pgTable('recurring_bills', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull().default('utility'),
  billing_day: integer('billing_day'),
  due_day: integer('due_day').notNull(),
  period: text('period').notNull().default('monthly'),
  due_month: integer('due_month'),
  amount: doublePrecision('amount').notNull().default(0),
  amount_type: text('amount_type').notNull().default('fixed'),
  is_auto_pay: integer('is_auto_pay').default(0),
  auto_pay_wallet_id: text('auto_pay_wallet_id').references(() => walletsAccounts.id, { onDelete: 'set null' }),
  category_id: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
  last_paid_month: text('last_paid_month'),
  last_paid_date: text('last_paid_date'),
  status: text('status').notNull().default('active'),
  notes: text('notes'),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_recurring_bills_family_id').on(table.family_id),
  index('idx_recurring_bills_user_id').on(table.user_id)
]);

// ==========================================
// 🎯 FAZ 17: GÖREVLER & ODAK MOTORU (TO-DO & MIT)
// ==========================================

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('pending'),
  priority: text('priority').notNull().default('medium'),
  pillar: text('pillar').notNull().default('general'),
  is_mit: integer('is_mit').notNull().default(0),
  start_date: text('start_date'),
  due_date: text('due_date'),
  due_time: text('due_time'),
  recurrence: text('recurrence').notNull().default('none'),
  recurrence_rule_json: text('recurrence_rule_json'),
  recurrence_end_date: text('recurrence_end_date'),
  recurrence_limit: integer('recurrence_limit'),
  recurrence_count: integer('recurrence_count').notNull().default(1),
  subtasks_json: text('subtasks_json').default('[]'),
  linked_habit_id: text('linked_habit_id').references(() => habits.id, { onDelete: 'set null' }),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  assigned_member_id: text('assigned_member_id').references(() => familyMembers.id, { onDelete: 'set null' }),
  source_module: text('source_module').default('manual'),
  source_ref_id: text('source_ref_id'),
  completed_at: text('completed_at'),
  focus_started_at: text('focus_started_at'),
  focus_planned_minutes: integer('focus_planned_minutes').default(25),
  focus_logged_minutes: integer('focus_logged_minutes').notNull().default(0),
  user_id: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_tasks_user_id').on(table.user_id),
  index('idx_tasks_family_id').on(table.family_id),
  index('idx_tasks_due_date').on(table.due_date),
  index('idx_tasks_status').on(table.status),
  index('idx_tasks_linked_habit_id').on(table.linked_habit_id)
]);

// ==========================================
// 🔁 FAZ 18: ESNEK ALIŞKANLIK & RUTİN MOTORU (HABIT OS)
// ==========================================

export const habits = pgTable('habits', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').default(''),
  category: text('category').notNull().default('Sağlık & Beden'),
  color: text('color').notNull().default('#10B981'),
  icon: text('icon').notNull().default('check'),
  target_type: text('target_type').notNull().default('boolean'),
  target_value: doublePrecision('target_value').notNull().default(1),
  unit_label: text('unit_label').notNull().default('kez'),
  frequency_type: text('frequency_type').notNull().default('daily'),
  frequency_days_json: text('frequency_days_json').default('[]'),
  weekly_target_count: integer('weekly_target_count').notNull().default(7),
  time_of_day: text('time_of_day').notNull().default('all_day'),
  linked_module: text('linked_module'),
  is_archived: integer('is_archived').notNull().default(0),
  sort_order: integer('sort_order').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_habits_user_id').on(table.user_id)
]);

export const habitLogs = pgTable('habit_logs', {
  id: text('id').primaryKey(),
  habit_id: text('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  date: text('date').notNull(),
  value: doublePrecision('value').notNull().default(1),
  is_completed: integer('is_completed').notNull().default(0),
  note: text('note'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_habit_logs_habit_date').on(table.habit_id, table.date),
  index('idx_habit_logs_user_date').on(table.user_id, table.date)
]);

// ==========================================
// 📝 FAZ 18: İKİNCİ BEYİN & MARKDOWN NOTLAR (NOTES OS)
// ==========================================

export const noteFolders = pgTable('note_folders', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon').notNull().default('📁'),
  color: text('color').notNull().default('#6366F1'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_note_folders_user_id').on(table.user_id)
]);

export const notes = pgTable('notes', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  folder_id: text('folder_id').references(() => noteFolders.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  tags_json: text('tags_json').notNull().default('[]'),
  is_pinned: integer('is_pinned').notNull().default(0),
  is_archived: integer('is_archived').notNull().default(0),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  linked_book_id: text('linked_book_id').references(() => books.id, { onDelete: 'set null' }),
  linked_task_id: text('linked_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  linked_sinking_fund_id: text('linked_sinking_fund_id').references(() => sinkingFunds.id, { onDelete: 'set null' }),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_notes_user_id').on(table.user_id),
  index('idx_notes_family_id').on(table.family_id),
  index('idx_notes_folder_id').on(table.folder_id)
]);

// ==========================================
// 🏋️🔖 FAZ 18: ANTRENMAN RUTİN ŞABLONLARI & KİTAP AYRAÇLARI
// ==========================================

export const workoutRoutines = pgTable('workout_routines', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  sport_type: text('sport_type').notNull().default('strength'),
  exercises_json: text('exercises_json').notNull().default('[]'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_workout_routines_user_id').on(table.user_id)
]);

export const bookBookmarks = pgTable('book_bookmarks', {
  id: text('id').primaryKey(),
  book_id: text('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  page_number: integer('page_number').notNull(),
  title: text('title').notNull(),
  note: text('note'),
  color: text('color').notNull().default('#F59E0B'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_book_bookmarks_book_id').on(table.book_id),
  index('idx_book_bookmarks_user_id').on(table.user_id)
]);

export const bookCovers = pgTable('book_covers', {
  id: text('id').primaryKey(),
  book_id: text('book_id').references(() => books.id, { onDelete: 'cascade' }),
  mime_type: text('mime_type').notNull().default('image/jpeg'),
  image_base64: text('image_base64').notNull(),
  byte_size: integer('byte_size').notNull().default(0),
  source_url: text('source_url'),
  is_family_shared: integer('is_family_shared').notNull().default(1),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_book_covers_book_id').on(table.book_id),
  index('idx_book_covers_user_id').on(table.user_id),
  index('idx_book_covers_family_id').on(table.family_id)
]);

// ==========================================
// 📅 FAZ 19: ZAMAN BLOKLAMA & AJANDA (TIME-BLOCKING)
// ==========================================

export const timeBlocks = pgTable('time_blocks', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category').notNull().default('deep_work'),
  date: text('date').notNull(), // YYYY-MM-DD (TR)
  start_time: text('start_time').notNull(), // HH:mm
  end_time: text('end_time').notNull(), // HH:mm
  color: text('color').notNull().default('#3B82F6'),
  is_completed: integer('is_completed').notNull().default(0),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  linked_task_id: text('linked_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  linked_book_id: text('linked_book_id').references(() => books.id, { onDelete: 'set null' }),
  linked_habit_id: text('linked_habit_id').references(() => habits.id, { onDelete: 'set null' }),
  notes: text('notes'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_time_blocks_user_date').on(table.user_id, table.date),
  index('idx_time_blocks_family_date').on(table.family_id, table.date),
  index('idx_time_blocks_linked_task_id').on(table.linked_task_id)
]);

// ==========================================
// 🎯 FAZ 19: OKR & STRATEJİK YAŞAM VİZYONU
// ==========================================

export const okrObjectives = pgTable('okr_objectives', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  family_id: text('family_id').references(() => families.id, { onDelete: 'cascade' }),
  pillar_id: text('pillar_id').notNull().default('pillar_career'),
  period: text('period').notNull().default('2026-Q4'),
  title: text('title').notNull(),
  description: text('description').default(''),
  status: text('status').notNull().default('in_progress'),
  confidence: text('confidence').notNull().default('on_track'),
  is_family_shared: integer('is_family_shared').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_okr_objectives_user_id').on(table.user_id),
  index('idx_okr_objectives_family_id').on(table.family_id)
]);

export const okrKeyResults = pgTable('okr_key_results', {
  id: text('id').primaryKey(),
  objective_id: text('objective_id').notNull().references(() => okrObjectives.id, { onDelete: 'cascade' }),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  kr_type: text('kr_type').notNull().default('numeric'),
  start_value: doublePrecision('start_value').notNull().default(0),
  target_value: doublePrecision('target_value').notNull().default(100),
  current_value: doublePrecision('current_value').notNull().default(0),
  unit: text('unit').notNull().default('adet'),
  weight: doublePrecision('weight').notNull().default(1),
  confidence: text('confidence').notNull().default('on_track'),
  linked_module: text('linked_module'),
  linked_ref_id: text('linked_ref_id'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull()
}, (table) => [
  index('idx_okr_key_results_obj_id').on(table.objective_id)
]);

export const okrCheckIns = pgTable('okr_check_ins', {
  id: text('id').primaryKey(),
  key_result_id: text('key_result_id').notNull().references(() => okrKeyResults.id, { onDelete: 'cascade' }),
  user_id: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  previous_value: doublePrecision('previous_value').notNull().default(0),
  new_value: doublePrecision('new_value').notNull().default(0),
  confidence: text('confidence').notNull().default('on_track'),
  note: text('note').default(''),
  check_in_date: text('check_in_date').notNull(),
  created_at: text('created_at').notNull()
}, (table) => [
  index('idx_okr_check_ins_kr_id').on(table.key_result_id)
]);
