import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import { WorkspaceController } from './workspaceController';
import {
  createPreviewRepository,
  createMemoryStorage,
} from '../../lib/persistence/previewRepository';
import type { PreviewStorage } from '../../lib/persistence/previewRepository';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import { PREVIEW_STORAGE_KEY } from '../../lib/persistence/repository';
import { AUTOSAVE_DEBOUNCE_MS } from './config';
import {
  createEmptyDocument,
  parseDocument,
  projectDocument,
  serializeDocument,
} from '../../editor/model/document';

const controllers: WorkspaceController[] = [];

function makeRepository(storage: PreviewStorage = createMemoryStorage()) {
  const repository = createPreviewRepository(storage);
  return { repository, storage };
}

async function start(repository: WorkspaceRepository): Promise<WorkspaceController> {
  const controller = new WorkspaceController(repository);
  controllers.push(controller);
  controller.start();
  if (!controller.getSnapshot().ready) {
    await new Promise<void>((resolve) => {
      const unsubscribe = controller.subscribe(() => {
        if (controller.getSnapshot().ready) {
          unsubscribe();
          resolve();
        }
      });
    });
  }
  return controller;
}

async function createNote(controller: WorkspaceController) {
  expect(await controller.createTab()).toBe(true);
  const tab = controller.getSnapshot().activeTab;
  if (!tab) throw new Error('Expected active tab');
  return tab;
}

function insertText(controller: WorkspaceController, text: string) {
  const session = controller.getSnapshot().activeTab?.session;
  if (!session) throw new Error('No active session');
  const next = session.state.apply(session.state.tr.insertText(text, 1));
  controller.updateEditorState(next, true);
  return next;
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  vi.useRealTimers();
});

describe('persistent workspace controller', () => {
  it('creates an empty plain-text note and reports it saved', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const tab = await createNote(controller);

    expect(tab.session.mode).toBe('plain');
    expect(tab.session.draft).toBe('');
    expect(tab.session.dirty).toBe(false);
    expect(tab.session.saveStatus).toBe('saved');
    expect(tab.session.state.doc.textContent).toBe('');
    expect(controller.getSnapshot().activeTabId).toBe(tab.id);
  });

  it('opens new tabs in the configured default mode but keeps files in their own', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    controller.setDefaultEditingMode('rich');
    const tab = await createNote(controller);

    expect(tab.session.mode).toBe('rich');
    expect(controller.getSnapshot().activeTab?.session.mode).toBe('rich');
  });

  it('autosaves after the configured debounce and not on every edit', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const tab = await createNote(controller);
    const saveSpy = vi.spyOn(repository, 'saveNote');
    vi.useFakeTimers();

    insertText(controller, 'hello');
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS - 1);
    expect(saveSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    await vi.advanceTimersByTimeAsync(0);

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().activeTab?.id).toBe(tab.id);
    expect(controller.getSnapshot().activeTab?.session.saveStatus).toBe('saved');
  });

  it('does not write when there are no pending changes', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    await createNote(controller);
    const saveSpy = vi.spyOn(repository, 'saveNote');

    expect(await controller.flushAll('test')).toBe(true);
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('flushes document and view state on tab switch', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const first = await createNote(controller);
    insertText(controller, 'first content');
    const second = await createNote(controller);

    await controller.selectTab(first.id);
    await controller.flushAll('test');

    const saved = await repository.loadWorkspace();
    const savedFirst = saved.tabs.find((tab) => tab.noteId === first.id);
    expect(savedFirst?.note.documentJson).toContain('first content');
    expect(second.id).not.toBe(first.id);
  });

  it('reconciles a pending plain draft before autosave', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const tab = await createNote(controller);
    expect(controller.switchMode('plain').ok).toBe(true);
    controller.setDraft('Plain text only');

    expect(await controller.flushNote(tab.id, 'test')).toBe(true);

    const session = controller.getSnapshot().activeTab?.session;
    expect(session?.mode).toBe('plain');
    expect(session?.dirty).toBe(false);
    expect(session?.saveStatus).toBe('saved');
    expect(projectDocument(session?.state.doc ?? createEmptyDocument())).toBe('Plain text only');

    const saved = await repository.loadWorkspace();
    const note = saved.tabs[0]?.note;
    expect(note?.mode).toBe('plain');
    expect(projectDocument(parseDocument(note?.documentJson ?? ''))).toBe('Plain text only');
  });

  it('exposes save failures without claiming success', async () => {
    const { repository, storage } = makeRepository();
    const failing: WorkspaceRepository = {
      ...repository,
      saveNote: async () => {
        throw new Error('database unavailable');
      },
    };
    const controller = await start(failing);
    await createNote(controller);
    insertText(controller, 'unsaved');

    expect(await controller.flushNote(controller.getSnapshot().activeTabId ?? '', 'test')).toBe(
      false,
    );
    expect(controller.getSnapshot().activeTab?.session.saveStatus).toBe('error');
    expect(controller.getSnapshot().lastError).toContain('database unavailable');
    expect(storage.getItem(PREVIEW_STORAGE_KEY)).toBeTruthy();
  });

  it('restores content, mode, cursor, and scroll after a fresh controller', async () => {
    const { repository } = makeRepository();
    const first = await start(repository);
    const tab = await createNote(first);
    // Rich cursor restoration is what this test covers; plain starts by default.
    first.switchMode('rich');
    const inserted = insertText(first, 'Hello persisted');
    const state = first.getSnapshot().activeTab?.session.state;
    if (!state) throw new Error('state');
    const selected = state.apply(
      state.tr.setSelection(TextSelection.create(state.doc, 1, inserted.doc.content.size - 1)),
    );
    first.updateEditorState(selected, false);
    first.setScrollTop(37);
    await first.flushAll('test');
    first.dispose();

    const second = await start(repository);
    const restored = second.getSnapshot().activeTab;
    expect(restored?.id).toBe(tab.id);
    expect(restored?.session.state.doc.textContent).toBe('Hello persisted');
    expect(restored?.session.state.selection.empty).toBe(false);
    expect(restored?.session.scrollTop).toBe(37);
    expect(restored?.session.saveStatus).toBe('saved');
  });

  it('restores plain mode with its projection and caret', async () => {
    const { repository } = makeRepository();
    const first = await start(repository);
    await createNote(first);
    first.switchMode('plain');
    first.setDraft('plain restored');
    first.setPlainSelection(2, 5);
    await first.flushAll('test');
    first.dispose();

    const second = await start(repository);
    const session = second.getSnapshot().activeTab?.session;
    expect(session?.mode).toBe('plain');
    expect(session?.draft).toBe('plain restored');
    expect(session?.plainAnchor).toBe(2);
    expect(session?.plainCaret).toBe(5);
  });

  it('closes a tab into retention and restores it through Undo', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const first = await createNote(controller);
    insertText(controller, 'retained content');
    await controller.flushNote(first.id, 'test');
    controller.setScrollTop(21);
    await controller.flushAll('test');

    await controller.closeTab(first.id);
    expect(controller.getSnapshot().tabs).toHaveLength(0);
    const pending = controller.getSnapshot().pendingCloses;
    expect(pending).toHaveLength(1);

    await vi.waitFor(() => expect(controller.getSnapshot().ready).toBe(true));
    const restored = await (async () => {
      await controller.undoClose(pending[0]?.id ?? '');
      return controller.getSnapshot().activeTab;
    })();

    expect(restored?.id).toBe(first.id);
    expect(restored?.session.state.doc.textContent).toBe('retained content');
    expect(restored?.session.scrollTop).toBe(21);
    expect(controller.getSnapshot().pendingCloses).toHaveLength(0);
  });

  it('supports multiple closes with last-closed-first Undo', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const first = await createNote(controller);
    const second = await createNote(controller);
    const third = await createNote(controller);

    await controller.closeTab(second.id);
    await controller.closeTab(third.id);
    const pending = controller.getSnapshot().pendingCloses;
    expect(pending).toHaveLength(2);
    const latest = pending[pending.length - 1];

    await controller.undoClose(latest?.id ?? '');
    expect(controller.getSnapshot().tabs).toHaveLength(2);
    expect(controller.getSnapshot().pendingCloses).toHaveLength(1);

    const remaining = controller.getSnapshot().pendingCloses[0];
    await controller.undoClose(remaining?.id ?? '');
    const ids = controller.getSnapshot().tabs.map((tab) => tab.id);
    expect(ids).toEqual([first.id, second.id, third.id]);
  });

  it('reorders tabs and persists the order', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const first = await createNote(controller);
    const second = await createNote(controller);
    const third = await createNote(controller);

    await controller.reorderTabs([third.id, first.id, second.id]);
    expect(controller.getSnapshot().tabs.map((tab) => tab.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ]);
    const saved = await repository.loadWorkspace();
    expect(saved.tabs.map((tab) => tab.noteId)).toEqual([third.id, first.id, second.id]);
    expect(saved.activeNoteId).toBe(third.id);
  });

  it('closes other tabs and tabs to the right', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const first = await createNote(controller);
    await createNote(controller);
    await createNote(controller);

    await controller.closeOtherTabs(first.id);
    expect(controller.getSnapshot().tabs.map((tab) => tab.id)).toEqual([first.id]);
    expect(controller.getSnapshot().activeTabId).toBe(first.id);

    const second = await createNote(controller);
    const third = await createNote(controller);
    await controller.closeTabsToRight(second.id);
    expect(controller.getSnapshot().tabs.map((tab) => tab.id)).toEqual([first.id, second.id]);
    expect(controller.getSnapshot().tabs.map((tab) => tab.id)).not.toContain(third.id);
  });

  it('renames notes and updates later saves with the new revision', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const tab = await createNote(controller);
    expect(await controller.renameTab(tab.id, '  Renamed  ')).toBe(true);
    expect(controller.getSnapshot().activeTab?.title).toBe('Renamed');

    insertText(controller, 'after rename');
    expect(await controller.flushNote(tab.id, 'test')).toBe(true);
    expect(controller.getSnapshot().activeTab?.session.saveStatus).toBe('saved');
  });

  it('removes expired close records and their notes', async () => {
    const { repository } = makeRepository();
    const controller = await start(repository);
    const tab = await createNote(controller);
    await controller.closeTab(tab.id);
    const pending = controller.getSnapshot().pendingCloses[0];
    expect(pending).toBeDefined();

    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + 6_000));
    await controller.cleanupExpiredCloses();
    expect(controller.getSnapshot().pendingCloses).toHaveLength(0);
    const saved = await repository.loadWorkspace();
    expect(saved.tabs).toHaveLength(0);
    expect(saved.pendingCloses).toHaveLength(0);
  });

  it('recovers valid tabs and removes malformed workspace references', async () => {
    const storage = createMemoryStorage();
    const validDocument = serializeDocument(createEmptyDocument());
    storage.setItem(
      PREVIEW_STORAGE_KEY,
      JSON.stringify({
        notes: {
          valid: {
            id: 'valid',
            title: 'Valid note',
            documentJson: validDocument,
            documentSchemaVersion: 2,
            mode: 'rich',
            revision: 0,
            createdAtMs: 1,
            updatedAtMs: 1,
            lastAccessedAtMs: 1,
            isTemporary: true,
          },
          broken: {
            id: 'broken',
            title: 'Broken note',
            documentJson: '{"not":"a linote document"}',
            documentSchemaVersion: 2,
            mode: 'rich',
            revision: 0,
            createdAtMs: 1,
            updatedAtMs: 1,
            lastAccessedAtMs: 1,
            isTemporary: true,
          },
        },
        tabs: [
          { noteId: 'valid', position: 0, cursorAnchor: 0, cursorHead: 0, scrollTop: 0 },
          { noteId: 'broken', position: 1, cursorAnchor: 0, cursorHead: 0, scrollTop: 0 },
        ],
        activeNoteId: 'valid',
        pending: [],
        settings: {},
      }),
    );

    const repository = createPreviewRepository(storage);
    const controller = await start(repository);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
    expect(controller.getSnapshot().tabs[0]?.id).toBe('valid');
    expect(controller.getSnapshot().recoveryWarnings.length).toBe(1);
  });

  it('returns a coherent snapshot after load failure', async () => {
    const repository: WorkspaceRepository = {
      ...createPreviewRepository(createMemoryStorage()),
      loadWorkspace: async () => {
        throw new Error('corrupt database');
      },
    };
    const controller = await start(repository);
    expect(controller.getSnapshot().tabs).toHaveLength(0);
    expect(controller.getSnapshot().loadingError).toContain('corrupt database');
  });
});
