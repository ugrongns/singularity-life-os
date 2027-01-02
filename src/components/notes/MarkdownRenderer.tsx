'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Info,
  Lightbulb,
  AlertTriangle,
  Link2,
  ArrowUpRight,
  Loader2
} from 'lucide-react';
import {
  MarkdownBlock,
  parseSafeMarkdownBlocks,
  parseInlineMarkdown,
  CalloutVariant,
  normalizeNoteTitleKey,
  isChecklistAlreadyPromoted,
  cleanChecklistTaskTitle
} from '@/lib/notes-utils';

interface MarkdownRendererProps {
  content: string;
  onToggleChecklist?: (lineIndex: number) => void;
  onWikiLinkClick?: (targetTitle: string) => void;
  existingNoteTitleKeys?: Set<string>;
  onPromoteChecklistToTask?: (lineIndex: number, text: string, checked: boolean) => void;
  promotingLineIndex?: number | null;
  emptyText?: string;
}

function renderInlineContent(
  text: string,
  options?: {
    onWikiLinkClick?: (targetTitle: string) => void;
    existingNoteTitleKeys?: Set<string>;
  }
): React.ReactNode {
  const tokens = parseInlineMarkdown(text);
  return tokens.map((token, index) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={index} style={{ fontWeight: 800, color: 'var(--text-main)' }}>
            {token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={index} style={{ fontStyle: 'italic' }}>
            {token.value}
          </em>
        );
      case 'strike':
        return (
          <del key={index} style={{ opacity: 0.65 }}>
            {token.value}
          </del>
        );
      case 'highlight':
        return (
          <mark
            key={index}
            style={{
              background: 'var(--amber-bg)',
              color: 'var(--text-main)',
              padding: '1px 4px',
              borderRadius: '4px'
            }}
          >
            {token.value}
          </mark>
        );
      case 'code':
        return (
          <code
            key={index}
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontSize: '12px',
              padding: '1px 5px',
              borderRadius: '5px',
              background: 'var(--indigo-bg)',
              color: 'var(--indigo)'
            }}
          >
            {token.value}
          </code>
        );
      case 'wikilink': {
        const exists = options?.existingNoteTitleKeys
          ? options.existingNoteTitleKeys.has(normalizeNoteTitleKey(token.target))
          : true;
        return (
          <button
            key={index}
            type="button"
            onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              options?.onWikiLinkClick?.(token.target);
            }}
            title={
              exists
                ? `"${token.target}" notuna git`
                : `"${token.target}" henüz yok — tıklayarak oluştur`
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              padding: '1px 6px',
              margin: '0 1px',
              borderRadius: '6px',
              border: exists
                ? '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)'
                : '1px dashed color-mix(in oklab, var(--amber) 45%, transparent)',
              background: exists ? 'var(--indigo-bg)' : 'var(--amber-bg)',
              color: exists ? 'var(--indigo)' : 'var(--amber)',
              fontSize: '12px',
              fontWeight: 700,
              cursor: options?.onWikiLinkClick ? 'pointer' : 'default',
              verticalAlign: 'baseline'
            }}
          >
            <Link2 size={11} />
            <span>{token.label}</span>
          </button>
        );
      }
      case 'link': {
        const isExternal = token.href.startsWith('http://') || token.href.startsWith('https://');
        return (
          <a
            key={index}
            href={token.href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            onClick={e => e.stopPropagation()}
            style={{
              color: 'var(--indigo)',
              textDecoration: 'underline',
              textUnderlineOffset: '2px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              fontWeight: 600
            }}
          >
            <span>{token.label}</span>
            {isExternal && <ExternalLink size={11} />}
          </a>
        );
      }
      default:
        return <React.Fragment key={index}>{token.value}</React.Fragment>;
    }
  });
}

function CodeBlockView({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard izin verilmezse sessizce geç
    }
  };

  return (
    <div
      style={{
        margin: '6px 0',
        borderRadius: '8px',
        border: '1px solid var(--border)',
        background: 'var(--surface-chrome)',
        color: 'var(--text-main)',
        overflow: 'hidden'
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '5px 10px',
          borderBottom: '1px solid var(--border)',
          fontSize: '10px',
          color: 'var(--text-muted)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.04em'
        }}
      >
        <span>{language || 'kod'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          style={{
            background: 'transparent',
            border: 'none',
            color: copied ? 'var(--emerald)' : 'var(--text-muted)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '11px',
            fontWeight: 700,
            padding: '2px 4px'
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
        </button>
      </div>
      <pre
        style={{
          margin: 0,
          padding: '10px 12px',
          overflowX: 'auto',
          fontSize: '12px',
          lineHeight: 1.55,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

function getCalloutTheme(variant: CalloutVariant) {
  if (variant === 'warning') {
    return {
      border: 'var(--amber)',
      bg: 'var(--amber-bg)',
      color: 'var(--amber)',
      label: 'Uyarı',
      Icon: AlertTriangle
    };
  }
  if (variant === 'tip') {
    return {
      border: 'var(--emerald)',
      bg: 'var(--emerald-bg)',
      color: 'var(--emerald)',
      label: 'İpucu',
      Icon: Lightbulb
    };
  }
  return {
    border: 'var(--indigo)',
    bg: 'var(--indigo-bg)',
    color: 'var(--indigo)',
    label: 'Bilgi',
    Icon: Info
  };
}

export default function MarkdownRenderer({
  content,
  onToggleChecklist,
  onWikiLinkClick,
  existingNoteTitleKeys,
  onPromoteChecklistToTask,
  promotingLineIndex,
  emptyText = 'Henüz içerik yok. Yazmaya başlayın, "/" ile blok ekleyin veya "[[" ile başka bir nota bağlanın.'
}: MarkdownRendererProps) {
  const blocks: MarkdownBlock[] = parseSafeMarkdownBlocks(content);
  const hasVisibleContent = blocks.some(b => b.type !== 'spacer');
  const inlineOpts = { onWikiLinkClick, existingNoteTitleKeys };

  if (!hasVisibleContent) {
    return (
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '12px 4px' }}>
        {emptyText}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', lineHeight: 1.6, color: 'var(--text-main)' }}>
      {blocks.map((b, idx) => {
        if (b.type === 'spacer') {
          return <div key={idx} style={{ height: '6px' }} />;
        }
        if (b.type === 'hr') {
          return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '8px 0' }} />;
        }
        if (b.type === 'h1') {
          return (
            <h1
              key={idx}
              style={{
                fontSize: '19px',
                fontWeight: 900,
                margin: '6px 0 2px',
                paddingBottom: '4px',
                borderBottom: '1px solid var(--border)'
              }}
            >
              {renderInlineContent(b.text, inlineOpts)}
            </h1>
          );
        }
        if (b.type === 'h2') {
          return (
            <h2 key={idx} style={{ fontSize: '16px', fontWeight: 800, margin: '6px 0 2px' }}>
              {renderInlineContent(b.text, inlineOpts)}
            </h2>
          );
        }
        if (b.type === 'h3') {
          return (
            <h3 key={idx} style={{ fontSize: '14px', fontWeight: 800, margin: '4px 0 1px' }}>
              {renderInlineContent(b.text, inlineOpts)}
            </h3>
          );
        }
        if (b.type === 'callout') {
          const theme = getCalloutTheme(b.variant);
          const IconComponent = theme.Icon;
          return (
            <div
              key={idx}
              style={{
                margin: '4px 0',
                padding: '8px 12px',
                borderLeft: `3px solid ${theme.border}`,
                background: theme.bg,
                borderRadius: '8px',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px'
              }}
            >
              <IconComponent size={15} style={{ color: theme.color, flexShrink: 0, marginTop: '3px' }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontWeight: 800, color: theme.color, marginRight: '6px', fontSize: '12px' }}>
                  {theme.label}:
                </span>
                <span>{renderInlineContent(b.text, inlineOpts)}</span>
              </div>
            </div>
          );
        }
        if (b.type === 'quote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: '4px 0',
                padding: '6px 12px',
                borderLeft: '3px solid var(--border-strong)',
                background: 'var(--surface-subtle)',
                borderRadius: '6px',
                fontSize: '13px',
                color: 'var(--text-main)'
              }}
            >
              {renderInlineContent(b.text, inlineOpts)}
            </blockquote>
          );
        }
        if (b.type === 'checklist') {
          const alreadyPromoted = isChecklistAlreadyPromoted(b.text);
          const canPromote =
            Boolean(onPromoteChecklistToTask) &&
            !alreadyPromoted &&
            cleanChecklistTaskTitle(b.text).length > 0;
          const isPromotingThis = promotingLineIndex === b.lineIndex;

          return (
            <div
              key={idx}
              style={{
                fontSize: '13px',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '6px 8px',
                paddingLeft: `${b.indent * 18}px`
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  cursor: onToggleChecklist ? 'pointer' : 'default',
                  userSelect: 'none',
                  flex: '1 1 160px',
                  minWidth: 0
                }}
              >
                <input
                  type="checkbox"
                  checked={b.checked}
                  disabled={!onToggleChecklist}
                  onChange={() => onToggleChecklist?.(b.lineIndex)}
                  aria-label={b.text || 'Görev kutusu'}
                  style={{
                    marginTop: '3px',
                    width: '15px',
                    height: '15px',
                    accentColor: 'var(--primary)',
                    cursor: onToggleChecklist ? 'pointer' : 'default',
                    flexShrink: 0
                  }}
                />
                <span
                  style={{
                    textDecoration: b.checked ? 'line-through' : 'none',
                    opacity: b.checked ? 0.62 : 1,
                    flex: 1,
                    wordBreak: 'break-word'
                  }}
                >
                  {renderInlineContent(b.text, inlineOpts)}
                </span>
              </label>

              {canPromote && (
                <button
                  type="button"
                  disabled={promotingLineIndex !== null && promotingLineIndex !== undefined}
                  onClick={() => onPromoteChecklistToTask?.(b.lineIndex, b.text, b.checked)}
                  title="Bu maddeyi Görevler (/tasks) modülüne aktar"
                  style={{
                    padding: '2px 7px',
                    borderRadius: '999px',
                    border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                    background: 'var(--emerald-bg)',
                    color: 'var(--emerald)',
                    fontSize: '10px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                    marginTop: '2px'
                  }}
                >
                  {isPromotingThis ? <Loader2 size={10} className="animate-spin" /> : <ArrowUpRight size={11} />}
                  <span>{isPromotingThis ? '...' : 'Göreve Gönder'}</span>
                </button>
              )}
            </div>
          );
        }
        if (b.type === 'bullet') {
          return (
            <div
              key={idx}
              style={{
                fontSize: '13px',
                paddingLeft: `${8 + b.indent * 18}px`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '7px'
              }}
            >
              <span style={{ color: 'var(--indigo)', fontWeight: 900 }}>•</span>
              <span style={{ flex: 1 }}>{renderInlineContent(b.text, inlineOpts)}</span>
            </div>
          );
        }
        if (b.type === 'ordered') {
          return (
            <div
              key={idx}
              style={{
                fontSize: '13px',
                paddingLeft: `${6 + b.indent * 18}px`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '7px'
              }}
            >
              <span style={{ color: 'var(--indigo)', fontWeight: 800, minWidth: '18px' }}>{b.number}.</span>
              <span style={{ flex: 1 }}>{renderInlineContent(b.text, inlineOpts)}</span>
            </div>
          );
        }
        if (b.type === 'code') {
          return <CodeBlockView key={idx} language={b.language} code={b.code} />;
        }
        if (b.type === 'table') {
          return (
            <div key={idx} style={{ overflowX: 'auto', margin: '6px 0' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '12px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px'
                }}
              >
                <thead>
                  <tr style={{ background: 'var(--surface-subtle)' }}>
                    {b.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        style={{
                          textAlign: 'left',
                          padding: '7px 10px',
                          borderBottom: '1px solid var(--border)',
                          borderRight: hIdx < b.headers.length - 1 ? '1px solid var(--border)' : 'none',
                          fontWeight: 800
                        }}
                      >
                        {renderInlineContent(header, inlineOpts)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, rIdx) => (
                    <tr key={rIdx} style={{ borderBottom: rIdx < b.rows.length - 1 ? '1px solid var(--border)' : 'none' }}>
                      {b.headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          style={{
                            padding: '6px 10px',
                            borderRight: cIdx < b.headers.length - 1 ? '1px solid var(--border)' : 'none'
                          }}
                        >
                          {renderInlineContent(row[cIdx] ?? '', inlineOpts)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <p key={idx} style={{ margin: 0, fontSize: '13px', whiteSpace: 'pre-wrap' }}>
            {renderInlineContent(b.text, inlineOpts)}
          </p>
        );
      })}
    </div>
  );
}
