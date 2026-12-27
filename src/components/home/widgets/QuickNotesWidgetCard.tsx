'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { FileText, Pin, Plus, ArrowUpRight } from 'lucide-react';

interface QuickNotesWidgetCardProps {
  notesData?: {
    notes?: Array<{
      id: string;
      title: string;
      content?: string;
      is_pinned?: number;
      updated_at?: string;
    }>;
  } | null;
  onRefreshNotes: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export default function QuickNotesWidgetCard({
  notesData,
  onRefreshNotes,
  onNotify
}: QuickNotesWidgetCardProps) {
  const [quickTitle, setQuickTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const notes = Array.isArray(notesData?.notes) ? notesData.notes : [];
  const featured = [...notes]
    .sort((a, b) => Number(b.is_pinned || 0) - Number(a.is_pinned || 0))
    .slice(0, 4);

  const handleQuickCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickTitle.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          title: text.slice(0, 80),
          content: text
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setQuickTitle('');
        onNotify('📝 Hızlı not İkinci Beyin\'e kaydedildi.');
        await onRefreshNotes();
      } else {
        onNotify(json.error || 'Not kaydedilemedi.');
      }
    } catch {
      onNotify('Not kaydedilirken hata oluştu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-indigo">
            <FileText size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Hızlı Not &amp; Sabitlenenler
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {notes.length} kayıtlı not
            </div>
          </div>
        </div>
        <Link
          href="/notes"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: 'var(--indigo)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Notlar</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {featured.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
          Henüz not eklenmedi. Aşağıdan anında not bırakabilirsiniz.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
          {featured.map((note) => (
            <Link
              key={note.id}
              href="/notes"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '7px 10px',
                borderRadius: '8px',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                textDecoration: 'none',
                color: 'var(--text-main)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                {note.is_pinned === 1 && <Pin size={12} style={{ color: 'var(--amber)', flexShrink: 0 }} />}
                <span style={{ fontSize: '12px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {note.title}
                </span>
              </div>
              <ArrowUpRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </Link>
          ))}
        </div>
      )}

      <form autoComplete="off"
        onSubmit={handleQuickCreateNote}
        style={{ display: 'flex', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}
      >
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Hızlı not / fikir yaz..."
          aria-label="Hızlı not yaz"
          disabled={saving}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '6px 10px',
            fontSize: '12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text-main)'
          }}
        />
        <button
          type="submit"
          disabled={saving || !quickTitle.trim()}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            border: '1px solid rgba(99, 102, 241, 0.35)',
            background: 'rgba(99, 102, 241, 0.14)',
            color: 'var(--indigo)',
            fontSize: '11px',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            cursor: saving || !quickTitle.trim() ? 'not-allowed' : 'pointer',
            opacity: !quickTitle.trim() ? 0.6 : 1,
            whiteSpace: 'nowrap'
          }}
        >
          <Plus size={13} />
          <span>Kaydet</span>
        </button>
      </form>
    </div>
  );
}
