import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { notes, noteFolders, books, tasks, sinkingFunds, readingSessions } from '@/db/schema';
import { eq, and, or, desc, asc } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate, formatTurkishDisplayDate, toTurkeyDay } from '@/lib/date-utils';
import {
  parseTagsJson,
  buildDailyNoteTemplate,
  buildDailyDigestSection,
  cleanChecklistTaskTitle,
  DailyDigestInput
} from '@/lib/notes-utils';

async function gatherDailyDigestInput(userId: string, familyId: string): Promise<DailyDigestInput> {
  const todayIso = getTodayTurkeyDate();
  const displayDate = formatTurkishDisplayDate(todayIso, false);

  const [userTasks, todayReadings] = await Promise.all([
    db
      .select({
        title: tasks.title,
        status: tasks.status,
        due_date: tasks.due_date,
        is_mit: tasks.is_mit,
        completed_at: tasks.completed_at
      })
      .from(tasks)
      .where(or(eq(tasks.user_id, userId), and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1))))
      .orderBy(desc(tasks.is_mit), desc(tasks.created_at))
      .limit(120),
    db
      .select({
        pages_read: readingSessions.pages_read,
        duration_minutes: readingSessions.duration_minutes
      })
      .from(readingSessions)
      .where(and(eq(readingSessions.user_id, userId), eq(readingSessions.session_date, todayIso)))
  ]);

  const pendingTasks = userTasks
    .filter(t => t.status !== 'completed' && (t.due_date === todayIso || t.is_mit === 1))
    .map(t => ({ title: t.title, isMit: t.is_mit === 1 }));

  const completedTasksToday = userTasks
    .filter(t => t.status === 'completed' && toTurkeyDay(t.completed_at) === todayIso)
    .map(t => ({ title: t.title }));

  let pagesReadToday = 0;
  let readingMinutesToday = 0;
  for (const r of todayReadings) {
    pagesReadToday += Number(r.pages_read || 0);
    readingMinutesToday += Number(r.duration_minutes || 0);
  }

  return {
    todayIso,
    displayDate,
    pendingTasks,
    completedTasksToday,
    readingMinutesToday,
    pagesReadToday
  };
}

function getVisibleNotesCondition(userId: string, familyId: string) {
  return or(
    eq(notes.user_id, userId),
    and(eq(notes.family_id, familyId), eq(notes.is_family_shared, 1))
  );
}

async function validateNoteReferences(
  userId: string,
  familyId: string,
  refs: {
    folder_id?: string | null;
    linked_book_id?: string | null;
    linked_task_id?: string | null;
    linked_sinking_fund_id?: string | null;
  }
): Promise<string | null> {
  if (refs.folder_id) {
    const f = (
      await db
        .select({ id: noteFolders.id })
        .from(noteFolders)
        .where(and(eq(noteFolders.id, refs.folder_id), eq(noteFolders.user_id, userId)))
        .limit(1)
    )[0];
    if (!f) return 'Seçilen klasör bulunamadı veya size ait değil.';
  }
  if (refs.linked_book_id) {
    const b = (
      await db
        .select({ id: books.id })
        .from(books)
        .where(and(eq(books.id, refs.linked_book_id), or(eq(books.user_id, userId), and(eq(books.family_id, familyId), eq(books.is_family_shared, 1)))))
        .limit(1)
    )[0];
    if (!b) return 'Bağlanan kitap bulunamadı veya erişim yetkiniz yok.';
  }
  if (refs.linked_task_id) {
    const t = (
      await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, refs.linked_task_id), or(eq(tasks.user_id, userId), and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1)))))
        .limit(1)
    )[0];
    if (!t) return 'Bağlanan görev bulunamadı veya erişim yetkiniz yok.';
  }
  if (refs.linked_sinking_fund_id) {
    const sf = (
      await db
        .select({ id: sinkingFunds.id })
        .from(sinkingFunds)
        .where(and(eq(sinkingFunds.id, refs.linked_sinking_fund_id), or(eq(sinkingFunds.user_id, userId), and(eq(sinkingFunds.family_id, familyId), eq(sinkingFunds.is_family_shared, 1)))))
        .limit(1)
    )[0];
    if (!sf) return 'Bağlanan birikim hedefi bulunamadı veya erişim yetkiniz yok.';
  }
  return null;
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }
    const familyId = user.family_id || `fam-${user.id}`;

    const [noteRows, folderRows, bookRows, taskRows, fundRows] = await Promise.all([
      db
        .select()
        .from(notes)
        .where(getVisibleNotesCondition(user.id, familyId))
        .orderBy(desc(notes.is_pinned), desc(notes.updated_at)),
      db
        .select()
        .from(noteFolders)
        .where(eq(noteFolders.user_id, user.id))
        .orderBy(asc(noteFolders.name)),
      db
        .select({ id: books.id, title: books.title })
        .from(books)
        .where(or(eq(books.user_id, user.id), and(eq(books.family_id, familyId), eq(books.is_family_shared, 1))))
        .limit(100),
      db
        .select({ id: tasks.id, title: tasks.title })
        .from(tasks)
        .where(or(eq(tasks.user_id, user.id), and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1))))
        .limit(100),
      db
        .select({ id: sinkingFunds.id, name: sinkingFunds.name })
        .from(sinkingFunds)
        .where(or(eq(sinkingFunds.user_id, user.id), and(eq(sinkingFunds.family_id, familyId), eq(sinkingFunds.is_family_shared, 1))))
        .limit(50)
    ]);

    return NextResponse.json({
      success: true,
      data: {
        notes: noteRows,
        folders: folderRows,
        linkableBooks: bookRows,
        linkableTasks: taskRows,
        linkableFunds: fundRows
      }
    });
  } catch (error: unknown) {
    console.error('Notes GET Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const { action = 'create_note' } = body;
    const now = new Date().toISOString();
    const familyId = user.family_id || `fam-${user.id}`;

    if (action === 'create_folder') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) return NextResponse.json({ success: false, error: 'Klasör adı zorunludur.' }, { status: 400 });
      const id = `nf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await db.insert(noteFolders).values({
        id,
        user_id: user.id,
        family_id: familyId,
        name,
        icon: body.icon || '📁',
        color: body.color || '#6366F1',
        created_at: now,
        updated_at: now
      });
      return NextResponse.json({ success: true, id, message: `📁 "${name}" klasörü oluşturuldu.` });
    }

    if (action === 'delete_folder') {
      const folderId = body.folder_id || body.id;
      if (!folderId) return NextResponse.json({ success: false, error: 'Klasör ID gereklidir.' }, { status: 400 });
      await db.delete(noteFolders).where(and(eq(noteFolders.id, folderId), eq(noteFolders.user_id, user.id)));
      return NextResponse.json({ success: true, message: '🗑️ Klasör silindi (notlar korundu).' });
    }

    if (action === 'create_note' || action === 'import_from_quote') {
      const refErr = await validateNoteReferences(user.id, familyId, {
        folder_id: body.folder_id || null,
        linked_book_id: body.linked_book_id || null,
        linked_task_id: body.linked_task_id || null,
        linked_sinking_fund_id: body.linked_sinking_fund_id || null
      });
      if (refErr) {
        return NextResponse.json({ success: false, error: refErr }, { status: 403 });
      }

      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Başlıksız Not';
      const content = typeof body.content === 'string' ? body.content : '';
      const tags = Array.isArray(body.tags) ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [];
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const newNote = {
        id,
        user_id: user.id,
        family_id: familyId,
        folder_id: body.folder_id || null,
        title,
        content,
        tags_json: JSON.stringify(tags),
        is_pinned: body.is_pinned ? 1 : 0,
        is_archived: 0,
        is_family_shared: body.is_family_shared === 1 ? 1 : 0,
        linked_book_id: body.linked_book_id || null,
        linked_task_id: body.linked_task_id || null,
        linked_sinking_fund_id: body.linked_sinking_fund_id || null,
        created_at: now,
        updated_at: now
      };

      await db.insert(notes).values(newNote);

      return NextResponse.json({
        success: true,
        id,
        note: newNote,
        message: action === 'import_from_quote' ? '📝 Alıntı İkinci Beyin notlarına aktarıldı!' : '📝 Not kaydedildi!'
      });
    }

    if (action === 'open_or_create_daily_note') {
      const todayIso = getTodayTurkeyDate();
      const userNotes = await db
        .select()
        .from(notes)
        .where(and(eq(notes.user_id, user.id), eq(notes.is_archived, 0)))
        .orderBy(desc(notes.updated_at));

      const existingDaily = userNotes.find(n => {
        const tags = parseTagsJson(n.tags_json).map(t => t.toLocaleLowerCase('tr-TR'));
        const hasDailyTag = tags.includes('gunluk') && tags.includes(todayIso);
        const hasDailyTitle = n.title.includes(todayIso) && n.title.toLocaleLowerCase('tr-TR').includes('günlük');
        return hasDailyTag || hasDailyTitle;
      });

      if (existingDaily) {
        return NextResponse.json({
          success: true,
          created: false,
          id: existingDaily.id,
          note: existingDaily,
          message: `📅 Bugünün notu (${todayIso}) açıldı.`
        });
      }

      const digestInput = await gatherDailyDigestInput(user.id, familyId);
      const dailyTemplate = buildDailyNoteTemplate(digestInput);
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const newDailyNote = {
        id,
        user_id: user.id,
        family_id: familyId,
        folder_id: null,
        title: dailyTemplate.title,
        content: dailyTemplate.content,
        tags_json: JSON.stringify(dailyTemplate.tags),
        is_pinned: 0,
        is_archived: 0,
        is_family_shared: 0,
        linked_book_id: null,
        linked_task_id: null,
        linked_sinking_fund_id: null,
        created_at: now,
        updated_at: now
      };

      await db.insert(notes).values(newDailyNote);

      return NextResponse.json({
        success: true,
        created: true,
        id,
        note: newDailyNote,
        message: `📅 Bugünün Günlük Notu (${todayIso}) oluşturuldu!`
      });
    }

    if (action === 'get_daily_digest') {
      const digestInput = await gatherDailyDigestInput(user.id, familyId);
      const markdownSection = buildDailyDigestSection(digestInput);
      return NextResponse.json({
        success: true,
        markdown: markdownSection,
        todayIso: digestInput.todayIso,
        message: '🔄 Bugünün özeti nota eklendi.'
      });
    }

    const noteId = body.id || body.note_id;
    if (!noteId || typeof noteId !== 'string') {
      return NextResponse.json({ success: false, error: 'Not ID gereklidir.' }, { status: 400 });
    }

    const targetNote = (
      await db
        .select()
        .from(notes)
        .where(and(eq(notes.id, noteId), getVisibleNotesCondition(user.id, familyId)))
        .limit(1)
    )[0];

    if (!targetNote) {
      return NextResponse.json({ success: false, error: 'Not bulunamadı veya yetkiniz yok.' }, { status: 404 });
    }

    if (action === 'toggle_pin') {
      const nextPin = targetNote.is_pinned === 1 ? 0 : 1;
      await db.update(notes).set({ is_pinned: nextPin, updated_at: now }).where(eq(notes.id, noteId));
      return NextResponse.json({ success: true, message: nextPin === 1 ? '📌 Not sabitlendi.' : '📌 Sabitleme kaldırıldı.' });
    }

    if (action === 'toggle_archive') {
      const nextArch = targetNote.is_archived === 1 ? 0 : 1;
      await db.update(notes).set({ is_archived: nextArch, updated_at: now }).where(eq(notes.id, noteId));
      return NextResponse.json({ success: true, message: nextArch === 1 ? '📦 Not arşivlendi.' : '✅ Not arşivden çıkarıldı.' });
    }

    if (action === 'update_note') {
      const nextFolderId = body.folder_id !== undefined ? (body.folder_id || null) : (targetNote.folder_id || null);
      const folderChanged = nextFolderId !== (targetNote.folder_id || null);

      const canManageSharing =
        targetNote.user_id === user.id || user.role === 'admin' || user.is_master_account === 1;
      const requestedShared =
        body.is_family_shared !== undefined ? (body.is_family_shared ? 1 : 0) : targetNote.is_family_shared;
      if (requestedShared !== targetNote.is_family_shared && !canManageSharing) {
        return NextResponse.json(
          { success: false, error: 'Notun aile paylaşım durumunu yalnızca not sahibi veya aile yöneticisi değiştirebilir.' },
          { status: 403 }
        );
      }

      const refErr = await validateNoteReferences(user.id, familyId, {
        folder_id: folderChanged ? nextFolderId : null,
        linked_book_id: body.linked_book_id !== undefined ? (body.linked_book_id || null) : null,
        linked_task_id: body.linked_task_id !== undefined ? (body.linked_task_id || null) : null,
        linked_sinking_fund_id: body.linked_sinking_fund_id !== undefined ? (body.linked_sinking_fund_id || null) : null
      });
      if (refErr) {
        return NextResponse.json({ success: false, error: refErr }, { status: 403 });
      }

      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : targetNote.title;
      const content = typeof body.content === 'string' ? body.content : targetNote.content;
      const tagsJson = Array.isArray(body.tags)
        ? JSON.stringify(body.tags.map((t: unknown) => String(t).trim()).filter(Boolean))
        : targetNote.tags_json;

      await db
        .update(notes)
        .set({
          title,
          content,
          tags_json: tagsJson,
          folder_id: nextFolderId,
          is_family_shared: requestedShared,
          linked_book_id: body.linked_book_id !== undefined ? (body.linked_book_id || null) : targetNote.linked_book_id,
          linked_task_id: body.linked_task_id !== undefined ? (body.linked_task_id || null) : targetNote.linked_task_id,
          linked_sinking_fund_id: body.linked_sinking_fund_id !== undefined ? (body.linked_sinking_fund_id || null) : targetNote.linked_sinking_fund_id,
          updated_at: now
        })
        .where(eq(notes.id, noteId));

      return NextResponse.json({ success: true, message: '✅ Not güncellendi.' });
    }

    if (action === 'promote_checklist_to_task') {
      const rawTaskTitle = typeof body.task_title === 'string' ? body.task_title : '';
      const cleanedTitle = cleanChecklistTaskTitle(rawTaskTitle);
      if (!cleanedTitle) {
        return NextResponse.json({ success: false, error: 'Göreve dönüştürülecek madde metni boş olamaz.' }, { status: 400 });
      }

      const isCompleted = Boolean(body.is_completed);
      const todayIso = getTodayTurkeyDate();
      const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      await db.transaction(async (tx) => {
        await tx.insert(tasks).values({
          id: taskId,
          title: cleanedTitle,
          description: `Notlar & İkinci Beyin notundan oluşturuldu: ${targetNote.title}`,
          status: isCompleted ? 'completed' : 'pending',
          priority: 'medium',
          pillar: 'general',
          is_mit: 0,
          due_date: todayIso,
          recurrence: 'none',
          recurrence_count: 1,
          subtasks_json: '[]',
          is_family_shared: targetNote.is_family_shared === 1 ? 1 : 0,
          source_module: 'notes',
          source_ref_id: targetNote.id,
          completed_at: isCompleted ? now : null,
          focus_logged_minutes: 0,
          user_id: user.id,
          family_id: familyId,
          created_at: now,
          updated_at: now
        });

        if (!targetNote.linked_task_id) {
          await tx
            .update(notes)
            .set({ linked_task_id: taskId, updated_at: now })
            .where(eq(notes.id, noteId));
        }
      });

      return NextResponse.json({
        success: true,
        task: { id: taskId, title: cleanedTitle },
        message: `✅ "${cleanedTitle}" Görevler modülüne aktarıldı!`
      });
    }

    if (action === 'delete_note') {
      if (targetNote.user_id !== user.id && user.role !== 'admin' && user.is_master_account !== 1) {
        return NextResponse.json({ success: false, error: 'Bu notu silme yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(notes).where(eq(notes.id, noteId));
      return NextResponse.json({ success: true, message: '🗑️ Not silindi.' });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Notes POST Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
