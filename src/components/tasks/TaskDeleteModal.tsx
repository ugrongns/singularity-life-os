'use client';

import React from 'react';
import { Repeat, Trash2, X, SkipForward } from 'lucide-react';
import type { TaskItem } from '@/lib/tasks-engine';

export interface TaskDeleteModalProps {
  task: TaskItem | null;
  loading: boolean;
  onClose: () => void;
  onSkipOccurrence: (task: TaskItem) => void;
  onConfirmDelete: (task: TaskItem) => void;
}

export default function TaskDeleteModal({
  task,
  loading,
  onClose,
  onSkipOccurrence,
  onConfirmDelete
}: TaskDeleteModalProps) {
  if (!task) return null;

  const targetIsRoutine = Boolean(task.recurrence && task.recurrence !== 'none');
  const recurrenceLabel =
    task.recurrence === 'daily'
      ? 'Günlük'
      : task.recurrence === 'weekly'
        ? 'Haftalık'
        : 'Aylık';
  const canSkip = targetIsRoutine && task.status !== 'completed';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-task-dialog-title"
      onClick={() => {
        if (!loading) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        className="card"
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          borderColor: targetIsRoutine ? 'rgba(6, 182, 212, 0.45)' : 'var(--border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                background: targetIsRoutine ? 'rgba(6, 182, 212, 0.14)' : 'var(--rose-bg)',
                color: targetIsRoutine ? '#22D3EE' : 'var(--rose)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {targetIsRoutine ? <Repeat size={18} /> : <Trash2 size={18} />}
            </div>
            <div>
              <h3
                id="delete-task-dialog-title"
                style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}
              >
                {targetIsRoutine ? 'Rutini Kaldır veya Atla' : 'Görevi Sil'}
              </h3>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {task.title}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Kapat"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '4px'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {targetIsRoutine ? (
          <div
            style={{
              padding: '12px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(6, 182, 212, 0.08)',
              border: '1px solid rgba(6, 182, 212, 0.3)',
              fontSize: '12.5px',
              lineHeight: 1.5,
              color: 'var(--text-main)'
            }}
          >
            <strong style={{ color: '#22D3EE' }}>Dikkat:</strong> Bu bir seferlik görev değil,{' '}
            <strong>{recurrenceLabel}</strong> yinelenen bir rutindir. Kalıcı olarak silerseniz gelecekteki tüm tekrarları da durur.
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: 'var(--text-muted)' }}>
            Bu görevi silmek istediğinize emin misiniz? Sildikten sonra 8 saniye içinde geri alabilirsiniz.
          </p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
          {canSkip && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onSkipOccurrence(task)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid rgba(6, 182, 212, 0.45)',
                background: 'rgba(6, 182, 212, 0.16)',
                color: '#22D3EE',
                fontSize: '13px',
                fontWeight: 800,
                cursor: loading ? 'wait' : 'pointer'
              }}
            >
              <SkipForward size={15} />
              {loading ? 'Atlanıyor...' : 'Sadece Bu Seferi Atla (Sonraki Periyoda Geç)'}
            </button>
          )}

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="btn-secondary"
              style={{ flex: 1, padding: '10px 14px', fontSize: '13px', fontWeight: 700 }}
            >
              Vazgeç
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onConfirmDelete(task)}
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid rgba(244, 63, 94, 0.45)',
                background: 'var(--rose-bg)',
                color: 'var(--rose)',
                fontSize: '13px',
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              <Trash2 size={14} />
              {targetIsRoutine ? 'Rutini Tamamen Sil' : 'Görevi Sil'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
