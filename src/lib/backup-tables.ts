import * as schema from '@/db/schema';

// Düz dışa aktarmalarda hassas tabloları ve kimlik doğrulama tokenlarını hariç tut
// Bağımlılık (Foreign Key) sırasına göre sıralanmıştır
// NOT: app_settings tablosu sistem geneli hassas API anahtarları içerdiği için dışa aktarımdan çıkarılmıştır.
export const SAFE_EXPORT_TABLES = [
  { name: 'families', table: schema.families },
  { name: 'family_members', table: schema.familyMembers },
  { name: 'family_invites', table: schema.familyInvites },
  { name: 'wallets_accounts', table: schema.walletsAccounts },
  { name: 'categories', table: schema.categories },
  { name: 'sinking_funds', table: schema.sinkingFunds },
  { name: 'personal_debts_receivables', table: schema.personalDebtsReceivables },
  { name: 'recurring_bills', table: schema.recurringBills },
  { name: 'transactions', table: schema.transactions },
  { name: 'books', table: schema.books },
  { name: 'reading_sessions', table: schema.readingSessions },
  { name: 'book_quotes', table: schema.bookQuotes },
  { name: 'user_reading_profile', table: schema.userReadingProfile },
  { name: 'vehicles', table: schema.vehicles },
  { name: 'vehicle_maintenance_records', table: schema.vehicleMaintenanceRecords },
  { name: 'vehicle_fuel_logs', table: schema.vehicleFuelLogs },
  { name: 'vehicle_legal_reminders', table: schema.vehicleLegalReminders },
  { name: 'user_health_profile', table: schema.userHealthProfile },
  { name: 'nutrition_meals', table: schema.nutritionMeals },
  { name: 'nutrition_meal_items', table: schema.nutritionMealItems },
  { name: 'diet_meal_options', table: schema.dietMealOptions },
  { name: 'packaged_food_scans', table: schema.packagedFoodScans },
  { name: 'food_nutrient_profiles', table: schema.foodNutrientProfiles },
  { name: 'fasting_sessions', table: schema.fastingSessions },
  { name: 'water_intake_logs', table: schema.waterIntakeLogs },
  { name: 'supplement_routines', table: schema.supplementRoutines },
  { name: 'supplement_intake_logs', table: schema.supplementIntakeLogs },
  { name: 'sleep_logs', table: schema.sleepLogs },
  { name: 'mood_logs', table: schema.moodLogs },
  { name: 'biometrics', table: schema.biometrics },
  { name: 'smart_scale_logs', table: schema.smartScaleLogs },
  { name: 'workout_sessions', table: schema.workoutSessions },
  { name: 'workout_exercise_logs', table: schema.workoutExerciseLogs },
  { name: 'digital_vault_items', table: schema.digitalVaultItems },
  { name: 'important_dates', table: schema.importantDates },
  { name: 'pet_records', table: schema.petRecords },
  { name: 'home_appliances', table: schema.homeAppliances },
  { name: 'home_maintenance_records', table: schema.homeMaintenanceRecords },
  { name: 'shopping_list_items', table: schema.shoppingListItems },
  { name: 'tasks', table: schema.tasks },
  { name: 'habits', table: schema.habits },
  { name: 'habit_logs', table: schema.habitLogs },
  { name: 'note_folders', table: schema.noteFolders },
  { name: 'notes', table: schema.notes },
  { name: 'workout_routines', table: schema.workoutRoutines },
  { name: 'book_bookmarks', table: schema.bookBookmarks },
  { name: 'time_blocks', table: schema.timeBlocks },
  { name: 'okr_objectives', table: schema.okrObjectives },
  { name: 'okr_key_results', table: schema.okrKeyResults },
  { name: 'okr_check_ins', table: schema.okrCheckIns },
];

export interface ChildTableParentRef {
  fkColumn: string;
  parentTableName: string;
}

// Alt tabloların restore sırasında zorunlu ebeveyn sahiplik doğrulama haritası
export const CHILD_TABLE_PARENT_REFS: Record<string, ChildTableParentRef> = {
  transactions: { fkColumn: 'wallet_id', parentTableName: 'wallets_accounts' },
  vehicle_maintenance_records: { fkColumn: 'vehicle_id', parentTableName: 'vehicles' },
  vehicle_fuel_logs: { fkColumn: 'vehicle_id', parentTableName: 'vehicles' },
  vehicle_legal_reminders: { fkColumn: 'vehicle_id', parentTableName: 'vehicles' },
  nutrition_meal_items: { fkColumn: 'meal_id', parentTableName: 'nutrition_meals' },
  workout_exercise_logs: { fkColumn: 'workout_id', parentTableName: 'workout_sessions' },
  okr_key_results: { fkColumn: 'objective_id', parentTableName: 'okr_objectives' },
  okr_check_ins: { fkColumn: 'key_result_id', parentTableName: 'okr_key_results' },
  habit_logs: { fkColumn: 'habit_id', parentTableName: 'habits' },
  supplement_intake_logs: { fkColumn: 'supplement_id', parentTableName: 'supplement_routines' },
  book_quotes: { fkColumn: 'book_id', parentTableName: 'books' },
  book_bookmarks: { fkColumn: 'book_id', parentTableName: 'books' },
  reading_sessions: { fkColumn: 'book_id', parentTableName: 'books' },
};

// Opsiyonel (nullable) FK kolonlarında aile dışı referansları restore sırasında null'a çekme haritası
export const OPTIONAL_TABLE_PARENT_REFS: Record<string, ChildTableParentRef[]> = {
  transactions: [
    { fkColumn: 'category_id', parentTableName: 'categories' },
    { fkColumn: 'member_id', parentTableName: 'family_members' },
  ],
  personal_debts_receivables: [
    { fkColumn: 'connected_wallet_id', parentTableName: 'wallets_accounts' },
  ],
  recurring_bills: [
    { fkColumn: 'auto_pay_wallet_id', parentTableName: 'wallets_accounts' },
    { fkColumn: 'category_id', parentTableName: 'categories' },
  ],
  tasks: [
    { fkColumn: 'linked_habit_id', parentTableName: 'habits' },
    { fkColumn: 'assigned_member_id', parentTableName: 'family_members' },
  ],
  notes: [
    { fkColumn: 'folder_id', parentTableName: 'note_folders' },
    { fkColumn: 'linked_book_id', parentTableName: 'books' },
    { fkColumn: 'linked_task_id', parentTableName: 'tasks' },
    { fkColumn: 'linked_sinking_fund_id', parentTableName: 'sinking_funds' },
  ],
  time_blocks: [
    { fkColumn: 'linked_task_id', parentTableName: 'tasks' },
    { fkColumn: 'linked_book_id', parentTableName: 'books' },
    { fkColumn: 'linked_habit_id', parentTableName: 'habits' },
  ],
  user_reading_profile: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  nutrition_meals: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  fasting_sessions: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  packaged_food_scans: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  user_health_profile: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  workout_sessions: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  supplement_routines: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  sleep_logs: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  mood_logs: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  water_intake_logs: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  biometrics: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
  smart_scale_logs: [{ fkColumn: 'member_id', parentTableName: 'family_members' }],
};
