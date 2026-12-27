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

export function evaluateFirstSteps(params: {
  budgetData?: any;
  tasksData?: any;
  habitsData?: any;
  libraryData?: any;
  waterData?: any;
  wellnessData?: any;
}): FirstStepItem[] {
  const accounts: any[] = Array.isArray(params.budgetData?.accounts) ? params.budgetData.accounts : [];
  const hasBalance = accounts.some((a) => Number(a?.balance) > 0 || Number(a?.balance) < 0);

  const summary = params.budgetData?.monthlySummary;
  const hasTransaction =
    Boolean(Number(summary?.totalIncome) > 0 || Number(summary?.totalExpense) > 0) ||
    (Array.isArray(params.budgetData?.transactions) && params.budgetData.transactions.length > 0);

  const tasks: any[] = Array.isArray(params.tasksData?.tasks) ? params.tasksData.tasks : [];
  const hasTask = tasks.length > 0;

  const habits: any[] = Array.isArray(params.habitsData?.habits)
    ? params.habitsData.habits
    : Array.isArray(params.habitsData)
      ? params.habitsData
      : [];
  const hasHabit = habits.length > 0;

  const books: any[] = Array.isArray(params.libraryData?.books) ? params.libraryData.books : [];
  const waterConsumed = Number(
    params.waterData?.consumed_ml ?? params.wellnessData?.todayWater?.amount_ml ?? 0
  );
  const hasLibraryOrHealth = books.length > 0 || waterConsumed > 0;

  return [
    {
      id: 'account_balance',
      label: 'İlk hesabına bakiye gir',
      href: '/budget',
      done: hasBalance,
    },
    {
      id: 'first_transaction',
      label: 'İlk gelir veya gider kaydını ekle',
      href: '/budget',
      done: hasTransaction,
    },
    {
      id: 'first_task',
      label: 'İlk görevini oluştur',
      href: '/tasks',
      done: hasTask,
    },
    {
      id: 'first_habit',
      label: 'İlk alışkanlığını tanımla',
      href: '/tasks?tab=habits',
      done: hasHabit,
    },
    {
      id: 'first_book_or_health',
      label: 'İlk kitabını veya su kaydını ekle',
      href: '/library',
      done: hasLibraryOrHealth,
    },
  ];
}
