export interface FirstStepItem {
  id: string;
  label: string;
  href: string;
  done: boolean;
}

export function getFirstStepsDismissedKey(userId?: string | null): string {
  const safeUser = (userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '');
  return `singularity_first_steps_dismissed_v1_${safeUser}`;
}

export interface FirstStepsInput {
  budgetData?: {
    accounts?: Array<{ balance?: number | string | null }>;
    monthlySummary?: { totalIncome?: number | string | null; totalExpense?: number | string | null };
    transactions?: unknown[];
  } | null;
  tasksData?: { tasks?: unknown[] } | null;
  habitsData?: { habits?: unknown[] } | unknown[] | null;
  libraryData?: { books?: unknown[] } | null;
  waterData?: { consumed_ml?: number | string | null } | null;
  wellnessData?: { todayWater?: { amount_ml?: number | string | null } | null } | null;
  /** Seçici composite'te aktif olan modüller verilirse, kapalı modüllerin adımları yanlışlıkla "eksik" gösterilmez */
  enabledModules?: ReadonlySet<string>;
}

export function evaluateFirstSteps(params: FirstStepsInput): FirstStepItem[] {
  const accounts = Array.isArray(params.budgetData?.accounts) ? params.budgetData.accounts : [];
  const hasBalance = accounts.some((a) => Number(a?.balance) > 0 || Number(a?.balance) < 0);

  const summary = params.budgetData?.monthlySummary;
  const hasTransaction =
    Boolean(Number(summary?.totalIncome) > 0 || Number(summary?.totalExpense) > 0) ||
    (Array.isArray(params.budgetData?.transactions) && params.budgetData.transactions.length > 0);

  const tasks = Array.isArray(params.tasksData?.tasks) ? params.tasksData.tasks : [];
  const hasTask = tasks.length > 0;

  const habits = Array.isArray(params.habitsData)
    ? params.habitsData
    : Array.isArray(params.habitsData?.habits)
      ? params.habitsData.habits
      : [];
  const hasHabit = habits.length > 0;

  const books = Array.isArray(params.libraryData?.books) ? params.libraryData.books : [];
  const waterConsumed = Number(
    params.waterData?.consumed_ml ?? params.wellnessData?.todayWater?.amount_ml ?? 0
  );
  const hasLibraryOrHealth = books.length > 0 || waterConsumed > 0;

  const allSteps: Array<FirstStepItem & { visible: boolean }> = [
    {
      id: 'account_balance',
      label: 'İlk hesabına bakiye gir',
      href: '/budget',
      done: hasBalance,
      visible: !params.enabledModules || params.enabledModules.has('budget'),
    },
    {
      id: 'first_transaction',
      label: 'İlk gelir veya gider kaydını ekle',
      href: '/budget',
      done: hasTransaction,
      visible: !params.enabledModules || params.enabledModules.has('budget'),
    },
    {
      id: 'first_task',
      label: 'İlk görevini oluştur',
      href: '/tasks',
      done: hasTask,
      visible: !params.enabledModules || params.enabledModules.has('tasks'),
    },
    {
      id: 'first_habit',
      label: 'İlk alışkanlığını tanımla',
      href: '/tasks?tab=habits',
      done: hasHabit,
      visible: !params.enabledModules || params.enabledModules.has('habits'),
    },
    {
      id: 'first_book_or_health',
      label: 'İlk kitabını veya su kaydını ekle',
      href: '/library',
      done: hasLibraryOrHealth,
      visible:
        !params.enabledModules ||
        params.enabledModules.has('library') ||
        params.enabledModules.has('water') ||
        params.enabledModules.has('wellness'),
    },
  ];

  return allSteps
    .filter((step) => step.visible)
    .map(({ visible: _visible, ...item }) => item);
}
