import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { POST as postNotes } from '../src/app/api/notes/route';

function createSelectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(rows)),
    then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(rows).then(onFulfilled, onRejected),
  };
  return chain;
}

describe('📝 Notlar & İkinci Beyin (!denetle notlar) 8-Başlık Regresyon Testleri', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockImplementation(() => createSelectChain([]));
    mockInsert.mockImplementation(() => ({
      values: vi.fn(() => Promise.resolve([])),
    }));
    mockUpdate.mockImplementation(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => Promise.resolve([])),
      })),
    }));
    mockDelete.mockImplementation(() => ({
      where: vi.fn(() => Promise.resolve([])),
    }));
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        select: (...args: unknown[]) => mockSelect(...args),
        insert: (...args: unknown[]) => mockInsert(...args),
        update: (...args: unknown[]) => mockUpdate(...args),
        delete: (...args: unknown[]) => mockDelete(...args),
      })
    );
  });

  it('P1 #1: Başka aile üyesi sahibinin klasöründeki paylaşımlı notu düzenleyebilir (403 almaz), ancak is_family_shared bayrağını değiştiremez (403)', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'member-b',
      family_id: 'fam-1',
      role: 'member',
      is_master_account: 0,
    });

    const sharedNoteInOwnerFolder = {
      id: 'note-shared-1',
      user_id: 'member-a',
      family_id: 'fam-1',
      folder_id: 'folder-owner-a',
      title: 'Aile Tatil Planı',
      content: 'İlk içerik',
      tags_json: '[]',
      is_pinned: 0,
      is_archived: 0,
      is_family_shared: 1,
      linked_book_id: null,
      linked_task_id: null,
      linked_sinking_fund_id: null,
    };

    // 1. Aynı folder_id ile içerik güncelleme (auto-save) -> 200 OK
    mockSelect.mockImplementationOnce(() => createSelectChain([sharedNoteInOwnerFolder]));
    const okRes = await postNotes(
      new Request('http://localhost/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_note',
          id: 'note-shared-1',
          title: 'Aile Tatil Planı',
          content: 'Güncellenen içerik',
          folder_id: 'folder-owner-a',
          is_family_shared: 1,
        }),
      })
    );
    expect(okRes.status).toBe(200);

    // 2. Not sahibi olmayan üye is_family_shared=0 yapmaya çalışırsa -> 403
    mockSelect.mockImplementationOnce(() => createSelectChain([sharedNoteInOwnerFolder]));
    const forbidRes = await postNotes(
      new Request('http://localhost/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_note',
          id: 'note-shared-1',
          is_family_shared: 0,
        }),
      })
    );
    expect(forbidRes.status).toBe(403);
  });

  it('P1 #2: promote_checklist_to_task görev ekleme ve linked_task_id bağlamayı db.transaction içinde atomik yürütür', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'member-a',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 1,
    });

    mockSelect.mockImplementationOnce(() =>
      createSelectChain([
        {
          id: 'note-1',
          user_id: 'member-a',
          family_id: 'fam-1',
          title: 'Sprint Planı',
          is_family_shared: 1,
          linked_task_id: null,
        },
      ])
    );

    const res = await postNotes(
      new Request('http://localhost/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'promote_checklist_to_task',
          id: 'note-1',
          task_title: 'Test kapsamını kontrol et',
          is_completed: false,
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockInsert).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  it('P1 #3 & P2 #1 UI Sözleşmesi: NotesClient confirm() içermez, Tekrar Dene ekranı sunar, singularity-refresh yayar ve AI panellerini dynamic yükler', () => {
    const clientPath = path.resolve(__dirname, '../src/components/notes/NotesClient.tsx');
    const source = fs.readFileSync(clientPath, 'utf8');

    expect(source).not.toMatch(/\bconfirm\s*\(/);
    expect(source).toContain('Tekrar Dene');
    expect(source).toContain("window.dispatchEvent(new CustomEvent('singularity-refresh'))");
    expect(source).toContain("dynamic(() => import('@/components/notes/NoteAiAnalysisReviewPanel'), { ssr: false })");
    expect(source).toContain("dynamic(() => import('@/components/notes/VaultAiSearchPanel'), { ssr: false })");
  });
});
