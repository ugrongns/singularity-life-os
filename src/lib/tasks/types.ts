export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskPillar = 'general' | 'finance' | 'health' | 'wellness' | 'mind' | 'vehicle_home' | 'work' | 'family';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskRecurrence =
  | 'none'
  | 'daily'
  | 'interval_days'
  | 'weekdays'
  | 'weekends'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly';

export interface TaskRecurrenceRule {
  interval?: number;
  days_of_week?: number[]; // ISO 1 (Pzt) .. 7 (Paz)
  monthly_mode?: 'day_of_month' | 'last_day' | 'nth_weekday';
  day_of_month?: number; // 1..31
  nth_week?: 1 | 2 | 3 | 4 | -1; // -1 = Son
  weekday?: number; // ISO 1..7
}

export interface TaskScheduledTimeBlock {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
}

export interface Subtask {
  id: string;
  title: string;
  is_completed: boolean;
  linked_habit_id?: string | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  pillar: TaskPillar;
  is_mit: number; // 0 or 1
  start_date?: string | null; // YYYY-MM-DD
  due_date?: string | null; // YYYY-MM-DD
  due_time?: string | null; // HH:mm
  recurrence: TaskRecurrence;
  recurrence_rule_json?: string | null;
  recurrence_end_date?: string | null; // YYYY-MM-DD
  recurrence_limit?: number | null;
  recurrence_count?: number;
  scheduled_time_block?: TaskScheduledTimeBlock | null;
  subtasks_json?: string | null;
  subtasks?: Subtask[];
  subtasks_progress?: { total: number; completed: number; percent: number };
  linked_habit_id?: string | null;
  is_family_shared: number; // 0 or 1
  assigned_member_id?: string | null;
  assigned_member_name?: string | null;
  assigned_member_avatar?: string | null;
  source_module?: string | null;
  source_ref_id?: string | null;
  completed_at?: string | null;
  focus_started_at?: string | null;
  focus_planned_minutes?: number | null;
  focus_logged_minutes?: number | null;
  user_id?: string | null;
  family_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrossModuleAction {
  id: string;
  title: string;
  subtitle: string;
  pillar: TaskPillar;
  priority: TaskPriority;
  due_date: string;
  source_module: 'finance' | 'vehicle' | 'home' | 'vault';
  source_ref_id: string;
  action_url: string;
  is_family_shared?: number;
}

export const PILLAR_CONFIGS: Record<TaskPillar, { label: string; icon: string; color: string; bg: string }> = {
  finance: { label: 'Finans', icon: '💰', color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)' },
  health: { label: 'Sağlık', icon: '🩺', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)' },
  wellness: { label: 'Wellness', icon: '✨', color: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.12)' },
  mind: { label: 'Zihin', icon: '📚', color: '#3B82F6', bg: 'rgba(59, 130, 246, 0.12)' },
  vehicle_home: { label: 'Araç & Ev', icon: '🚗', color: '#06B6D4', bg: 'rgba(6, 182, 212, 0.12)' },
  work: { label: 'İş & Proje', icon: '💼', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)' },
  family: { label: 'Aile & Yaşam', icon: '🏠', color: '#EC4899', bg: 'rgba(236, 72, 153, 0.12)' },
  general: { label: 'Genel', icon: '🎯', color: '#6B7280', bg: 'rgba(107, 114, 128, 0.12)' },
};

export const PRIORITY_CONFIGS: Record<TaskPriority, { label: string; color: string; bg: string; badge: string }> = {
  critical: { label: 'Kritik', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.15)', badge: '🔴' },
  high: { label: 'Yüksek', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)', badge: '🟡' },
  medium: { label: 'Orta', color: '#3B82F6', bg: 'rgba(59, 130, 246, 0.15)', badge: '🔵' },
  low: { label: 'Düşük', color: '#6B7280', bg: 'rgba(107, 114, 128, 0.15)', badge: '⚪' },
};


export type TaskScopeFilterType = 'all' | 'personal' | 'family';

export const PRIORITY_SORT_WEIGHT: Record<TaskPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};


export const ALLOWED_FOCUS_DURATIONS = [15, 25, 50] as const;
export const TASK_DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const;


export interface VirtualRecurrenceItem {
  id: string;
  sourceTaskId: string;
  title: string;
  pillar: TaskPillar;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  recurrence_rule_json?: string | null;
  due_date: string;
  due_time?: string | null;
  is_mit: number;
}

export interface TaskCalendarDay {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  totalTasks: number;
  pendingCount: number;
  completedCount: number;
  mitCount: number;
  overdueCount: number;
  bridgeActions: CrossModuleAction[];
  virtualRecurrences: VirtualRecurrenceItem[];
}

