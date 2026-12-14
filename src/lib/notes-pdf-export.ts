// Singularity Life OS — Tek Not A4 PDF Çıktı Motoru (XSS Korumalı, Sıfır Harici Paket)

import { toTurkeyDay } from './date-utils';
import {
  parseSafeMarkdownBlocks,
  parseInlineMarkdown,
  computeNoteStats,
  slugifyFilename
} from './notes-utils';

export interface PrintableNoteInput {
  title: string;
  content: string;
  tags: string[];
  folderName?: string | null;
  updatedAt?: string | null;
  linkedBookTitle?: string | null;
  linkedTaskTitle?: string | null;
  linkedFundName?: string | null;
}

export function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineTokensToSafeHtml(text: string): string {
  const tokens = parseInlineMarkdown(text);
  return tokens
    .map(token => {
      switch (token.type) {
        case 'bold':
          return `<strong>${escapeHtml(token.value)}</strong>`;
        case 'italic':
          return `<em>${escapeHtml(token.value)}</em>`;
        case 'strike':
          return `<del>${escapeHtml(token.value)}</del>`;
        case 'highlight':
          return `<mark>${escapeHtml(token.value)}</mark>`;
        case 'code':
          return `<code class="inline-code">${escapeHtml(token.value)}</code>`;
        case 'wikilink':
          return `<span class="wiki-pill">${escapeHtml(token.label)}</span>`;
        case 'link':
          return `<a href="${escapeHtml(token.href)}">${escapeHtml(token.label)}</a>`;
        default:
          return escapeHtml(token.value);
      }
    })
    .join('');
}

function renderMarkdownBlocksToSafeHtml(markdown: string): string {
  const blocks = parseSafeMarkdownBlocks(markdown);
  const parts: string[] = [];

  for (const b of blocks) {
    switch (b.type) {
      case 'spacer':
        parts.push('<div class="spacer"></div>');
        break;
      case 'hr':
        parts.push('<hr />');
        break;
      case 'h1':
        parts.push(`<h1>${renderInlineTokensToSafeHtml(b.text)}</h1>`);
        break;
      case 'h2':
        parts.push(`<h2>${renderInlineTokensToSafeHtml(b.text)}</h2>`);
        break;
      case 'h3':
        parts.push(`<h3>${renderInlineTokensToSafeHtml(b.text)}</h3>`);
        break;
      case 'callout': {
        const label = b.variant === 'warning' ? 'Uyarı' : b.variant === 'tip' ? 'İpucu' : 'Bilgi';
        parts.push(
          `<div class="callout callout-${b.variant}"><span class="callout-label">${label}:</span> ${renderInlineTokensToSafeHtml(b.text)}</div>`
        );
        break;
      }
      case 'quote':
        parts.push(`<blockquote>${renderInlineTokensToSafeHtml(b.text)}</blockquote>`);
        break;
      case 'checklist': {
        const mark = b.checked ? '☑' : '☐';
        const cls = b.checked ? 'checklist is-checked' : 'checklist';
        parts.push(
          `<div class="${cls}" style="padding-left:${b.indent * 18}px"><span class="check-box">${mark}</span><span class="check-text">${renderInlineTokensToSafeHtml(b.text)}</span></div>`
        );
        break;
      }
      case 'bullet':
        parts.push(
          `<div class="list-item" style="padding-left:${8 + b.indent * 18}px"><span class="list-marker">•</span><span>${renderInlineTokensToSafeHtml(b.text)}</span></div>`
        );
        break;
      case 'ordered':
        parts.push(
          `<div class="list-item" style="padding-left:${6 + b.indent * 18}px"><span class="list-marker">${escapeHtml(b.number)}.</span><span>${renderInlineTokensToSafeHtml(b.text)}</span></div>`
        );
        break;
      case 'code':
        parts.push(
          `<div class="code-block">${b.language ? `<div class="code-lang">${escapeHtml(b.language)}</div>` : ''}<pre><code>${escapeHtml(b.code)}</code></pre></div>`
        );
        break;
      case 'table': {
        const headCells = b.headers.map(h => `<th>${renderInlineTokensToSafeHtml(h)}</th>`).join('');
        const bodyRows = b.rows
          .map(
            row =>
              `<tr>${b.headers.map((_, cIdx) => `<td>${renderInlineTokensToSafeHtml(row[cIdx] ?? '')}</td>`).join('')}</tr>`
          )
          .join('');
        parts.push(`<table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table>`);
        break;
      }
      case 'paragraph':
        parts.push(`<p>${renderInlineTokensToSafeHtml(b.text)}</p>`);
        break;
    }
  }

  return parts.join('\n');
}

/**
 * Tek bir not için A4 baskı ve PDF kaydına optimize, XSS-güvenli bağımsız HTML dokümanı üretir.
 */
export function buildPrintableNoteHtml(note: PrintableNoteInput): string {
  const safeTitle = (note.title || 'Başlıksız Not').trim();
  const docTitle = slugifyFilename(safeTitle);
  const stats = computeNoteStats(note.content || '');
  const updatedDay = note.updatedAt ? toTurkeyDay(note.updatedAt) : '';

  const metaChips: string[] = [];
  if (note.folderName) metaChips.push(`📁 ${escapeHtml(note.folderName)}`);
  if (updatedDay) metaChips.push(`📅 ${escapeHtml(updatedDay)}`);
  metaChips.push(`${stats.words} kelime • ~${stats.readingMinutes} dk okuma`);
  if (stats.totalTasks > 0) {
    metaChips.push(`☑ ${stats.completedTasks}/${stats.totalTasks} görev`);
  }

  const linkChips: string[] = [];
  if (note.linkedBookTitle) linkChips.push(`📚 ${escapeHtml(note.linkedBookTitle)}`);
  if (note.linkedTaskTitle) linkChips.push(`✅ ${escapeHtml(note.linkedTaskTitle)}`);
  if (note.linkedFundName) linkChips.push(`🎯 ${escapeHtml(note.linkedFundName)}`);

  const tagChipsHtml =
    note.tags.length > 0
      ? `<div class="tags">${note.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}</div>`
      : '';

  const linksRowHtml =
    linkChips.length > 0
      ? `<div class="links-row">${linkChips.map(c => `<span class="meta-pill">${c}</span>`).join('')}</div>`
      : '';

  const bodyHtml = renderMarkdownBlocksToSafeHtml(note.content || '');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page {
      size: A4;
      margin: 16mm 16mm 18mm 16mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0F172A;
      background: #FFFFFF;
      font-size: 10.5pt;
      line-height: 1.62;
    }
    .doc-header {
      border-bottom: 2px solid #E2E8F0;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand {
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #6366F1;
      margin-bottom: 4px;
    }
    .doc-title {
      margin: 0 0 8px;
      font-size: 20pt;
      font-weight: 800;
      line-height: 1.2;
      color: #0F172A;
    }
    .meta-row, .links-row, .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }
    .meta-pill {
      font-size: 8.5pt;
      color: #475569;
      background: #F1F5F9;
      border: 1px solid #E2E8F0;
      border-radius: 999px;
      padding: 2px 8px;
      font-weight: 600;
    }
    .tag {
      font-size: 8.5pt;
      color: #4F46E5;
      background: #EEF2FF;
      border: 1px solid #C7D2FE;
      border-radius: 999px;
      padding: 2px 8px;
      font-weight: 700;
    }
    .content h1 {
      font-size: 15pt;
      font-weight: 800;
      margin: 14px 0 6px;
      padding-bottom: 4px;
      border-bottom: 1px solid #E2E8F0;
      break-after: avoid;
    }
    .content h2 {
      font-size: 12.5pt;
      font-weight: 800;
      margin: 12px 0 5px;
      break-after: avoid;
    }
    .content h3 {
      font-size: 11pt;
      font-weight: 800;
      margin: 10px 0 4px;
      break-after: avoid;
    }
    .content p {
      margin: 0 0 6px;
      white-space: pre-wrap;
    }
    .spacer {
      height: 6px;
    }
    hr {
      border: none;
      border-top: 1px solid #CBD5E1;
      margin: 12px 0;
    }
    blockquote {
      margin: 8px 0;
      padding: 8px 12px;
      border-left: 3px solid #6366F1;
      background: #F8FAFC;
      border-radius: 6px;
      color: #334155;
      break-inside: avoid;
    }
    .callout {
      margin: 8px 0;
      padding: 8px 12px;
      border-radius: 6px;
      border-left: 3px solid #6366F1;
      background: #EEF2FF;
      break-inside: avoid;
    }
    .callout-tip {
      border-left-color: #10B981;
      background: #ECFDF5;
    }
    .callout-warning {
      border-left-color: #F59E0B;
      background: #FFFBEB;
    }
    .callout-label {
      font-weight: 800;
      margin-right: 4px;
    }
    .checklist, .list-item {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      margin: 3px 0;
    }
    .check-box, .list-marker {
      color: #4F46E5;
      font-weight: 800;
      flex-shrink: 0;
    }
    .checklist.is-checked .check-text {
      text-decoration: line-through;
      color: #64748B;
    }
    .inline-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.2pt;
      background: #EEF2FF;
      color: #4338CA;
      padding: 1px 4px;
      border-radius: 4px;
    }
    .wiki-pill {
      display: inline-block;
      background: #EEF2FF;
      color: #4338CA;
      border: 1px solid #C7D2FE;
      border-radius: 4px;
      padding: 0 5px;
      font-size: 9.2pt;
      font-weight: 700;
    }
    mark {
      background: #FEF3C7;
      color: #0F172A;
      padding: 0 3px;
      border-radius: 3px;
    }
    a {
      color: #4F46E5;
      text-decoration: underline;
    }
    .code-block {
      margin: 8px 0;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      background: #0F172A;
      color: #F8FAFC;
      overflow: hidden;
      break-inside: avoid;
    }
    .code-lang {
      padding: 4px 10px;
      font-size: 8pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #94A3B8;
      border-bottom: 1px solid #1E293B;
    }
    .code-block pre {
      margin: 0;
      padding: 9px 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9pt;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 9.5pt;
      break-inside: avoid;
    }
    th, td {
      border: 1px solid #CBD5E1;
      padding: 6px 8px;
      text-align: left;
    }
    thead tr {
      background: #F1F5F9;
    }
    .doc-footer {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #E2E8F0;
      font-size: 8pt;
      color: #94A3B8;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <header class="doc-header">
    <div class="brand">Singularity Life OS • İkinci Beyin</div>
    <h1 class="doc-title">${escapeHtml(safeTitle)}</h1>
    <div class="meta-row">${metaChips.map(c => `<span class="meta-pill">${c}</span>`).join('')}</div>
    ${linksRowHtml}
    ${tagChipsHtml}
  </header>
  <main class="content">
    ${bodyHtml || '<p style="color:#64748B;font-style:italic;">Boş not içeriği.</p>'}
  </main>
  <footer class="doc-footer">
    <span>Singularity Life OS — Kişisel &amp; Aile Yönetim Merkezi</span>
    <span>${escapeHtml(docTitle)}.pdf</span>
  </footer>
</body>
</html>`;
}

/**
 * Pop-up engelleyiciye takılmadan gizli iframe üzerinden tarayıcının PDF Olarak Kaydet diyaloğunu açar.
 */
export function exportNoteAsPdf(note: PrintableNoteInput): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  const html = buildPrintableNoteHtml(note);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('data-singularity-pdf-frame', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const originalTitle = document.title;
  const pdfSlug = slugifyFilename(note.title || 'not');
  let cleanedUp = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    document.title = originalTitle;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    cleanup();
    return false;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const triggerPrint = () => {
    try {
      document.title = pdfSlug;
      frameWin.addEventListener('afterprint', cleanup, { once: true });
      frameWin.focus();
      frameWin.print();
    } catch {
      cleanup();
    }
  };

  // Tarayıcının iframe stilini işlemesi için kısa gecikme
  setTimeout(triggerPrint, 80);
  // afterprint tetiklenmezse (ör. iptal/mobil) 60 sn sonra güvenli temizlik
  setTimeout(cleanup, 60000);
  return true;
}
