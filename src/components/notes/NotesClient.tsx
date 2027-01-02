'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Search,
  Pin,
  Archive,
  Trash2,
  FolderPlus,
  Eye,
  Edit3,
  Columns2,
  ArrowLeft,
  Save,
  Users,
  Lock,
  Download,
  FileDown,
  Upload,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Bold,
  Italic,
  Code2,
  Link2,
  Table2,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Minus,
  Sparkles,
  CalendarDays,
  RefreshCw,
  GitBranch,
  PlusCircle,
  ArrowUpRight,
  X
} from 'lucide-react';
import { matchesTurkishQuery, toTurkeyDay } from '@/lib/date-utils';
import {
  NOTE_TEMPLATES,
  NoteTemplate,
  SLASH_COMMANDS,
  SlashCommandItem,
  estimateReadingMinutes,
  computeNoteStats,
  extractNoteSnippet,
  parseTagsJson,
  toggleChecklistLine,
  wrapTextSelection,
  insertLinePrefixAtCursor,
  detectActiveSlashCommand,
  detectActiveWikiLink,
  normalizeNoteTitleKey,
  computeBacklinks,
  computeOutgoingLinks,
  markChecklistLineAsPromoted,
  slugifyFilename,
  buildMarkdownExport,
  parseImportedMarkdown
} from '@/lib/notes-utils';
import {
  NoteAnalysisResult,
  VaultQaResult,
  prependAiSummaryToNote,
  appendActionItemsToNote,
  appendRelatedLinksToNote,
  mergeTagsInput
} from '@/lib/notes-ai-utils';
import { exportNoteAsPdf } from '@/lib/notes-pdf-export';
import MarkdownRenderer from '@/components/notes/MarkdownRenderer';
import PageLoadingState from '@/components/ui/PageLoadingState';

const NoteAiAnalysisReviewPanel = dynamic(() => import('@/components/notes/NoteAiAnalysisReviewPanel'), { ssr: false });
const VaultAiSearchPanel = dynamic(() => import('@/components/notes/VaultAiSearchPanel'), { ssr: false });

interface NoteItem {
  id: string;
  folder_id?: string | null;
  title: string;
  content: string;
  tags_json: string;
  is_pinned: number;
  is_archived: number;
  is_family_shared: number;
  linked_book_id?: string | null;
  linked_task_id?: string | null;
  linked_sinking_fund_id?: string | null;
  created_at: string;
  updated_at: string;
}

interface FolderItem {
  id: string;
  name: string;
  icon: string;
  color: string;
}

type EditorViewMode = 'edit' | 'split' | 'preview';
type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

interface DraftSnapshot {
  id: string;
  title: string;
  content: string;
  tagsInput: string;
  folderId: string;
  familyShared: boolean;
  linkedBookId: string;
  linkedTaskId: string;
  linkedFundId: string;
}

const AUTO_SAVE_DELAY_MS = 1200;

export default function NotesClient() {
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<string | null>(null);
  const [notesList, setNotesList] = useState<NoteItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [linkableBooks, setLinkableBooks] = useState<Array<{ id: string; title: string }>>([]);
  const [linkableTasks, setLinkableTasks] = useState<Array<{ id: string; title: string }>>([]);
  const [linkableFunds, setLinkableFunds] = useState<Array<{ id: string; name: string }>>([]);

  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [isMobileEditorOpen, setIsMobileEditorOpen] = useState(false);

  // Editör state'i
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftTagsInput, setDraftTagsInput] = useState('');
  const [draftFolderId, setDraftFolderId] = useState<string>('');
  const [draftFamilyShared, setDraftFamilyShared] = useState(false);
  const [draftLinkedBookId, setDraftLinkedBookId] = useState<string>('');
  const [draftLinkedTaskId, setDraftLinkedTaskId] = useState<string>('');
  const [draftLinkedFundId, setDraftLinkedFundId] = useState<string>('');

  const [viewMode, setViewMode] = useState<EditorViewMode>('edit');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [actionBusy, setActionBusy] = useState(false);
  const [promotingLineIndex, setPromotingLineIndex] = useState<number | null>(null);

  // Faz 3: AI Analiz (Onay Kalkanlı) & Notlarımla Sor-Yanıtla state'leri
  const [showVaultAi, setShowVaultAi] = useState(false);
  const [analyzingNote, setAnalyzingNote] = useState(false);
  const [promotingAiTasks, setPromotingAiTasks] = useState(false);
  const [aiReview, setAiReview] = useState<{
    noteId: string;
    analysis: NoteAnalysisResult;
    model?: string | null;
  } | null>(null);

  // Slash (/) ve Wiki-Link ([[) otomatik tamamlama menü state'leri
  const [slashState, setSlashState] = useState<{ startIndex: number; query: string } | null>(null);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [wikiState, setWikiState] = useState<{ startIndex: number; query: string } | null>(null);
  const [wikiSelectedIndex, setWikiSelectedIndex] = useState(0);

  // Klasör ekleme / silme & toast
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<FolderItem | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyVersionRef = useRef(0);
  const saveStatusRef = useRef<SaveStatus>('saved');
  const draftRef = useRef<DraftSnapshot | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Güncel taslak snapshot'ını ref'te senkron tut
  useEffect(() => {
    if (!activeNoteId) {
      draftRef.current = null;
      return;
    }
    draftRef.current = {
      id: activeNoteId,
      title: draftTitle,
      content: draftContent,
      tagsInput: draftTagsInput,
      folderId: draftFolderId,
      familyShared: draftFamilyShared,
      linkedBookId: draftLinkedBookId,
      linkedTaskId: draftLinkedTaskId,
      linkedFundId: draftLinkedFundId
    };
  }, [
    activeNoteId,
    draftTitle,
    draftContent,
    draftTagsInput,
    draftFolderId,
    draftFamilyShared,
    draftLinkedBookId,
    draftLinkedTaskId,
    draftLinkedFundId
  ]);

  useEffect(() => {
    saveStatusRef.current = saveStatus;
  }, [saveStatus]);

  const cancelPendingAutoSave = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const loadNoteIntoEditor = useCallback(
    (note: NoteItem) => {
      cancelPendingAutoSave();
      dirtyVersionRef.current += 1;
      setActiveNoteId(note.id);
      setDraftTitle(note.title);
      setDraftContent(note.content);
      setDraftTagsInput(parseTagsJson(note.tags_json).join(', '));
      setDraftFolderId(note.folder_id || '');
      setDraftFamilyShared(note.is_family_shared === 1);
      setDraftLinkedBookId(note.linked_book_id || '');
      setDraftLinkedTaskId(note.linked_task_id || '');
      setDraftLinkedFundId(note.linked_sinking_fund_id || '');
      setSlashState(null);
      setWikiState(null);
      setAiReview(null);
      setPendingDeleteNoteId(null);
      setSaveStatus('saved');
    },
    [cancelPendingAutoSave]
  );

  const persistSnapshot = useCallback(
    async (snapshot: DraftSnapshot, options?: { showFeedback?: boolean }) => {
      const versionAtStart = dirtyVersionRef.current;
      setSaveStatus('saving');
      try {
        const tags = snapshot.tagsInput
          .split(',')
          .map(t => t.trim())
          .filter(Boolean);

        const res = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_note',
            id: snapshot.id,
            title: snapshot.title,
            content: snapshot.content,
            tags,
            folder_id: snapshot.folderId || null,
            is_family_shared: snapshot.familyShared ? 1 : 0,
            linked_book_id: snapshot.linkedBookId || null,
            linked_task_id: snapshot.linkedTaskId || null,
            linked_sinking_fund_id: snapshot.linkedFundId || null
          })
        });
        const json = await res.json();
        if (res.ok && json.success) {
          const nowIso = new Date().toISOString();
          setNotesList(prev =>
            prev.map(item =>
              item.id === snapshot.id
                ? {
                    ...item,
                    title: snapshot.title.trim() || item.title,
                    content: snapshot.content,
                    tags_json: JSON.stringify(tags),
                    folder_id: snapshot.folderId || null,
                    is_family_shared: snapshot.familyShared ? 1 : 0,
                    linked_book_id: snapshot.linkedBookId || null,
                    linked_task_id: snapshot.linkedTaskId || null,
                    linked_sinking_fund_id: snapshot.linkedFundId || null,
                    updated_at: nowIso
                  }
                : item
            )
          );
          if (dirtyVersionRef.current === versionAtStart) {
            setSaveStatus('saved');
          }
          if (options?.showFeedback) {
            showToast('✅ Not kaydedildi.');
          }
          return true;
        }
        setSaveStatus('error');
        showToast(json?.error || 'Not kaydedilemedi.');
        return false;
      } catch {
        setSaveStatus('error');
        showToast('Bağlantı hatası: Not kaydedilemedi.');
        return false;
      }
    },
    [showToast]
  );

  const flushSave = useCallback(
    async (options?: { showFeedback?: boolean }) => {
      cancelPendingAutoSave();
      if (!draftRef.current) return;
      if (!options?.showFeedback && saveStatusRef.current !== 'dirty' && saveStatusRef.current !== 'error') {
        return;
      }
      await persistSnapshot(draftRef.current, options);
    },
    [cancelPendingAutoSave, persistSnapshot]
  );

  const markDirtyAndScheduleSave = useCallback(
    (overrideSnapshot?: Partial<DraftSnapshot>) => {
      if (!activeNoteId) return;
      dirtyVersionRef.current += 1;
      setSaveStatus('dirty');
      cancelPendingAutoSave();

      const nextSnapshot: DraftSnapshot = {
        id: activeNoteId,
        title: overrideSnapshot?.title ?? draftTitle,
        content: overrideSnapshot?.content ?? draftContent,
        tagsInput: overrideSnapshot?.tagsInput ?? draftTagsInput,
        folderId: overrideSnapshot?.folderId ?? draftFolderId,
        familyShared: overrideSnapshot?.familyShared ?? draftFamilyShared,
        linkedBookId: overrideSnapshot?.linkedBookId ?? draftLinkedBookId,
        linkedTaskId: overrideSnapshot?.linkedTaskId ?? draftLinkedTaskId,
        linkedFundId: overrideSnapshot?.linkedFundId ?? draftLinkedFundId
      };
      draftRef.current = nextSnapshot;

      autoSaveTimerRef.current = setTimeout(() => {
        autoSaveTimerRef.current = null;
        if (draftRef.current && draftRef.current.id === nextSnapshot.id) {
          void persistSnapshot(draftRef.current);
        }
      }, AUTO_SAVE_DELAY_MS);
    },
    [
      activeNoteId,
      draftTitle,
      draftContent,
      draftTagsInput,
      draftFolderId,
      draftFamilyShared,
      draftLinkedBookId,
      draftLinkedTaskId,
      draftLinkedFundId,
      cancelPendingAutoSave,
      persistSnapshot
    ]
  );

  useEffect(() => {
    return () => cancelPendingAutoSave();
  }, [cancelPendingAutoSave]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatusRef.current === 'dirty' || saveStatusRef.current === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushSave({ showFeedback: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flushSave]);

  const fetchNotes = useCallback(async () => {
    setFetchError(null);
    try {
      const res = await fetch('/api/notes');
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        const fetchedNotes: NoteItem[] = json.data.notes || [];
        setNotesList(fetchedNotes);
        setFolders(json.data.folders || []);
        setLinkableBooks(json.data.linkableBooks || []);
        setLinkableTasks(json.data.linkableTasks || []);
        setLinkableFunds(json.data.linkableFunds || []);
        if (fetchedNotes.length > 0 && !activeNoteId) {
          loadNoteIntoEditor(fetchedNotes[0]);
        }
      } else {
        const errMsg = json?.error || 'Notlar yüklenemedi.';
        setFetchError(errMsg);
        showToast(errMsg);
      }
    } catch {
      const errMsg = 'Notlar servisine bağlanılamadı. Lütfen bağlantınızı kontrol edin.';
      setFetchError(errMsg);
      showToast(errMsg);
    } finally {
      setLoading(false);
    }
  }, [activeNoteId, loadNoteIntoEditor, showToast]);

  useEffect(() => {
    void fetchNotes();
    const onRefresh = () => void fetchNotes();
    window.addEventListener('singularity-refresh', onRefresh);
    return () => window.removeEventListener('singularity-refresh', onRefresh);
  }, [fetchNotes]);

  const handleSelectNote = async (note: NoteItem) => {
    if (note.id === activeNoteId) {
      setIsMobileEditorOpen(true);
      return;
    }
    await flushSave();
    loadNoteIntoEditor(note);
    setIsMobileEditorOpen(true);
  };

  const handleOpenOrCreateDailyNote = async () => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open_or_create_daily_note' })
      });
      const json = await res.json();
      if (res.ok && json.success && json.note) {
        setSelectedFolderFilter('all');
        loadNoteIntoEditor(json.note);
        setIsMobileEditorOpen(true);
        showToast(json.message);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Bugünün notu açılamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: Bugünün notu açılamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleInsertDailyDigest = async () => {
    if (actionBusy || !activeNoteId) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_daily_digest' })
      });
      const json = await res.json();
      if (res.ok && json.success && json.markdown) {
        const nextContent = draftContent.trimEnd()
          ? `${draftContent.trimEnd()}\n\n${json.markdown}\n`
          : `${json.markdown}\n`;
        setDraftContent(nextContent);
        markDirtyAndScheduleSave({ content: nextContent });
        showToast(json.message || '🔄 Bugünün özeti nota eklendi.');
      } else {
        showToast(json?.error || 'Günlük özet çekilemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Günlük özet çekilemedi.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateFromTemplate = async (tmpl: NoteTemplate) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          title: tmpl.defaultTitle,
          content: tmpl.content,
          folder_id: !['all', 'pinned', 'archived'].includes(selectedFolderFilter) ? selectedFolderFilter : null
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message);
        if (json.note) {
          loadNoteIntoEditor(json.note);
        } else {
          setActiveNoteId(json.id);
        }
        setIsMobileEditorOpen(true);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Not oluşturulamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: Not oluşturulamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleImportMarkdownFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || actionBusy) return;

    setActionBusy(true);
    try {
      await flushSave();
      const rawText = await file.text();
      const parsed = parseImportedMarkdown(rawText, file.name);
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          title: parsed.title,
          content: parsed.content,
          tags: parsed.tags,
          folder_id: !['all', 'pinned', 'archived'].includes(selectedFolderFilter) ? selectedFolderFilter : null
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`📥 "${parsed.title}" içeri aktarıldı.`);
        if (json.note) {
          loadNoteIntoEditor(json.note);
        } else {
          setActiveNoteId(json.id);
        }
        setIsMobileEditorOpen(true);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Markdown dosyası içe aktarılamadı.');
      }
    } catch {
      showToast('Dosya okunamadı veya içe aktarılamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!activeNoteId) return;
    const folderName = folders.find(f => f.id === draftFolderId)?.name || null;
    const tags = draftTagsInput
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);
    const activeNoteItem = notesList.find(n => n.id === activeNoteId);

    const mdContent = buildMarkdownExport({
      title: draftTitle,
      content: draftContent,
      tags,
      folderName,
      updatedAt: activeNoteItem?.updated_at || new Date().toISOString()
    });

    const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifyFilename(draftTitle)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`⬇️ "${a.download}" indirildi.`);
  };

  const handleExportPdf = () => {
    if (!activeNoteId) return;
    const folderName = folders.find(f => f.id === draftFolderId)?.name || null;
    const tags = draftTagsInput
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);
    const activeNoteItem = notesList.find(n => n.id === activeNoteId);
    const linkedBookTitle = linkableBooks.find(b => b.id === draftLinkedBookId)?.title || null;
    const linkedTaskTitle = linkableTasks.find(t => t.id === draftLinkedTaskId)?.title || null;
    const linkedFundName = linkableFunds.find(f => f.id === draftLinkedFundId)?.name || null;

    const ok = exportNoteAsPdf({
      title: draftTitle,
      content: draftContent,
      tags,
      folderName,
      updatedAt: activeNoteItem?.updated_at || new Date().toISOString(),
      linkedBookTitle,
      linkedTaskTitle,
      linkedFundName
    });

    if (ok) {
      showToast('📄 PDF yazdırma penceresi açılıyor ("PDF olarak kaydet" seçin).');
    } else {
      showToast('PDF çıktısı oluşturulamadı.');
    }
  };

  const handleWikiLinkNavigateOrCreate = async (targetTitle: string) => {
    const targetKey = normalizeNoteTitleKey(targetTitle);
    if (!targetKey) return;

    const existing = notesList.find(n => normalizeNoteTitleKey(n.title) === targetKey);
    if (existing) {
      if (existing.is_archived === 1) {
        setSelectedFolderFilter('archived');
      } else if (selectedFolderFilter !== 'all') {
        setSelectedFolderFilter('all');
      }
      await handleSelectNote(existing);
      return;
    }

    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_note',
          title: targetTitle.trim(),
          content: `# ${targetTitle.trim()}\n\n`,
          folder_id: draftFolderId || null
        })
      });
      const json = await res.json();
      if (res.ok && json.success && json.note) {
        showToast(`🔗 "${targetTitle.trim()}" notu oluşturuldu ve bağlandı.`);
        setSelectedFolderFilter('all');
        loadNoteIntoEditor(json.note);
        setIsMobileEditorOpen(true);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Bağlanan not oluşturulamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: Yeni not oluşturulamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handlePromoteChecklistToTask = async (lineIndex: number, lineText: string, checked: boolean) => {
    if (!activeNoteId || promotingLineIndex !== null) return;
    setPromotingLineIndex(lineIndex);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'promote_checklist_to_task',
          id: activeNoteId,
          task_title: lineText,
          is_completed: checked
        })
      });
      const json = await res.json();
      if (res.ok && json.success && json.task) {
        const nextContent = markChecklistLineAsPromoted(draftContent, lineIndex, json.task.id);
        setDraftContent(nextContent);
        setLinkableTasks(prev => {
          if (prev.some(t => t.id === json.task.id)) return prev;
          return [{ id: json.task.id, title: json.task.title }, ...prev];
        });
        const nextLinkedTaskId = draftLinkedTaskId || json.task.id;
        if (!draftLinkedTaskId) {
          setDraftLinkedTaskId(json.task.id);
        }
        markDirtyAndScheduleSave({ content: nextContent, linkedTaskId: nextLinkedTaskId });
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        showToast(json.message || '✅ Görevler (/tasks) modülüne aktarıldı!');
      } else {
        showToast(json?.error || 'Göreve dönüştürülemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Göreve dönüştürülemedi.');
    } finally {
      setPromotingLineIndex(null);
    }
  };

  const handleAnalyzeActiveNote = async () => {
    if (!activeNoteId || analyzingNote) return;
    if (draftContent.trim().length < 15) {
      showToast('AI analizi için notta en az birkaç cümlelik içerik olmalıdır.');
      return;
    }
    setAnalyzingNote(true);
    try {
      const tags = draftTagsInput
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);
      const res = await fetch('/api/notes/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'analyze_note',
          note_id: activeNoteId,
          title: draftTitle,
          content: draftContent,
          tags
        })
      });
      const json = await res.json();
      if (res.ok && json.success && json.analysis) {
        setAiReview({
          noteId: activeNoteId,
          analysis: json.analysis,
          model: json.model || null
        });
      } else {
        showToast(json?.error || 'AI analizi tamamlanamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: AI servisine ulaşılamadı.');
    } finally {
      setAnalyzingNote(false);
    }
  };

  const handleApplyAiReviewToNote = (approved: {
    summary: string | null;
    actionItemsForNote: string[];
    tags: string[];
    relatedNoteTitles: string[];
  }) => {
    if (!activeNoteId) return;
    let nextContent = draftContent;
    if (approved.summary) {
      nextContent = prependAiSummaryToNote(nextContent, approved.summary);
    }
    if (approved.actionItemsForNote.length > 0) {
      nextContent = appendActionItemsToNote(nextContent, approved.actionItemsForNote);
    }
    if (approved.relatedNoteTitles.length > 0) {
      nextContent = appendRelatedLinksToNote(nextContent, approved.relatedNoteTitles);
    }
    const nextTagsInput =
      approved.tags.length > 0 ? mergeTagsInput(draftTagsInput, approved.tags) : draftTagsInput;

    setDraftContent(nextContent);
    setDraftTagsInput(nextTagsInput);
    markDirtyAndScheduleSave({ content: nextContent, tagsInput: nextTagsInput });
    setAiReview(null);
    showToast('✨ Onayladığınız AI önerileri nota uygulandı.');
  };

  const handlePromoteApprovedAiTasks = async (taskTitles: string[]) => {
    if (!activeNoteId || promotingAiTasks || taskTitles.length === 0) return;
    setPromotingAiTasks(true);
    let createdCount = 0;
    let firstTaskId: string | null = null;
    try {
      for (const title of taskTitles) {
        const res = await fetch('/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'promote_checklist_to_task',
            id: activeNoteId,
            task_title: title,
            is_completed: false
          })
        });
        const json = await res.json();
        if (res.ok && json.success && json.task) {
          createdCount += 1;
          if (!firstTaskId) firstTaskId = json.task.id;
          setLinkableTasks(prev => {
            if (prev.some(t => t.id === json.task.id)) return prev;
            return [{ id: json.task.id, title: json.task.title }, ...prev];
          });
        }
      }
      if (createdCount > 0) {
        if (!draftLinkedTaskId && firstTaskId) {
          setDraftLinkedTaskId(firstTaskId);
        }
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        showToast(`✅ Onaylı ${createdCount} aksiyon Görevler (/tasks) modülüne aktarıldı!`);
      } else {
        showToast('Görevler oluşturulamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: Aksiyonlar görevlere gönderilemedi.');
    } finally {
      setPromotingAiTasks(false);
    }
  };

  const handleOpenNoteById = async (noteId: string) => {
    const found = notesList.find(n => n.id === noteId);
    if (!found) return;
    if (found.is_archived === 1) {
      setSelectedFolderFilter('archived');
    } else if (selectedFolderFilter !== 'all') {
      setSelectedFolderFilter('all');
    }
    await handleSelectNote(found);
  };

  const handleSaveVaultAnswerAsNote = async (question: string, qa: VaultQaResult) => {
    await flushSave();
    const citationLines =
      qa.citations.length > 0
        ? ['## 🔗 Kaynak Notlar', ...qa.citations.map(c => `- [[${c.title}]] — ${c.excerpt}`)].join('\n')
        : '';
    const content = [
      `> [!NOTE] **Soru:** ${question}`,
      '',
      qa.answer,
      citationLines ? `\n${citationLines}` : ''
    ].join('\n');

    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_note',
        title: `✨ AI Sentez: ${question.slice(0, 60)}`,
        content,
        tags: ['ai-sentez']
      })
    });
    const json = await res.json();
    if (res.ok && json.success && json.note) {
      setSelectedFolderFilter('all');
      loadNoteIntoEditor(json.note);
      setIsMobileEditorOpen(true);
      setShowVaultAi(false);
      showToast('📝 AI yanıtı yeni not olarak kaydedildi.');
      await fetchNotes();
    } else {
      showToast(json?.error || 'AI yanıtı not olarak kaydedilemedi.');
    }
  };

  const handleTogglePin = async (noteId: string) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_pin', id: noteId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Sabitleme durumu güncellenemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Sabitleme işlemi yapılamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleArchive = async (noteId: string) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_archive', id: noteId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Arşivleme durumu güncellenemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Arşivleme işlemi yapılamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      cancelPendingAutoSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_note', id: noteId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message);
        setPendingDeleteNoteId(null);
        setActiveNoteId(null);
        setSaveStatus('saved');
        setIsMobileEditorOpen(false);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Not silinemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Not silinemedi.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusy || !newFolderName.trim()) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_folder', name: newFolderName.trim() })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setNewFolderName('');
        setShowFolderForm(false);
        showToast(json.message);
        await fetchNotes();
      } else {
        showToast(json?.error || 'Klasör oluşturulamadı.');
      }
    } catch {
      showToast('Bağlantı hatası: Klasör oluşturulamadı.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await flushSave();
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_folder', folder_id: folder.id })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setPendingDeleteFolder(null);
        if (selectedFolderFilter === folder.id) {
          setSelectedFolderFilter('all');
        }
        if (draftFolderId === folder.id) {
          setDraftFolderId('');
        }
        showToast(json.message || '🗑️ Klasör silindi (notlar korundu).');
        await fetchNotes();
      } else {
        showToast(json?.error || 'Klasör silinemedi.');
      }
    } catch {
      showToast('Bağlantı hatası: Klasör silinemedi.');
    } finally {
      setActionBusy(false);
    }
  };

  const restoreCursor = (start: number, end: number = start) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const handleWrapSelection = (prefix: string, suffix: string = prefix, placeholder: string = 'metin') => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const end = el ? el.selectionEnd : draftContent.length;
    const { nextContent, nextCursorStart, nextCursorEnd } = wrapTextSelection(
      draftContent,
      start,
      end,
      prefix,
      suffix,
      placeholder
    );
    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setSlashState(null);
    setWikiState(null);
    restoreCursor(nextCursorStart, nextCursorEnd);
  };

  const handleInsertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const { nextContent, nextCursorPos } = insertLinePrefixAtCursor(draftContent, start, prefix);
    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setSlashState(null);
    setWikiState(null);
    restoreCursor(nextCursorPos);
  };

  const handleInsertBlockSnippet = (snippetText: string, cursorOffset?: number) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const end = el ? el.selectionEnd : draftContent.length;
    const before = draftContent.slice(0, start);
    const after = draftContent.slice(end);
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
    const prefixNewline = needsLeadingNewline ? '\n' : '';
    const nextContent = `${before}${prefixNewline}${snippetText}${after}`;
    const pos = before.length + prefixNewline.length + (cursorOffset ?? snippetText.length);
    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setSlashState(null);
    setWikiState(null);
    restoreCursor(pos);
  };

  const handleTriggerWikiLinkInput = () => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draftContent.length;
    const end = el ? el.selectionEnd : draftContent.length;
    const nextContent = `${draftContent.slice(0, start)}[[${draftContent.slice(end)}`;
    const nextPos = start + 2;
    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setSlashState(null);
    setWikiState({ startIndex: start, query: '' });
    setWikiSelectedIndex(0);
    restoreCursor(nextPos);
  };

  const filteredSlashCommands = useMemo(() => {
    if (!slashState) return [];
    if (!slashState.query) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(cmd =>
      matchesTurkishQuery(slashState.query, [cmd.command, cmd.label, cmd.description, ...cmd.keywords])
    );
  }, [slashState]);

  const wikiLinkSuggestions = useMemo(() => {
    if (!wikiState) return [];
    const candidates = notesList.filter(n => n.id !== activeNoteId && n.is_archived !== 1);
    const q = wikiState.query.trim();
    const matched = q
      ? candidates.filter(n => matchesTurkishQuery(q, [n.title, n.tags_json]))
      : candidates;

    const items: Array<{ id: string; title: string; isNew: boolean }> = matched.slice(0, 8).map(n => ({
      id: n.id,
      title: n.title,
      isNew: false
    }));

    const exactExists = candidates.some(n => normalizeNoteTitleKey(n.title) === normalizeNoteTitleKey(q));
    if (q && !exactExists) {
      items.push({ id: '__new__', title: q, isNew: true });
    }
    return items;
  }, [wikiState, notesList, activeNoteId]);

  const applySlashCommand = (cmd: SlashCommandItem) => {
    const el = textareaRef.current;
    if (!slashState) return;
    const cursorEnd = el ? el.selectionStart : draftContent.length;
    const snippet = cmd.getSnippet();
    const before = draftContent.slice(0, slashState.startIndex);
    const after = draftContent.slice(cursorEnd);
    const nextContent = `${before}${snippet.text}${after}`;
    const nextPos = before.length + (snippet.cursorOffset ?? snippet.text.length);

    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setSlashState(null);
    setSlashSelectedIndex(0);
    restoreCursor(nextPos);
  };

  const applyWikiLinkSelection = (targetTitle: string) => {
    const el = textareaRef.current;
    if (!wikiState) return;
    const cursorEnd = el ? el.selectionStart : draftContent.length;
    const before = draftContent.slice(0, wikiState.startIndex);
    const after = draftContent.slice(cursorEnd);
    const insertion = `[[${targetTitle}]]`;
    const nextContent = `${before}${insertion}${after}`;
    const nextPos = before.length + insertion.length;

    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
    setWikiState(null);
    setWikiSelectedIndex(0);
    restoreCursor(nextPos);
  };

  const syncInlinePopovers = (value: string, cursorPos: number) => {
    const detectedWiki = detectActiveWikiLink(value, cursorPos);
    if (detectedWiki) {
      setWikiState(detectedWiki);
      setWikiSelectedIndex(0);
      setSlashState(null);
      return;
    }
    setWikiState(null);

    const detectedSlash = detectActiveSlashCommand(value, cursorPos);
    setSlashState(detectedSlash);
    setSlashSelectedIndex(0);
  };

  const handleEditorChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setDraftContent(val);
    markDirtyAndScheduleSave({ content: val });
    syncInlinePopovers(val, e.target.selectionStart);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Wiki-Link ([[) autocomplete klavye navigasyonu
    if (wikiState && wikiLinkSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setWikiSelectedIndex(prev => (prev + 1) % wikiLinkSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setWikiSelectedIndex(prev => (prev - 1 + wikiLinkSuggestions.length) % wikiLinkSuggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = wikiLinkSuggestions[wikiSelectedIndex] || wikiLinkSuggestions[0];
        if (chosen) applyWikiLinkSelection(chosen.title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setWikiState(null);
        return;
      }
    }

    // Slash (/) komut menüsü klavye navigasyonu
    if (slashState && filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashSelectedIndex(prev => (prev + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashSelectedIndex(prev => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlashCommand(filteredSlashCommands[slashSelectedIndex] || filteredSlashCommands[0]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashState(null);
        return;
      }
    }

    // Markdown biçimlendirme kısayolları
    if (e.metaKey || e.ctrlKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        e.stopPropagation();
        handleWrapSelection('**', '**', 'kalın metin');
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        e.stopPropagation();
        handleWrapSelection('*', '*', 'italik metin');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        e.stopPropagation();
        handleWrapSelection('[', '](https://)', 'bağlantı');
        return;
      }
    }

    // Tab ile 2 boşluk girinti
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const nextContent = `${draftContent.slice(0, start)}  ${draftContent.slice(end)}`;
      setDraftContent(nextContent);
      markDirtyAndScheduleSave({ content: nextContent });
      restoreCursor(start + 2);
      return;
    }

    // Enter ile liste / checklist / numaralı liste devamı
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start !== end) return;

      const lineStart = draftContent.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const currentLine = draftContent.slice(lineStart, start);

      const checklistMatch = /^(\s*[-*]\s+\[(?: |x|X)\]\s+)(.*)$/.exec(currentLine);
      if (checklistMatch) {
        e.preventDefault();
        if (!checklistMatch[2].trim()) {
          const nextContent = `${draftContent.slice(0, lineStart)}${draftContent.slice(start)}`;
          setDraftContent(nextContent);
          markDirtyAndScheduleSave({ content: nextContent });
          restoreCursor(lineStart);
          return;
        }
        const indent = /^(\s*)/.exec(currentLine)?.[1] || '';
        const insertion = `\n${indent}- [ ] `;
        const nextContent = `${draftContent.slice(0, start)}${insertion}${draftContent.slice(start)}`;
        setDraftContent(nextContent);
        markDirtyAndScheduleSave({ content: nextContent });
        restoreCursor(start + insertion.length);
        return;
      }

      const bulletMatch = /^(\s*[-*]\s+)(.*)$/.exec(currentLine);
      if (bulletMatch) {
        e.preventDefault();
        if (!bulletMatch[2].trim()) {
          const nextContent = `${draftContent.slice(0, lineStart)}${draftContent.slice(start)}`;
          setDraftContent(nextContent);
          markDirtyAndScheduleSave({ content: nextContent });
          restoreCursor(lineStart);
          return;
        }
        const insertion = `\n${bulletMatch[1]}`;
        const nextContent = `${draftContent.slice(0, start)}${insertion}${draftContent.slice(start)}`;
        setDraftContent(nextContent);
        markDirtyAndScheduleSave({ content: nextContent });
        restoreCursor(start + insertion.length);
        return;
      }

      const orderedMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(currentLine);
      if (orderedMatch) {
        e.preventDefault();
        if (!orderedMatch[3].trim()) {
          const nextContent = `${draftContent.slice(0, lineStart)}${draftContent.slice(start)}`;
          setDraftContent(nextContent);
          markDirtyAndScheduleSave({ content: nextContent });
          restoreCursor(lineStart);
          return;
        }
        const nextNum = Number(orderedMatch[2]) + 1;
        const insertion = `\n${orderedMatch[1]}${nextNum}. `;
        const nextContent = `${draftContent.slice(0, start)}${insertion}${draftContent.slice(start)}`;
        setDraftContent(nextContent);
        markDirtyAndScheduleSave({ content: nextContent });
        restoreCursor(start + insertion.length);
      }
    }
  };

  const handleToggleChecklistInPreview = (lineIndex: number) => {
    const nextContent = toggleChecklistLine(draftContent, lineIndex);
    if (nextContent === draftContent) return;
    setDraftContent(nextContent);
    markDirtyAndScheduleSave({ content: nextContent });
  };

  const filteredNotes = useMemo(() => {
    return notesList.filter(n => {
      if (selectedFolderFilter === 'archived') {
        if (n.is_archived !== 1) return false;
      } else {
        if (n.is_archived === 1) return false;
        if (selectedFolderFilter === 'pinned' && n.is_pinned !== 1) return false;
        if (!['all', 'pinned', 'archived'].includes(selectedFolderFilter) && n.folder_id !== selectedFolderFilter) {
          return false;
        }
      }
      return matchesTurkishQuery(searchQuery, [n.title, n.content, n.tags_json]);
    });
  }, [notesList, selectedFolderFilter, searchQuery]);

  const activeNote = notesList.find(n => n.id === activeNoteId) || null;
  const activeStats = useMemo(() => computeNoteStats(draftContent), [draftContent]);

  // Çift yönlü bağlantılar (Wiki-Links & Backlinks)
  const existingNoteTitleKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const n of notesList) {
      const k = normalizeNoteTitleKey(n.title);
      if (k) keys.add(k);
    }
    return keys;
  }, [notesList]);

  const backlinksCountByNoteId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notesList) {
      counts.set(n.id, computeBacklinks(n, notesList).length);
    }
    return counts;
  }, [notesList]);

  const activeBacklinks = useMemo(() => {
    if (!activeNote) return [];
    const liveActiveNote = { ...activeNote, title: draftTitle || activeNote.title, content: draftContent };
    return computeBacklinks(liveActiveNote, notesList);
  }, [activeNote, draftTitle, draftContent, notesList]);

  const activeOutgoingLinks = useMemo(
    () => computeOutgoingLinks(draftContent, notesList, activeNoteId),
    [draftContent, notesList, activeNoteId]
  );

  if (loading) {
    return (
      <PageLoadingState
        icon="📝"
        title="İkinci Beyin & Notlar Yükleniyor..."
        description="Klasörler, Markdown notlar ve çift yönlü bağlantılar hazırlanıyor"
        color="var(--indigo)"
      />
    );
  }

  if (fetchError && notesList.length === 0) {
    return (
      <div style={{ padding: '24px 16px', maxWidth: '520px', margin: '40px auto' }}>
        <div
          role="alert"
          className="card"
          style={{ textAlign: 'center', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}
        >
          <div style={{ fontSize: '30px' }}>⚠️</div>
          <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>
            Notlar Yüklenemedi
          </h2>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
            {fetchError}
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setLoading(true);
              void fetchNotes();
            }}
            style={{ width: 'auto', padding: '8px 18px', fontSize: '12px', fontWeight: 800 }}
          >
            🔄 Tekrar Dene
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite" style={{ zIndex: 1100 }}>
          {toastMsg}
        </div>
      )}

      {/* Gizli .md içe aktarma input'u */}
      <input
        ref={importInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        onChange={e => void handleImportMarkdownFile(e)}
        style={{ display: 'none' }}
      />

      {/* Üst Başlık & Hızlı Oluştur / Günlük Not */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 900, margin: 0, color: 'var(--text-main)' }}>
            📝 İkinci Beyin &amp; Markdown Notlar
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
            Çift yönlü [[Wiki-Links]] &amp; Backlinks, otomatik Günlük Not, satır içi görev aktarımı ve zengin Markdown
          </p>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setShowVaultAi(prev => !prev)}
            style={{
              width: 'auto',
              padding: '7px 12px',
              fontSize: '11px',
              fontWeight: 800,
              borderRadius: '999px',
              border: `1px solid ${showVaultAi ? 'color-mix(in oklab, var(--emerald) 40%, transparent)' : 'var(--border)'}`,
              background: showVaultAi ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
              color: showVaultAi ? 'var(--emerald)' : 'var(--text-main)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer'
            }}
          >
            <Sparkles size={13} />
            <span>Notlarımla Sor</span>
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleOpenOrCreateDailyNote()}
            style={{
              width: 'auto',
              padding: '7px 12px',
              fontSize: '11px',
              fontWeight: 800,
              borderRadius: '999px',
              border: '1px solid var(--border)',
              background: 'var(--surface-subtle)',
              color: 'var(--text-main)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer'
            }}
          >
            <CalendarDays size={13} />
            <span>Bugünün Notu</span>
          </button>

          {NOTE_TEMPLATES.map(t => (
            <button
              key={t.id}
              type="button"
              disabled={actionBusy}
              onClick={() => void handleCreateFromTemplate(t)}
              className={t.id === 'blank' ? 'btn-primary' : 'btn-subtle'}
              style={{
                width: 'auto',
                padding: '7px 11px',
                fontSize: '11px',
                fontWeight: 800,
                borderRadius: '999px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <span>{t.icon}</span>
              <span>{t.id === 'blank' ? '+ Boş Not' : t.label}</span>
            </button>
          ))}
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => importInputRef.current?.click()}
            className="btn-subtle"
            title="Bilgisayardan .md dosyası içe aktar"
            style={{
              width: 'auto',
              padding: '7px 11px',
              fontSize: '11px',
              fontWeight: 800,
              borderRadius: '999px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <Upload size={12} />
            <span>.md İçe Aktar</span>
          </button>
        </div>
      </div>

      {showVaultAi && (
        <VaultAiSearchPanel
          notesCount={notesList.filter(n => n.is_archived !== 1).length}
          onOpenNote={id => void handleOpenNoteById(id)}
          onSaveAnswerAsNote={handleSaveVaultAnswerAsNote}
          onClose={() => setShowVaultAi(false)}
        />
      )}

      {/* Klasör Şeridi */}
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', paddingBottom: '2px' }}>
        {[
          { id: 'all', label: '📚 Tüm Notlar' },
          { id: 'pinned', label: '📌 Sabitlenenler' },
          { id: 'archived', label: '📦 Arşiv' }
        ].map(f => (
          <button
            key={f.id}
            type="button"
            onClick={() => setSelectedFolderFilter(f.id)}
            style={{
              padding: '5px 11px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 800,
              border: `1px solid ${selectedFolderFilter === f.id ? 'var(--border-strong)' : 'var(--border)'}`,
              background: selectedFolderFilter === f.id ? 'var(--surface-active)' : 'var(--surface-subtle)',
              color: selectedFolderFilter === f.id ? 'var(--text-main)' : 'var(--text-muted)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              cursor: 'pointer'
            }}
          >
            {f.label}
          </button>
        ))}

        {folders.map(folder => {
          const isSelected = selectedFolderFilter === folder.id;
          return (
            <div
              key={folder.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                borderRadius: '999px',
                border: `1px solid ${isSelected ? folder.color : 'var(--border)'}`,
                background: isSelected ? 'var(--surface-active)' : 'var(--surface-subtle)',
                flexShrink: 0,
                overflow: 'hidden'
              }}
            >
              <button
                type="button"
                onClick={() => setSelectedFolderFilter(folder.id)}
                style={{
                  padding: '5px 8px 5px 11px',
                  fontSize: '11px',
                  fontWeight: 800,
                  border: 'none',
                  background: 'transparent',
                  color: isSelected ? folder.color : 'var(--text-main)',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer'
                }}
              >
                {folder.icon} {folder.name}
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingDeleteFolder(folder)}
                aria-label={`${folder.name} klasörünü sil`}
                title={`"${folder.name}" klasörünü sil (notlar korunur)`}
                style={{
                  padding: '4px 7px 4px 2px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setShowFolderForm(prev => !prev)}
          style={{
            padding: '5px 10px',
            borderRadius: '999px',
            fontSize: '11px',
            fontWeight: 700,
            border: '1px dashed var(--border)',
            background: 'transparent',
            color: 'var(--text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            cursor: 'pointer'
          }}
        >
          <FolderPlus size={13} /> Klasör
        </button>
      </div>

      {pendingDeleteFolder && (
        <div
          role="alertdialog"
          aria-label="Klasör silme onayı"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '8px 12px',
            borderRadius: '10px',
            border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
            background: 'var(--rose-bg)',
            fontSize: '12px',
            color: 'var(--text-main)'
          }}
        >
          <span>
            🗑️ <strong>{pendingDeleteFolder.name}</strong> klasörü silinsin mi?{' '}
            <span style={{ color: 'var(--text-muted)' }}>(İçindeki notlar silinmez, klasörsüz olarak korunur.)</span>
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleDeleteFolder(pendingDeleteFolder)}
              style={{
                padding: '5px 11px',
                borderRadius: '8px',
                border: 'none',
                background: 'var(--rose)',
                color: 'var(--primary-contrast)',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              {actionBusy ? 'Siliniyor...' : 'Klasörü Sil'}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setPendingDeleteFolder(null)}
              className="btn-subtle"
              style={{ padding: '5px 10px', fontSize: '11px', fontWeight: 700 }}
            >
              İptal
            </button>
          </div>
        </div>
      )}

      {showFolderForm && (
        <form autoComplete="off" onSubmit={handleCreateFolder} style={{ display: 'flex', gap: '8px', maxWidth: '360px' }}>
          <input
            type="text"
            value={newFolderName}
            onChange={e => setNewFolderName(e.target.value)}
            placeholder="Yeni klasör adı..."
            className="input"
            style={{ flex: 1, fontSize: '12px' }}
          />
          <button type="submit" disabled={actionBusy} className="btn-primary" style={{ padding: '6px 12px', fontSize: '12px', fontWeight: 800 }}>
            {actionBusy ? '...' : 'Ekle'}
          </button>
        </form>
      )}

      {/* Ana Yerleşim: Sol Liste + Sağ Editör */}
      <div className="notes-split-grid">
        {/* SOL SÜTUN: Not Listesi */}
        <div className={`notes-list-pane card ${isMobileEditorOpen ? 'is-mobile-hidden' : ''}`} style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Notlarda veya etiketlerde ara..."
              className="input"
              style={{ width: '100%', paddingLeft: '30px', fontSize: '12px' }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '66vh', overflowY: 'auto' }}>
            {filteredNotes.length === 0 ? (
              <div style={{ padding: '28px 12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                Bu görünümde henüz not yok. &quot;Bugünün Notu&quot; ile başlayabilir veya yukarıdan bir şablon seçebilirsiniz.
              </div>
            ) : (
              filteredNotes.map(n => {
                const isSelected = n.id === activeNoteId;
                const tags = parseTagsJson(n.tags_json);
                const noteStats = computeNoteStats(n.content);
                const backlinksCount = backlinksCountByNoteId.get(n.id) || 0;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleSelectNote(n)}
                    style={{
                      width: '100%',
                      minWidth: 0,
                      overflow: 'hidden',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: `1px solid ${isSelected ? 'var(--border-strong)' : 'var(--border)'}`,
                      background: isSelected ? 'var(--surface-active)' : 'var(--surface-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {n.is_pinned === 1 && '📌 '}
                        {n.title}
                      </span>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', flexShrink: 0 }}>
                        {n.is_family_shared === 1 ? '👨‍👩‍👧' : '🔒'}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {extractNoteSnippet(n.content, 72) || 'Boş içerik...'}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', fontSize: '10px', color: 'var(--text-muted)' }}>
                      <span>
                        {toTurkeyDay(n.updated_at) || ''} • {estimateReadingMinutes(n.content)} dk
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {backlinksCount > 0 && (
                          <span style={{ color: 'var(--indigo)', fontWeight: 700 }} title={`${backlinksCount} geri bağlantı`}>
                            🔗 {backlinksCount}
                          </span>
                        )}
                        {noteStats.totalTasks > 0 && (
                          <span style={{ color: noteStats.completedTasks === noteStats.totalTasks ? 'var(--emerald)' : 'var(--indigo)', fontWeight: 700 }}>
                            ☑ {noteStats.completedTasks}/{noteStats.totalTasks}
                          </span>
                        )}
                        {tags.length > 0 && <span>#{tags[0]}</span>}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* SAĞ SÜTUN: Markdown Editör, Önizleme & Backlinks */}
        <div className={`notes-editor-pane card ${!isMobileEditorOpen ? 'is-mobile-hidden' : ''}`} style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {!activeNote ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              Düzenlemek için soldan bir not seçin veya yukarıdan &quot;Bugünün Notu&quot; oluşturun.
            </div>
          ) : (
            <>
              {/* Editör Üst Bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setIsMobileEditorOpen(false)}
                    className="notes-mobile-back-btn btn-subtle"
                    style={{ display: 'none', padding: '5px 10px', fontSize: '11px', fontWeight: 800, alignItems: 'center', gap: '4px' }}
                  >
                    <ArrowLeft size={14} /> Liste
                  </button>

                  {/* Auto-save canlı durum göstergesi */}
                  <span
                    aria-live="polite"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '4px 9px',
                      borderRadius: '999px',
                      background:
                        saveStatus === 'error'
                          ? 'var(--rose-bg)'
                          : saveStatus === 'dirty' || saveStatus === 'saving'
                            ? 'var(--amber-bg)'
                            : 'var(--emerald-bg)',
                      color:
                        saveStatus === 'error'
                          ? 'var(--rose)'
                          : saveStatus === 'dirty' || saveStatus === 'saving'
                            ? 'var(--amber)'
                            : 'var(--emerald)'
                    }}
                  >
                    {saveStatus === 'saving' && <Loader2 size={12} className="animate-spin" />}
                    {saveStatus === 'saved' && <CheckCircle2 size={12} />}
                    {saveStatus === 'error' && <AlertCircle size={12} />}
                    {saveStatus === 'dirty' && <Sparkles size={12} />}
                    <span>
                      {saveStatus === 'saving'
                        ? 'Kaydediliyor...'
                        : saveStatus === 'dirty'
                          ? 'Değişiklikler bekleniyor...'
                          : saveStatus === 'error'
                            ? 'Kayıt hatası'
                            : 'Otomatik kaydedildi'}
                    </span>
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginLeft: 'auto', alignItems: 'center' }}>
                  {/* 3'lü Görünüm Seçici */}
                  <div
                    role="group"
                    aria-label="Görünüm modu"
                    style={{
                      display: 'inline-flex',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)',
                      padding: '2px',
                      gap: '2px'
                    }}
                  >
                    {[
                      { id: 'edit' as const, label: 'Düzenle', Icon: Edit3 },
                      { id: 'split' as const, label: 'Bölünmüş', Icon: Columns2 },
                      { id: 'preview' as const, label: 'Önizle', Icon: Eye }
                    ].map(mode => {
                      const active = viewMode === mode.id;
                      const ModeIcon = mode.Icon;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setViewMode(mode.id)}
                          style={{
                            padding: '4px 9px',
                            borderRadius: '6px',
                            border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                            background: active ? 'var(--surface-active)' : 'transparent',
                            color: active ? 'var(--text-main)' : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            cursor: 'pointer'
                          }}
                        >
                          <ModeIcon size={12} />
                          <span>{mode.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={analyzingNote || actionBusy}
                    onClick={() => void handleAnalyzeActiveNote()}
                    title="Aktif notu AI ile özetle, aksiyon/etiket/bağlantı önerisi al (onay kalkanlı)"
                    style={{
                      padding: '6px 10px',
                      fontSize: '11px',
                      fontWeight: 800,
                      borderRadius: '8px',
                      border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)',
                      background: 'var(--indigo-bg)',
                      color: 'var(--indigo)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      cursor: 'pointer'
                    }}
                  >
                    {analyzingNote ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    <span>{analyzingNote ? 'Analiz...' : 'AI Analiz'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleInsertDailyDigest()}
                    className="btn-subtle"
                    title="Bugünün görev ve okuma özetini nota ekle"
                    style={{ padding: '6px 9px', fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RefreshCw size={12} />
                    <span>Gün Özeti</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !draftFamilyShared;
                      setDraftFamilyShared(nextVal);
                      markDirtyAndScheduleSave({ familyShared: nextVal });
                    }}
                    style={{
                      padding: '6px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: '8px',
                      border: `1px solid ${draftFamilyShared ? 'color-mix(in oklab, var(--emerald) 30%, transparent)' : 'var(--border)'}`,
                      background: draftFamilyShared ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                      color: draftFamilyShared ? 'var(--emerald)' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      cursor: 'pointer'
                    }}
                  >
                    {draftFamilyShared ? <Users size={13} /> : <Lock size={13} />}
                    <span>{draftFamilyShared ? 'Aileyle Paylaşılıyor' : 'Kişisel'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="btn-subtle"
                    style={{ padding: '6px 9px', fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    title="Aktif notu .md olarak indir"
                  >
                    <Download size={13} />
                    <span>.md</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="btn-subtle"
                    style={{ padding: '6px 9px', fontSize: '11px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    title="Aktif notu A4 PDF olarak dışa aktar"
                  >
                    <FileDown size={13} />
                    <span>PDF</span>
                  </button>
                  <button type="button" disabled={actionBusy} onClick={() => void handleTogglePin(activeNote.id)} className="btn-subtle" style={{ padding: '6px 8px' }} title="Sabitle">
                    <Pin size={14} />
                  </button>
                  <button type="button" disabled={actionBusy} onClick={() => void handleToggleArchive(activeNote.id)} className="btn-subtle" style={{ padding: '6px 8px' }} title="Arşivle">
                    <Archive size={14} />
                  </button>
                  {pendingDeleteNoteId === activeNote.id ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleDeleteNote(activeNote.id)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: '7px',
                          border: 'none',
                          background: 'var(--rose)',
                          color: 'var(--primary-contrast)',
                          fontSize: '11px',
                          fontWeight: 800,
                          cursor: actionBusy ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {actionBusy ? '...' : 'Sil'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setPendingDeleteNoteId(null)}
                        className="btn-subtle"
                        style={{ padding: '5px 7px', fontSize: '11px', fontWeight: 700 }}
                      >
                        İptal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setPendingDeleteNoteId(activeNote.id)}
                      className="btn-subtle"
                      style={{ padding: '6px 8px', color: 'var(--rose)' }}
                      title="Sil"
                      aria-label="Notu sil"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saveStatus === 'saving'}
                    onClick={() => void flushSave({ showFeedback: true })}
                    className="btn-primary"
                    title="Anında kaydet (Ctrl/Cmd + S)"
                    style={{ width: 'auto', padding: '6px 12px', fontSize: '12px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Save size={14} />
                    <span>{saveStatus === 'saving' ? 'Kaydediliyor...' : 'Kaydet'}</span>
                  </button>
                </div>
              </div>

              {/* Faz 3: Onay Kalkanlı AI Analiz Paneli */}
              {aiReview && aiReview.noteId === activeNote.id && (
                <NoteAiAnalysisReviewPanel
                  analysis={aiReview.analysis}
                  modelName={aiReview.model}
                  sendingTasks={promotingAiTasks}
                  onApplyToNote={handleApplyAiReviewToNote}
                  onPromoteApprovedTasks={handlePromoteApprovedAiTasks}
                  onClose={() => setAiReview(null)}
                />
              )}

              {/* Başlık & Meta */}
              <input
                type="text"
                value={draftTitle}
                onChange={e => {
                  setDraftTitle(e.target.value);
                  markDirtyAndScheduleSave({ title: e.target.value });
                }}
                placeholder="Not başlığı..."
                style={{
                  border: 'none',
                  borderBottom: '1px solid var(--border)',
                  padding: '6px 2px',
                  fontSize: '18px',
                  fontWeight: 900,
                  background: 'transparent',
                  color: 'var(--text-main)',
                  outline: 'none'
                }}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '6px' }}>
                <input
                  type="text"
                  value={draftTagsInput}
                  onChange={e => {
                    setDraftTagsInput(e.target.value);
                    markDirtyAndScheduleSave({ tagsInput: e.target.value });
                  }}
                  placeholder="Etiketler (virgülle: fikir, okuma)"
                  className="input"
                  style={{ fontSize: '11px' }}
                />
                <select
                  value={draftFolderId}
                  onChange={e => {
                    setDraftFolderId(e.target.value);
                    markDirtyAndScheduleSave({ folderId: e.target.value });
                  }}
                  className="input"
                  style={{ fontSize: '11px' }}
                >
                  <option value="">Klasörsüz</option>
                  {folders.map(f => (
                    <option key={f.id} value={f.id}>{f.icon} {f.name}</option>
                  ))}
                </select>
                <select
                  value={draftLinkedBookId}
                  onChange={e => {
                    setDraftLinkedBookId(e.target.value);
                    markDirtyAndScheduleSave({ linkedBookId: e.target.value });
                  }}
                  className="input"
                  style={{ fontSize: '11px' }}
                >
                  <option value="">📚 Kitap Bağla (Yok)</option>
                  {linkableBooks.map(b => (
                    <option key={b.id} value={b.id}>📚 {b.title}</option>
                  ))}
                </select>
                <select
                  value={draftLinkedTaskId}
                  onChange={e => {
                    setDraftLinkedTaskId(e.target.value);
                    markDirtyAndScheduleSave({ linkedTaskId: e.target.value });
                  }}
                  className="input"
                  style={{ fontSize: '11px' }}
                >
                  <option value="">✅ Görev Bağla (Yok)</option>
                  {linkableTasks.map(t => (
                    <option key={t.id} value={t.id}>✅ {t.title}</option>
                  ))}
                </select>
                <select
                  value={draftLinkedFundId}
                  onChange={e => {
                    setDraftLinkedFundId(e.target.value);
                    markDirtyAndScheduleSave({ linkedFundId: e.target.value });
                  }}
                  className="input"
                  style={{ fontSize: '11px' }}
                >
                  <option value="">🎯 Hedef Bağla (Yok)</option>
                  {linkableFunds.map(f => (
                    <option key={f.id} value={f.id}>🎯 {f.name}</option>
                  ))}
                </select>
              </div>

              {/* Zenginleştirilmiş Yatay Markdown Araç Çubuğu */}
              {viewMode !== 'preview' && (
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', paddingBottom: '2px', alignItems: 'center' }}>
                  {[
                    { key: 'h1', label: 'H1', title: 'Ana Başlık', onClick: () => handleInsertLinePrefix('# ') },
                    { key: 'h2', label: 'H2', title: 'Alt Başlık', onClick: () => handleInsertLinePrefix('## ') },
                    { key: 'bold', icon: <Bold size={12} />, title: 'Kalın (Ctrl/Cmd+B)', onClick: () => handleWrapSelection('**', '**', 'kalın') },
                    { key: 'italic', icon: <Italic size={12} />, title: 'İtalik (Ctrl/Cmd+I)', onClick: () => handleWrapSelection('*', '*', 'italik') },
                    { key: 'code', icon: <Code2 size={12} />, title: 'Kod Bloğu', onClick: () => handleInsertBlockSnippet('```\n\n```', 4) },
                    { key: 'link', icon: <Link2 size={12} />, title: 'Web Bağlantısı (Ctrl/Cmd+K)', onClick: () => handleWrapSelection('[', '](https://)', 'bağlantı') },
                    { key: 'wikilink', icon: <GitBranch size={12} />, label: '[[Not Bağla', title: 'Başka bir nota çift yönlü bağlantı ekle', onClick: handleTriggerWikiLinkInput },
                    { key: 'quote', icon: <Quote size={12} />, title: 'Alıntı', onClick: () => handleInsertLinePrefix('> ') },
                    { key: 'bullet', icon: <List size={12} />, title: 'Madde Listesi', onClick: () => handleInsertLinePrefix('- ') },
                    { key: 'ordered', icon: <ListOrdered size={12} />, title: 'Numaralı Liste', onClick: () => handleInsertLinePrefix('1. ') },
                    { key: 'todo', icon: <CheckSquare size={12} />, label: 'Görev', title: 'Görev Kutusu', onClick: () => handleInsertLinePrefix('- [ ] ') },
                    {
                      key: 'table',
                      icon: <Table2 size={12} />,
                      label: 'Tablo',
                      title: 'Tablo Ekle',
                      onClick: () => handleInsertBlockSnippet('| Kriter | Değer |\n| --- | --- |\n|  |  |', 34)
                    },
                    { key: 'hr', icon: <Minus size={12} />, title: 'Yatay Çizgi', onClick: () => handleInsertBlockSnippet('---\n') }
                  ].map(tool => (
                    <button
                      key={tool.key}
                      type="button"
                      title={tool.title}
                      onClick={tool.onClick}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: tool.key === 'wikilink' ? '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)' : '1px solid var(--border)',
                        background: tool.key === 'wikilink' ? 'var(--indigo-bg)' : 'var(--surface-subtle)',
                        color: tool.key === 'wikilink' ? 'var(--indigo)' : 'var(--text-main)',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {tool.icon}
                      {tool.label && <span>{tool.label}</span>}
                    </button>
                  ))}

                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: '10px',
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      paddingLeft: '6px'
                    }}
                  >
                    <kbd style={{ padding: '1px 4px', borderRadius: '4px', border: '1px solid var(--border)', fontWeight: 700 }}>/</kbd> blok •{' '}
                    <kbd style={{ padding: '1px 4px', borderRadius: '4px', border: '1px solid var(--border)', fontWeight: 700 }}>[[</kbd> not bağla
                  </span>
                </div>
              )}

              {/* Editör / Bölünmüş / Önizleme Çalışma Yüzeyi */}
              <div className={`notes-workspace ${viewMode === 'split' ? 'is-split' : ''}`}>
                {viewMode !== 'preview' && (
                  <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
                    <textarea
                      ref={textareaRef}
                      value={draftContent}
                      onChange={handleEditorChange}
                      onKeyDown={handleEditorKeyDown}
                      onClick={e => syncInlinePopovers(e.currentTarget.value, e.currentTarget.selectionStart)}
                      onBlur={() => {
                        setTimeout(() => {
                          setSlashState(null);
                          setWikiState(null);
                        }, 160);
                      }}
                      placeholder={'Markdown notunuzu yazın...\n"/" ile blok ekleyin • "[[" yazarak diğer notlara çift yönlü bağlanın'}
                      rows={16}
                      style={{
                        width: '100%',
                        minHeight: '380px',
                        padding: '12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        fontSize: '13px',
                        lineHeight: 1.6,
                        resize: 'vertical',
                        fontFamily: 'inherit'
                      }}
                    />

                    {/* Wiki-Link ([[) Otomatik Tamamlama Popover */}
                    {wikiState && (
                      <div
                        role="listbox"
                        aria-label="Not bağlantısı ekle"
                        style={{
                          position: 'absolute',
                          left: '12px',
                          bottom: '12px',
                          width: 'min(340px, calc(100% - 24px))',
                          maxHeight: '240px',
                          overflowY: 'auto',
                          borderRadius: '10px',
                          border: '1px solid var(--border-strong)',
                          background: 'var(--surface)',
                          boxShadow: 'var(--shadow-lg)',
                          zIndex: 35,
                          padding: '6px'
                        }}
                      >
                        <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', padding: '3px 8px 6px', display: 'flex', justifyContent: 'space-between' }}>
                          <span>NOTA BAĞLAN ({wikiState.query ? `[[${wikiState.query}` : '[['})</span>
                          <span>↑↓ Enter</span>
                        </div>
                        {wikiLinkSuggestions.length === 0 ? (
                          <div style={{ padding: '10px 8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                            Bağlanacak başka not yok — yeni bir başlık yazın.
                          </div>
                        ) : (
                          wikiLinkSuggestions.map((item, idx) => {
                            const selected = idx === wikiSelectedIndex;
                            return (
                              <button
                                key={`${item.id}-${item.title}`}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onMouseDown={e => {
                                  e.preventDefault();
                                  applyWikiLinkSelection(item.title);
                                }}
                                onMouseEnter={() => setWikiSelectedIndex(idx)}
                                style={{
                                  width: '100%',
                                  textAlign: 'left',
                                  padding: '7px 8px',
                                  borderRadius: '7px',
                                  border: 'none',
                                  background: selected ? 'var(--surface-active)' : 'transparent',
                                  color: 'var(--text-main)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px'
                                }}
                              >
                                {item.isNew ? (
                                  <PlusCircle size={14} style={{ color: 'var(--amber)', flexShrink: 0 }} />
                                ) : (
                                  <Link2 size={14} style={{ color: 'var(--indigo)', flexShrink: 0 }} />
                                )}
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div style={{ fontSize: '12px', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {item.isNew ? `Yeni not bağlantısı: [[${item.title}]]` : item.title}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Slash (/) Komut Menüsü Popover */}
                    {slashState && !wikiState && (
                      <div
                        role="listbox"
                        aria-label="Hızlı Markdown komutları"
                        style={{
                          position: 'absolute',
                          left: '12px',
                          bottom: '12px',
                          width: 'min(320px, calc(100% - 24px))',
                          maxHeight: '240px',
                          overflowY: 'auto',
                          borderRadius: '10px',
                          border: '1px solid var(--border-strong)',
                          background: 'var(--surface)',
                          boxShadow: 'var(--shadow-lg)',
                          zIndex: 30,
                          padding: '6px'
                        }}
                      >
                        <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', padding: '3px 8px 6px', display: 'flex', justifyContent: 'space-between' }}>
                          <span>SLASH KOMUTLARI ({slashState.query ? `/${slashState.query}` : '/'})</span>
                          <span>↑↓ Enter</span>
                        </div>
                        {filteredSlashCommands.length === 0 ? (
                          <div style={{ padding: '10px 8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                            Eşleşen komut bulunamadı.
                          </div>
                        ) : (
                          filteredSlashCommands.map((cmd, idx) => {
                            const selected = idx === slashSelectedIndex;
                            return (
                              <button
                                key={cmd.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onMouseDown={e => {
                                  e.preventDefault();
                                  applySlashCommand(cmd);
                                }}
                                onMouseEnter={() => setSlashSelectedIndex(idx)}
                                style={{
                                  width: '100%',
                                  textAlign: 'left',
                                  padding: '7px 8px',
                                  borderRadius: '7px',
                                  border: 'none',
                                  background: selected ? 'var(--surface-active)' : 'transparent',
                                  color: 'var(--text-main)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '9px'
                                }}
                              >
                                <span
                                  style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '6px',
                                    background: 'var(--surface-subtle)',
                                    border: '1px solid var(--border)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '11px',
                                    fontWeight: 900,
                                    color: 'var(--indigo)',
                                    flexShrink: 0
                                  }}
                                >
                                  {cmd.icon}
                                </span>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div style={{ fontSize: '12px', fontWeight: 800, display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                                    <span>{cmd.label}</span>
                                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>/{cmd.command}</span>
                                  </div>
                                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {cmd.description}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}

                {viewMode !== 'edit' && (
                  <div
                    style={{
                      minHeight: '380px',
                      padding: '14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)',
                      overflowY: 'auto'
                    }}
                  >
                    <MarkdownRenderer
                      content={draftContent}
                      onToggleChecklist={handleToggleChecklistInPreview}
                      onWikiLinkClick={target => void handleWikiLinkNavigateOrCreate(target)}
                      existingNoteTitleKeys={existingNoteTitleKeys}
                      onPromoteChecklistToTask={(lineIndex, text, checked) =>
                        void handlePromoteChecklistToTask(lineIndex, text, checked)
                      }
                      promotingLineIndex={promotingLineIndex}
                    />
                  </div>
                )}
              </div>

              {/* Faz 2: Çift Yönlü Bağlantılar (Backlinks & Giden Bağlantılar) Paneli */}
              {(activeBacklinks.length > 0 || activeOutgoingLinks.length > 0) && (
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
                  {activeOutgoingLinks.length > 0 && (
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <GitBranch size={12} style={{ color: 'var(--indigo)' }} />
                        <span>Giden Bağlantılar ({activeOutgoingLinks.length})</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {activeOutgoingLinks.map(link => (
                          <button
                            key={link.target}
                            type="button"
                            onClick={() => void handleWikiLinkNavigateOrCreate(link.target)}
                            style={{
                              padding: '4px 9px',
                              borderRadius: '999px',
                              border: link.targetNoteId
                                ? '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)'
                                : '1px dashed color-mix(in oklab, var(--amber) 45%, transparent)',
                              background: link.targetNoteId
                                ? 'var(--indigo-bg)'
                                : 'var(--amber-bg)',
                              color: link.targetNoteId ? 'var(--indigo)' : 'var(--amber)',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            {link.targetNoteId ? <ArrowUpRight size={11} /> : <PlusCircle size={11} />}
                            <span>{link.targetNoteTitle || link.target}</span>
                            {!link.targetNoteId && <span style={{ fontSize: '10px', opacity: 0.85 }}>(oluştur)</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeBacklinks.length > 0 && (
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Link2 size={12} style={{ color: 'var(--emerald)' }} />
                        <span>Bu Nota Bağlananlar — Backlinks ({activeBacklinks.length})</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {activeBacklinks.map(bl => {
                          const targetObj = notesList.find(n => n.id === bl.noteId);
                          return (
                            <button
                              key={bl.noteId}
                              type="button"
                              onClick={() => targetObj && void handleSelectNote(targetObj)}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '7px 10px',
                                borderRadius: '8px',
                                border: '1px solid var(--border)',
                                background: 'var(--surface)',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px'
                              }}
                            >
                              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--indigo)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>🔗 {bl.noteTitle}</span>
                                {bl.updatedAt && (
                                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                    {toTurkeyDay(bl.updatedAt)}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {bl.snippet}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Alt İstatistik & Durum Çubuğu */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  paddingTop: '4px',
                  borderTop: '1px solid var(--border)',
                  fontSize: '11px',
                  color: 'var(--text-muted)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <span>{activeStats.words} kelime</span>
                  <span>{activeStats.chars} karakter</span>
                  <span>~{activeStats.readingMinutes} dk okuma</span>
                  {activeStats.totalTasks > 0 && (
                    <span style={{ color: activeStats.completedTasks === activeStats.totalTasks ? 'var(--emerald)' : 'var(--indigo)', fontWeight: 800 }}>
                      ☑ {activeStats.completedTasks}/{activeStats.totalTasks} görev tamamlandı
                    </span>
                  )}
                  {(activeBacklinks.length > 0 || activeOutgoingLinks.length > 0) && (
                    <span style={{ color: 'var(--indigo)', fontWeight: 700 }}>
                      🔗 {activeBacklinks.length} gelen • {activeOutgoingLinks.length} giden
                    </span>
                  )}
                </div>
                <span style={{ fontSize: '10px' }}>
                  Ctrl/Cmd+B kalın • Ctrl/Cmd+I italik • Ctrl/Cmd+S kaydet
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      <style jsx>{`
        .notes-split-grid {
          display: grid;
          grid-template-columns: minmax(250px, 300px) minmax(0, 1fr);
          gap: 14px;
          align-items: start;
        }
        .notes-list-pane,
        .notes-editor-pane {
          min-width: 0;
          max-width: 100%;
          overflow: hidden;
        }
        .notes-workspace {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
          min-width: 0;
        }
        .notes-workspace.is-split {
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        }
        @media (max-width: 1080px) {
          .notes-workspace.is-split {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 959px) {
          .notes-split-grid {
            grid-template-columns: 1fr;
          }
          .is-mobile-hidden {
            display: none !important;
          }
          .notes-mobile-back-btn {
            display: inline-flex !important;
          }
        }
      `}</style>
    </div>
  );
}
