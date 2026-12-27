'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  Circle,
  CheckSquare,
  Clock,
  ArrowUpRight,
  Flame,
  Sparkles,
  Plus,
} from 'lucide-react';
import { getTodayTurkeyDate } from '@/lib/date-utils';

export interface HomeTimeBlock {
  id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  category?: string | null;
  color?: string | null;
  is_completed?: number | null;
}

export interface HomeTaskItem {
  id: string;
  title: string;
  status?: string | null;
  priority?: string | null;
  due_date?: string | null;
  is_mit?: number | null;
  pillar?: string | null;
}

interface TodayScheduleBentoCardProps {
  timeBlocksData?: {
    blocks?: HomeTimeBlock[];
  } | null;
  tasksData?: {
    tasks?: HomeTaskItem[];
  } | null;
  onQuickToggleBlock?: (blockId: string) => void | Promise<void>;
  onQuickCompleteTask?: (taskId: string) => void | Promise<void>;
  onQuickAddTask?: (title: string) => void | Promise<void>;
}

function getCurrentMinutesTR(): number {
  try {
    const parts = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

function toMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export default function TodayScheduleBentoCard({
  timeBlocksData,
  tasksData,
  onQuickToggleBlock,
  onQuickCompleteTask,
  onQuickAddTask,
}: TodayScheduleBentoCardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const todayStr = getTodayTurkeyDate();
  const nowMin = getCurrentMinutesTR();

  const todayBlocks: HomeTimeBlock[] = [...(timeBlocksData?.blocks ?? [])]
    .filter((b) => b.date === todayStr)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const completedBlockCount = todayBlocks.filter((b) => b.is_completed === 1).length;

  const activeBlockId =
    todayBlocks.find((b) => {
      if (b.is_completed === 1) return false;
      const start = toMinutes(b.start_time);
      const end = toMinutes(b.end_time);
      return nowMin >= start && nowMin <= end;
    })?.id ??
    todayBlocks.find((b) => b.is_completed !== 1 && toMinutes(b.end_time) >= nowMin)?.id ??
    null;

  const rawTasks: HomeTaskItem[] = Array.isArray(tasksData?.tasks) ? tasksData.tasks : [];
  const pendingTasks = rawTasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => {
      const score = (t: HomeTaskItem) => {
        if (t.status === 'in_progress') return 0;
        if (t.is_mit === 1) return 1;
        if (t.due_date && t.due_date < todayStr) return 2;
        if (t.priority === 'urgent' || t.priority === 'high') return 3;
        return 4;
      };
      return score(a) - score(b);
    });

  const completedTaskCount = rawTasks.filter((t) => t.status === 'completed').length;

  const handleAction = async (key: string, fn?: () => void | Promise<void>) => {
    if (!fn || busyId) return;
    setBusyId(key);
    try {
      await fn();
    } finally {
      setTimeout(() => setBusyId(null), 350);
    }
  };

  return (
    <div
      className="card"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '20px 22px',
        background: 'var(--surface)',
      }}
    >
      {/* Üst Başlık & Hızlı Özet */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '11px',
              background: 'rgba(99, 102, 241, 0.12)',
              color: 'var(--indigo)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Calendar size={18} strokeWidth={2} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '10px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--text-muted)',
              }}
            >
              GÜNLÜK KOMUTA · {todayStr}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '16px',
                fontWeight: 800,
                color: 'var(--text-main)',
                letterSpacing: '-0.02em',
              }}
            >
              Bugünün Programı &amp; Görevler
            </h2>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 'var(--radius-full)',
              background: 'rgba(99, 102, 241, 0.1)',
              color: 'var(--indigo)',
            }}
          >
            {completedBlockCount}/{todayBlocks.length} Blok
          </span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 'var(--radius-full)',
              background: 'rgba(16, 185, 129, 0.1)',
              color: 'var(--emerald)',
            }}
          >
            {pendingTasks.length} Açık · {completedTaskCount} Bitti
          </span>
        </div>
      </div>

      {/* 2 Sütunlu İçerik: Sol Zaman Blokları, Sağ Görevler */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: '14px',
          flex: 1,
        }}
      >
        {/* Sol: Zaman Blokları */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: '14px',
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Clock size={13} /> Zaman Blokları
            </span>
            <Link
              href="/calendar"
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--indigo)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
            >
              Ajanda <ArrowUpRight size={12} />
            </Link>
          </div>

          {todayBlocks.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '18px 10px',
                gap: '8px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                Bugün için planlanmış saat bloğu yok
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Görevlerini ve rutinlerini takvime yerleştirerek günü netleştir.
              </div>
              <Link
                href="/calendar"
                style={{
                  marginTop: '2px',
                  fontSize: '11px',
                  fontWeight: 800,
                  color: '#FFFFFF',
                  background: 'var(--indigo)',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                }}
              >
                + Blok Planla
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {todayBlocks.slice(0, 5).map((block) => {
                const done = block.is_completed === 1;
                const isActive = block.id === activeBlockId;
                const accent = block.color || 'var(--indigo)';
                return (
                  <div
                    key={block.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: isActive ? 'rgba(99, 102, 241, 0.08)' : 'var(--surface)',
                      border: `1px solid ${isActive ? 'rgba(99, 102, 241, 0.35)' : 'var(--border)'}`,
                      borderLeft: `3px solid ${accent}`,
                      opacity: done ? 0.6 : 1,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleAction(`blk-${block.id}`, () => onQuickToggleBlock?.(block.id))}
                      disabled={busyId === `blk-${block.id}`}
                      aria-label={done ? 'Bloğu geri al' : 'Bloğu tamamla'}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: done ? 'var(--emerald)' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                    </button>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                          textDecoration: done ? 'line-through' : 'none',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {block.title}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {block.start_time} – {block.end_time}
                        {isActive && (
                          <span style={{ color: 'var(--indigo)', marginLeft: '6px', fontWeight: 800 }}>
                            • Sıradaki
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {todayBlocks.length > 5 && (
                <Link
                  href="/calendar"
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                    paddingTop: '2px',
                    textDecoration: 'none',
                  }}
                >
                  +{todayBlocks.length - 5} blok daha gör →
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Sağ: Öncelikli & Bugünün Görevleri */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: '14px',
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <CheckSquare size={13} /> Görevler &amp; MIT
            </span>
            <Link
              href="/tasks"
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--emerald)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
            >
              Tümü <ArrowUpRight size={12} />
            </Link>
          </div>

          {pendingTasks.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '18px 10px',
                gap: '8px',
              }}
            >
              <Sparkles size={18} style={{ color: 'var(--emerald)' }} />
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                Bugünkü tüm görevler tamamlandı!
              </div>
              <Link
                href="/tasks"
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: 'var(--emerald)',
                  textDecoration: 'none',
                }}
              >
                Yeni görev ekle →
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {pendingTasks.slice(0, 5).map((task) => {
                const isFocus = task.status === 'in_progress';
                const isMit = task.is_mit === 1;
                const isOverdue = Boolean(task.due_date && task.due_date < todayStr);
                return (
                  <div
                    key={task.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: isFocus
                        ? 'rgba(16, 185, 129, 0.08)'
                        : isMit
                          ? 'rgba(245, 158, 11, 0.06)'
                          : 'var(--surface)',
                      border: `1px solid ${
                        isFocus
                          ? 'rgba(16, 185, 129, 0.35)'
                          : isMit
                            ? 'rgba(245, 158, 11, 0.3)'
                            : 'var(--border)'
                      }`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleAction(`tsk-${task.id}`, () => onQuickCompleteTask?.(task.id))}
                      disabled={busyId === `tsk-${task.id}`}
                      aria-label={`"${task.title}" görevini tamamla`}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: isFocus ? 'var(--emerald)' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Circle size={16} />
                    </button>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {task.title}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '1px' }}>
                        {isFocus && (
                          <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--emerald)' }}>
                            ● ODAKTA
                          </span>
                        )}
                        {isMit && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              color: 'var(--amber)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                            }}
                          >
                            <Flame size={10} /> MIT
                          </span>
                        )}
                        {isOverdue && (
                          <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--rose)' }}>
                            Gecikmiş ({task.due_date})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {pendingTasks.length > 5 && (
                <Link
                  href="/tasks"
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                    paddingTop: '2px',
                    textDecoration: 'none',
                  }}
                >
                  +{pendingTasks.length - 5} görev daha gör →
                </Link>
              )}
            </div>
          )}

          {/* Satır İçi Hızlı Görev Ekleme */}
          {onQuickAddTask && (
            <form autoComplete="off"
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = quickTaskTitle.trim();
                if (!trimmed || addingTask) return;
                setAddingTask(true);
                try {
                  await onQuickAddTask(trimmed);
                  setQuickTaskTitle('');
                } finally {
                  setAddingTask(false);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                marginTop: 'auto',
                paddingTop: '8px',
                borderTop: '1px solid var(--border)',
              }}
            >
              <input
                type="text"
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="Bugüne hızlı görev ekle..."
                aria-label="Bugüne hızlı görev ekle"
                disabled={addingTask}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '6px 10px',
                  fontSize: '12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text-main)',
                }}
              />
              <button
                type="submit"
                disabled={addingTask || !quickTaskTitle.trim()}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  background: 'rgba(16, 185, 129, 0.14)',
                  color: 'var(--emerald)',
                  fontSize: '11px',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: addingTask || !quickTaskTitle.trim() ? 'not-allowed' : 'pointer',
                  opacity: !quickTaskTitle.trim() ? 0.6 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={13} />
                <span>Ekle</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
