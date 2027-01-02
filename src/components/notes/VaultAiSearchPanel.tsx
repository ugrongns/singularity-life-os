'use client';

import React, { useState } from 'react';
import { Sparkles, Send, X, Loader2, FileText, BookmarkPlus } from 'lucide-react';
import type { VaultQaResult } from '@/lib/notes-ai-utils';

interface VaultAiSearchPanelProps {
  notesCount: number;
  onOpenNote: (noteId: string) => void;
  onSaveAnswerAsNote: (question: string, qa: VaultQaResult) => Promise<void>;
  onClose: () => void;
}

export default function VaultAiSearchPanel({
  notesCount,
  onOpenNote,
  onSaveAnswerAsNote,
  onClose
}: VaultAiSearchPanelProps) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [savingAsNote, setSavingAsNote] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    question: string;
    qa: VaultQaResult;
    scannedNotesCount: number;
    model?: string;
  } | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/notes/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ask_vault', question: q })
      });
      const json = await res.json();
      if (res.ok && json.success && json.qa) {
        setResult({
          question: q,
          qa: json.qa,
          scannedNotesCount: Number(json.scannedNotesCount || 0),
          model: json.model
        });
      } else {
        setErrorMsg(json?.error || 'Soru yanıtlanamadı.');
      }
    } catch {
      setErrorMsg('Bağlantı hatası: AI servisine ulaşılamadı.');
    } finally {
      setAsking(false);
    }
  };

  const handleSaveNote = async () => {
    if (!result || savingAsNote) return;
    setSavingAsNote(true);
    try {
      await onSaveAnswerAsNote(result.question, result.qa);
    } finally {
      setSavingAsNote(false);
    }
  };

  return (
    <div
      className="card"
      role="region"
      aria-label="Notlarımla Sor-Yanıtla AI Paneli"
      style={{
        padding: '12px 14px',
        border: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Sparkles size={15} style={{ color: 'var(--indigo)' }} />
          <span style={{ fontSize: '13px', fontWeight: 900, color: 'var(--text-main)' }}>
            Notlarımla Sor-Yanıtla (İkinci Beyin Arama)
          </span>
          <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
            • {notesCount} aktif not taranabilir
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="btn-subtle"
          style={{ padding: '4px 6px' }}
          title="Kapat"
          aria-label="Notlarımla Sor panelini kapat"
        >
          <X size={14} />
        </button>
      </div>

      <form autoComplete="off" onSubmit={e => void handleAsk(e)} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <input
          type="text"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder='Örn: "Bayes teoremi ve likidite hakkında ne notlar almıştım?"'
          className="input"
          style={{ flex: '1 1 260px', fontSize: '12px' }}
        />
        <button
          type="submit"
          disabled={asking || question.trim().length < 3}
          className="btn-primary"
          style={{
            width: 'auto',
            padding: '7px 14px',
            fontSize: '12px',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px'
          }}
        >
          {asking ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          <span>{asking ? 'Taranıyor...' : 'Sor'}</span>
        </button>
      </form>

      {errorMsg && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            background: 'var(--rose-bg)',
            border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
            color: 'var(--rose)',
            fontSize: '12px',
            fontWeight: 700
          }}
        >
          {errorMsg}
        </div>
      )}

      {result && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            background: 'var(--surface-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}
        >
          <div style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
            {result.qa.answer}
          </div>

          {result.qa.citations.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>
                Kaynak Notlar ({result.qa.citations.length})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px' }}>
                {result.qa.citations.map(c => (
                  <button
                    key={c.noteId}
                    type="button"
                    onClick={() => onOpenNote(c.noteId)}
                    style={{
                      textAlign: 'left',
                      padding: '7px 10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px'
                    }}
                  >
                    <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--indigo)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <FileText size={11} />
                      <span>{c.title}</span>
                    </span>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {c.excerpt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '4px', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
              {result.scannedNotesCount} not bağlama alındı{result.model ? ` • ${result.model}` : ''}
            </span>
            <button
              type="button"
              disabled={savingAsNote}
              onClick={() => void handleSaveNote()}
              className="btn-subtle"
              style={{
                padding: '5px 10px',
                fontSize: '11px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              {savingAsNote ? <Loader2 size={12} className="animate-spin" /> : <BookmarkPlus size={12} />}
              <span>{savingAsNote ? 'Kaydediliyor...' : 'Bu Yanıtı Yeni Not Olarak Kaydet'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
