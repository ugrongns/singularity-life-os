'use client';

import React, { useState } from 'react';
import { Sparkles, X, Check, ArrowUpRight, Tag, Link2, Loader2, ShieldCheck } from 'lucide-react';
import type { NoteAnalysisResult } from '@/lib/notes-ai-utils';

interface NoteAiAnalysisReviewPanelProps {
  analysis: NoteAnalysisResult;
  modelName?: string | null;
  sendingTasks?: boolean;
  onApplyToNote: (approved: {
    summary: string | null;
    actionItemsForNote: string[];
    tags: string[];
    relatedNoteTitles: string[];
  }) => void;
  onPromoteApprovedTasks: (taskTitles: string[]) => Promise<void>;
  onClose: () => void;
}

export default function NoteAiAnalysisReviewPanel({
  analysis,
  modelName,
  sendingTasks = false,
  onApplyToNote,
  onPromoteApprovedTasks,
  onClose
}: NoteAiAnalysisReviewPanelProps) {
  const [includeSummary, setIncludeSummary] = useState(Boolean(analysis.summary));
  const [editedSummary, setEditedSummary] = useState(analysis.summary || '');

  const [actionDrafts, setActionDrafts] = useState<Array<{ text: string; selected: boolean }>>(() =>
    analysis.actionItems.map(item => ({ text: item, selected: true }))
  );
  const [selectedTags, setSelectedTags] = useState<Set<string>>(() => new Set(analysis.suggestedTags));
  const [selectedRelated, setSelectedRelated] = useState<Set<string>>(
    () => new Set(analysis.relatedNotes.map(r => r.noteId))
  );

  const selectedActionTexts = actionDrafts
    .filter(a => a.selected && a.text.trim().length > 0)
    .map(a => a.text.trim());

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const toggleRelated = (noteId: string) => {
    setSelectedRelated(prev => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const handleApply = () => {
    const approvedRelatedTitles = analysis.relatedNotes
      .filter(r => selectedRelated.has(r.noteId))
      .map(r => r.title);

    onApplyToNote({
      summary: includeSummary && editedSummary.trim() ? editedSummary.trim() : null,
      actionItemsForNote: selectedActionTexts,
      tags: Array.from(selectedTags),
      relatedNoteTitles: approvedRelatedTitles
    });
  };

  const hasAnythingSelected =
    (includeSummary && editedSummary.trim().length > 0) ||
    selectedActionTexts.length > 0 ||
    selectedTags.size > 0 ||
    selectedRelated.size > 0;

  return (
    <div
      role="region"
      aria-label="AI Analiz Onay Paneli"
      style={{
        padding: '12px',
        borderRadius: '10px',
        border: '1px solid var(--border)',
        background: 'var(--surface-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Sparkles size={15} style={{ color: 'var(--indigo)' }} />
          <span style={{ fontSize: '12px', fontWeight: 900, color: 'var(--text-main)' }}>
            AI Analiz Önerileri (Onay Kalkanı)
          </span>
          <span
            style={{
              fontSize: '10px',
              fontWeight: 700,
              color: 'var(--emerald)',
              background: 'var(--emerald-bg)',
              padding: '2px 7px',
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px'
            }}
          >
            <ShieldCheck size={11} />
            <span>Onayınız olmadan kaydedilmez</span>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {modelName && (
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{modelName}</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="btn-subtle"
            style={{ padding: '4px 6px' }}
            title="Kapat"
            aria-label="AI analiz panelini kapat"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* 1. Özet */}
      {analysis.summary && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 800, color: 'var(--text-main)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeSummary}
              onChange={e => setIncludeSummary(e.target.checked)}
              style={{ accentColor: 'var(--primary)' }}
            />
            <span>Notun başına AI Özeti olarak ekle</span>
          </label>
          <textarea
            value={editedSummary}
            onChange={e => setEditedSummary(e.target.value)}
            rows={2}
            className="input"
            style={{ fontSize: '12px', lineHeight: 1.5, resize: 'vertical', opacity: includeSummary ? 1 : 0.55 }}
          />
        </div>
      )}

      {/* 2. Çıkarılan Aksiyonlar */}
      {actionDrafts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>
            Çıkarılan Aksiyonlar ({selectedActionTexts.length}/{actionDrafts.length} seçili)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {actionDrafts.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="checkbox"
                  checked={item.selected}
                  onChange={e =>
                    setActionDrafts(prev =>
                      prev.map((row, rIdx) => (rIdx === idx ? { ...row, selected: e.target.checked } : row))
                    )
                  }
                  style={{ accentColor: 'var(--emerald)', flexShrink: 0 }}
                />
                <input
                  type="text"
                  value={item.text}
                  onChange={e =>
                    setActionDrafts(prev =>
                      prev.map((row, rIdx) => (rIdx === idx ? { ...row, text: e.target.value } : row))
                    )
                  }
                  className="input"
                  style={{ flex: 1, fontSize: '11px', padding: '5px 8px', opacity: item.selected ? 1 : 0.55 }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Önerilen Etiketler */}
      {analysis.suggestedTags.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Tag size={11} />
            <span>Önerilen Etiketler (tıklayarak seç/kaldır)</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {analysis.suggestedTags.map(tag => {
              const active = selectedTags.has(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  style={{
                    padding: '3px 9px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border)'}`,
                    background: active ? 'var(--surface-active)' : 'var(--surface)',
                    color: active ? 'var(--text-main)' : 'var(--text-muted)'
                  }}
                >
                  {active ? '✓ ' : '+ '}#{tag}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Önerilen İlgili Notlar */}
      {analysis.relatedNotes.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Link2 size={11} />
            <span>Önerilen [[Wiki-Link]] Bağlantıları</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {analysis.relatedNotes.map(rel => {
              const active = selectedRelated.has(rel.noteId);
              return (
                <button
                  key={rel.noteId}
                  type="button"
                  onClick={() => toggleRelated(rel.noteId)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '6px 9px',
                    borderRadius: '8px',
                    border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border)'}`,
                    background: active ? 'var(--surface-active)' : 'var(--surface)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px'
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-main)' }}>
                    {active ? '✓ ' : '+ '}[[{rel.title}]]
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{rel.reason}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Onay Butonları */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px', borderTop: '1px solid var(--border)' }}>
        <button
          type="button"
          disabled={!hasAnythingSelected || sendingTasks}
          onClick={handleApply}
          className="btn-primary"
          style={{
            width: 'auto',
            padding: '6px 12px',
            fontSize: '11px',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px'
          }}
        >
          <Check size={13} />
          <span>Seçilenleri Nota Uygula</span>
        </button>

        {selectedActionTexts.length > 0 && (
          <button
            type="button"
            disabled={sendingTasks}
            onClick={() => void onPromoteApprovedTasks(selectedActionTexts)}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
              background: 'var(--emerald-bg)',
              color: 'var(--emerald)',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            {sendingTasks ? <Loader2 size={12} className="animate-spin" /> : <ArrowUpRight size={13} />}
            <span>
              {sendingTasks
                ? 'Görevlere Gönderiliyor...'
                : `Seçili ${selectedActionTexts.length} Aksiyonu Görevlere (/tasks) Gönder`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="btn-subtle"
          style={{ marginLeft: 'auto', padding: '6px 10px', fontSize: '11px', fontWeight: 700 }}
        >
          Vazgeç
        </button>
      </div>
    </div>
  );
}
