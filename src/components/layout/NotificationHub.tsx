'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Bell,
  X,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Calendar
} from 'lucide-react';

interface Notification {
  id: string;
  title: string;
  subtitle: string;
  module: string;
  icon: string;
  days_left: number;
  priority: 'critical' | 'warning' | 'info';
  due_date: string;
}

interface Props {
  notifications?: Notification[];
  critical?: number;
  warning?: number;
}

const PRIORITY_THEMES = {
  critical: {
    badgeClass: 'icon-badge-rose',
    textColor: 'var(--rose)',
    tagBg: 'var(--rose)',
    border: 'color-mix(in oklab, var(--rose) 28%, transparent)',
    bg: 'var(--rose-bg)',
    Icon: AlertCircle
  },
  warning: {
    badgeClass: 'icon-badge-amber',
    textColor: 'var(--amber)',
    tagBg: 'var(--amber)',
    border: 'color-mix(in oklab, var(--amber) 28%, transparent)',
    bg: 'var(--amber-bg)',
    Icon: AlertTriangle
  },
  info: {
    badgeClass: 'icon-badge-slate',
    textColor: 'var(--text-muted)',
    tagBg: 'var(--text-muted)',
    border: 'var(--border)',
    bg: 'var(--surface-subtle)',
    Icon: Info
  },
};

function getNotificationHref(moduleName: string): string {
  switch (moduleName) {
    case 'Finans':
    case 'Faturalar':
      return '/budget';
    case 'Araç':
    case 'Ev Bakımı':
      return '/vehicles';
    case 'Dijital Kasa':
    case 'Önemli Günler':
    case 'Evcil Hayvan':
      return '/vault';
    case 'Kütüphane':
      return '/library';
    default:
      return '/';
  }
}

export default function NotificationHub({ notifications = [], critical = 0, warning = 0 }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const totalBadge = critical + warning;

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {/* Minimalist Çan Butonu */}
      <button
        id="notification-bell"
        onClick={() => setOpen(!open)}
        aria-label="Bildirimler"
        aria-expanded={open}
        className="header-icon-btn"
        style={{
          background: open ? 'var(--surface-subtle)' : 'transparent',
          color: open ? 'var(--text-main)' : 'var(--text-muted)'
        }}
        title="Bildirimler"
      >
        <Bell size={17} strokeWidth={1.6} />

        {totalBadge > 0 && (
          <span
            aria-label={`${totalBadge} önemli bildirim`}
            style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: critical > 0 ? 'var(--rose)' : 'var(--amber)',
              border: '1.5px solid var(--bg)',
              pointerEvents: 'none'
            }}
          />
        )}
      </button>

      {/* Dropdown Panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Bildirim Listesi"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '340px',
            maxWidth: 'calc(100vw - 24px)',
            maxHeight: '440px',
            overflowY: 'auto',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-lg), 0 16px 40px rgba(0,0,0,0.22)',
            zIndex: 1000,
            animation: 'modalScaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards'
          }}
        >
          {/* Header */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div className="icon-badge icon-badge-emerald" style={{ width: '30px', height: '30px', minWidth: '30px', minHeight: '30px' }}>
                <Bell size={16} strokeWidth={1.75} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: '14px', color: 'var(--text-main)' }}>Bildirimler</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                  {notifications.length === 0 ? (
                    'Bekleyen bildirim yok'
                  ) : (
                    <span className="tabular-nums">
                      {notifications.length} bildirim
                      {critical > 0 && <span style={{ color: '#EF4444', fontWeight: 700 }}> · {critical} kritik</span>}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => setOpen(false)}
              className="modal-close-btn"
              aria-label="Kapat"
              style={{ width: '32px', height: '32px', minWidth: '32px', minHeight: '32px' }}
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>

          {/* Bildirim Listesi */}
          {notifications.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <div className="icon-badge icon-badge-emerald" style={{ width: '48px', height: '48px', minWidth: '48px', minHeight: '48px', borderRadius: '50%' }}>
                <CheckCircle2 size={24} strokeWidth={1.75} />
              </div>
              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>Tüm hatırlatıcılar güncel!</div>
              <div style={{ fontSize: '12px' }}>Yaklaşan acil fatura veya bakım bulunmuyor.</div>
            </div>
          ) : (
            <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {notifications.map(n => {
                const theme = PRIORITY_THEMES[n.priority] || PRIORITY_THEMES.info;
                const PriorityIcon = theme.Icon;
                const targetHref = getNotificationHref(n.module);

                return (
                  <Link
                    key={n.id}
                    href={targetHref}
                    onClick={() => setOpen(false)}
                    style={{
                      padding: '12px',
                      background: theme.bg,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      textDecoration: 'none',
                      color: 'inherit',
                      cursor: 'pointer'
                    }}
                  >
                    <div className={`icon-badge ${theme.badgeClass}`} style={{ width: '36px', height: '36px', minWidth: '36px', minHeight: '36px' }}>
                      <PriorityIcon size={18} strokeWidth={1.75} />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {n.title}
                      </div>
                      <div style={{ fontSize: '11px', color: theme.textColor, marginTop: '2px', lineHeight: 1.3 }}>
                        {n.subtitle}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
                        <span style={{ fontSize: '9px', background: theme.tagBg, color: 'white', padding: '1px 6px', borderRadius: '4px', fontWeight: 800, textTransform: 'uppercase' }}>
                          {n.module}
                        </span>
                        <span className="tabular-nums" style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Calendar size={11} strokeWidth={1.75} />
                          <span>{n.due_date}</span>
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bell shake animation */}
      <style>{`
        @keyframes bell-shake {
          0%, 100% { transform: rotate(0deg); }
          10% { transform: rotate(-8deg); }
          20% { transform: rotate(8deg); }
          30% { transform: rotate(-5deg); }
          40% { transform: rotate(5deg); }
          50%, 90% { transform: rotate(0deg); }
        }
      `}</style>
    </div>
  );
}
