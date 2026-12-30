'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen, Play, ArrowUpRight } from 'lucide-react';

interface ActiveReadingWidgetCardProps {
  libraryData?: {
    activeReadingBook?: {
      id: string;
      title: string;
      author?: string;
      current_page?: number;
      total_pages?: number;
    } | null;
    books?: Array<{ id?: string; status?: string }>;
    stats?: { total?: number; completed?: number; reading?: number };
  } | null;
  onOpenReadingSession: () => void;
}

export default function ActiveReadingWidgetCard({
  libraryData,
  onOpenReadingSession
}: ActiveReadingWidgetCardProps) {
  const book = libraryData?.activeReadingBook || null;
  const currentPage = Number(book?.current_page || 0);
  const totalPages = Number(book?.total_pages || 0);
  const pct = totalPages > 0 ? Math.min(100, Math.round((currentPage / totalPages) * 100)) : 0;
  const totalBooks = Array.isArray(libraryData?.books) ? libraryData.books.length : (libraryData?.stats?.total ?? 0);
  const completedCount = libraryData?.stats?.completed ?? (Array.isArray(libraryData?.books) ? libraryData.books.filter((b) => b.status === 'completed').length : 0);

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-blue">
            <BookOpen size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Aktif Okuma
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {completedCount} biten • {totalBooks} kitap
            </div>
          </div>
        </div>
        <Link
          href="/library"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: 'var(--blue)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Kütüphane</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {book ? (
        <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.3 }}>
              {book.title}
            </div>
            {book.author && (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {book.author}
              </div>
            )}
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
              <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Sayfa {currentPage} / {totalPages || '?'}
              </span>
              <span className="tabular-nums" style={{ color: 'var(--blue)' }}>%{pct}</span>
            </div>
            <div style={{ height: '6px', background: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #3B82F6, #8B5CF6)', borderRadius: '999px' }} />
            </div>
          </div>
        </div>
      ) : (
        <div style={{ padding: '16px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
          Şu an okunan aktif bir kitap yok.
        </div>
      )}

      <button
        type="button"
        onClick={onOpenReadingSession}
        className="btn-primary"
        style={{
          width: '100%',
          marginTop: 0,
          padding: '8px 12px',
          fontSize: '12px',
          fontWeight: 800,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px'
        }}
      >
        <Play size={13} />
        <span>Okuma Seansı / Sayfa Gir</span>
      </button>
    </div>
  );
}
