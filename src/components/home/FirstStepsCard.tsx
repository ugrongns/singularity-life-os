'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, X } from 'lucide-react';
import {
  evaluateFirstSteps,
  getFirstStepsDismissedKey,
  type FirstStepItem,
} from '@/lib/first-steps';

export type { FirstStepItem };

type FirstStepsEvaluationInput = Parameters<typeof evaluateFirstSteps>[0];

export interface FirstStepsCardProps {
  userId?: string | null;
  budgetData?: FirstStepsEvaluationInput['budgetData'];
  tasksData?: FirstStepsEvaluationInput['tasksData'];
  habitsData?: FirstStepsEvaluationInput['habitsData'];
  libraryData?: FirstStepsEvaluationInput['libraryData'];
  waterData?: FirstStepsEvaluationInput['waterData'];
  wellnessData?: FirstStepsEvaluationInput['wellnessData'];
  enabledModules?: ReadonlySet<string>;
}

export default function FirstStepsCard({
  userId,
  budgetData,
  tasksData,
  habitsData,
  libraryData,
  waterData,
  wellnessData,
  enabledModules,
}: FirstStepsCardProps) {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      const key = getFirstStepsDismissedKey(userId);
      setDismissed(window.localStorage.getItem(key) === '1');
    } catch {
      setDismissed(false);
    }
  }, [userId]);

  const steps = evaluateFirstSteps({
    budgetData,
    tasksData,
    habitsData,
    libraryData,
    waterData,
    wellnessData,
    enabledModules,
  });
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = steps.length === 0 || doneCount === steps.length;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(getFirstStepsDismissedKey(userId), '1');
    } catch {
      // localStorage erişilemiyorsa yalnızca oturum içinde gizle
    }
  };

  if (dismissed || allDone) return null;

  const progressPercent = Math.round((doneCount / steps.length) * 100);

  return (
    <section
      className="card"
      aria-label="İlk 5 Adım Kurulum Rehberi"
      style={{
        marginBottom: '12px',
        padding: '14px 16px',
        border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
        background: 'var(--surface)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          marginBottom: '10px',
        }}
      >
        <div>
          <div style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--text-main)' }}>
            🚀 İlk 5 Adım ({doneCount}/{steps.length})
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Hızlıca başlamak için adımları tamamlayın veya isterseniz atlayın.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={handleDismiss}
            className="btn-subtle"
            style={{
              padding: '5px 10px',
              fontSize: '11.5px',
              fontWeight: 700,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
          >
            Atla / Daha Sonra
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Kurulum rehberini kapat"
            title="Kapat"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* İlerleme Çubuğu */}
      <div
        style={{
          height: '6px',
          width: '100%',
          borderRadius: '999px',
          background: 'var(--border)',
          overflow: 'hidden',
          marginBottom: '10px',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPercent}%`,
            background: 'var(--emerald)',
            borderRadius: '999px',
            transition: 'width 0.25s ease',
          }}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '8px',
        }}
      >
        {steps.map((step) => (
          <Link
            key={step.id}
            href={step.href}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: 'var(--radius-md)',
              border: step.done ? '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)' : '1px solid var(--border)',
              background: step.done ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
              color: step.done ? 'var(--emerald)' : 'var(--text-main)',
              textDecoration: 'none',
              fontSize: '12px',
              fontWeight: step.done ? 700 : 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
              {step.done ? (
                <CheckCircle2 size={15} color="var(--emerald)" style={{ flexShrink: 0 }} />
              ) : (
                <Circle size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              )}
              <span
                style={{
                  textDecoration: step.done ? 'line-through' : 'none',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {step.label}
              </span>
            </span>
            {!step.done && <ArrowRight size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />}
          </Link>
        ))}
      </div>
    </section>
  );
}
