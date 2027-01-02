'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Pill, Repeat, Check, ArrowUpRight } from 'lucide-react';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { isHabitScheduledOnDate } from '@/lib/habits-engine';

type ScheduledHabit = Parameters<typeof isHabitScheduledOnDate>[0] & {
  id: string;
  title?: string;
  icon?: string;
  color?: string;
  is_archived?: number | boolean;
  target_type?: string;
  target_value?: number | string;
  unit?: string;
};

interface HabitLogItem {
  is_completed?: number | boolean;
  value?: number | string;
}

interface WellnessHabitsWidgetCardProps {
  wellnessData?: {
    supplements?: { total?: number; taken?: number };
  } | null;
  habitsData?: {
    habits?: ScheduledHabit[];
    selectedDateLogs?: Record<string, HabitLogItem>;
  } | null;
  onQuickTakeSupplements: () => Promise<void> | void;
  onQuickToggleHabit: (habit: ScheduledHabit) => Promise<void> | void;
}

export default function WellnessHabitsWidgetCard({
  wellnessData,
  habitsData,
  onQuickTakeSupplements,
  onQuickToggleHabit
}: WellnessHabitsWidgetCardProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const todayStr = getTodayTurkeyDate();

  const suppTotal = Number(wellnessData?.supplements?.total || 0);
  const suppTaken = Number(wellnessData?.supplements?.taken || 0);
  const suppRemaining = Math.max(0, suppTotal - suppTaken);

  const rawHabits = Array.isArray(habitsData?.habits) ? habitsData.habits : [];
  const activeHabits = rawHabits.filter((h) => !h.is_archived && isHabitScheduledOnDate(h, todayStr));
  const logsMap = habitsData?.selectedDateLogs || {};

  const isHabitDone = (h: ScheduledHabit) => {
    const log = logsMap[h.id];
    const targetVal = Number(h.target_value || 1);
    return Boolean(log && (log.is_completed === 1 || Number(log.value || 0) >= targetVal));
  };
  const doneHabits = activeHabits.filter(isHabitDone).length;

  const runAction = async (key: string, fn: () => Promise<void> | void) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setTimeout(() => setBusyKey(null), 350);
    }
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-emerald">
            <Pill size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Takviye &amp; Alışkanlıklar
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Günlük rutin tamamlama merkezi
            </div>
          </div>
        </div>
        <Link
          href="/health?tab=wellness"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: 'var(--emerald)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Rutin</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {/* Takviye Satırı */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: '10px',
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap'
        }}
      >
        <div>
          <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
            💊 Günlük Takviyeler ({suppTaken}/{suppTotal})
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            {suppTotal === 0
              ? 'Henüz günlük takviye eklenmedi'
              : suppRemaining === 0
                ? 'Bugünün tüm takviyeleri tamamlandı'
                : `${suppRemaining} takviye bekliyor`}
          </div>
        </div>
        {suppRemaining > 0 && (
          <button
            type="button"
            disabled={busyKey === 'supp-all'}
            onClick={() => void runAction('supp-all', onQuickTakeSupplements)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '5px 10px',
              borderRadius: '7px',
              border: 'none',
              background: 'var(--primary)',
              color: 'var(--primary-contrast)',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: 'none'
            }}
          >
            <Check size={12} />
            <span>Tümünü Al</span>
          </button>
        )}
      </div>

      {/* Bugünün Alışkanlıkları */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            <Repeat size={12} />
            <span>Alışkanlıklar ({doneHabits}/{activeHabits.length})</span>
          </span>
          <Link href="/tasks?tab=habits" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--indigo)', textDecoration: 'none' }}>
            Tümü →
          </Link>
        </div>

        {activeHabits.length === 0 ? (
          <div style={{ padding: '14px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
            Bugün için planlı alışkanlık bulunmuyor.
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {activeHabits.slice(0, 10).map((habit) => {
              const done = isHabitDone(habit);
              const log = logsMap[habit.id];
              const isQuant = habit.target_type === 'numeric' || habit.target_type === 'timer';
              const currVal = Number(log?.value || 0);
              const targetVal = Number(habit.target_value || 1);

              return (
                <button
                  key={habit.id}
                  type="button"
                  disabled={busyKey === `habit-${habit.id}`}
                  onClick={() => void runAction(`habit-${habit.id}`, () => onQuickToggleHabit(habit))}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '6px 10px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${done ? 'color-mix(in oklab, var(--emerald) 35%, transparent)' : 'var(--border)'}`,
                    background: done ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                    color: done ? 'var(--emerald)' : 'var(--text-main)'
                  }}
                >
                  <span>{done ? '✓' : isQuant ? '+' : '○'}</span>
                  <span>{habit.title}</span>
                  {isQuant && (
                    <span className="tabular-nums" style={{ fontSize: '10px', opacity: 0.8 }}>
                      {currVal}/{targetVal}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
