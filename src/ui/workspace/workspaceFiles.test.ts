import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  documentFromBlocks,
  flattenDocument,
  parseDocument,
  projectDocument,
} from '../../editor/model/document';
import type { Node as PMNode } from 'prosemirror-model';
import { FileOperationError } from '../../lib/files';
import type { FileFormat } from '../../editor/formats';
import type {
  FileService,
  FileMetadata,
  ReadFileResult,
  WriteExpectation,
} from '../../lib/files/types';
import type { CloseChoice, FileInteractions } from '../../lib/files/interactions';
import {
  createMemoryStorage,
  createPreviewRepository,
} from '../../lib/persistence/previewRepository';
import type { PreviewStorage } from '../../lib/persistence/previewRepository';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import { WorkspaceController } from './workspaceController';

interface FakeFile {
  text: string;
  mtimeMs: number;
}

function fingerprint(file: FakeFile): string {
  return `${file.text.length}-${file.mtimeMs}`;
}

class FakeFileService implements FileService {
  readonly files = new Map<string, FakeFile>();
  readonly openQueue: Array<string | null> = [];
  readonly saveQueue: Array<string | null> = [];
  readonly saveRequests: Array<{ name: string; format: FileFormat }> = [];
  readonly writes: string[] = [];
  holdWrite = false;
  private releaseWrite: (() => void) | null = null;
  private writeStartedResolve: (() => void) | null = null;
  writeStarted: Promise<void> = Promise.resolve();
  failWrites: FileOperationError | null = null;

  addFile(path: string, text: string): void {
    this.files.set(path, { text, mtimeMs: 1 });
  }

  metadata(path: string): FileMetadata | null {
    const file = this.files.get(path);
    if (!file) return null;
    return {
      sizeBytes: new TextEncoder().encode(file.text).length,
      mtimeMs: file.mtimeMs,
      fingerprint: fingerprint(file),
    };
  }

  async pickOpenFile(): Promise<string | null> {
    return this.openQueue.shift() ?? null;
  }

  async pickSaveFile(suggestedName: string, format: FileFormat): Promise<string | null> {
    this.saveRequests.push({ name: suggestedName, format });
    return this.saveQueue.shift() ?? null;
  }
  async readFile(path: string): Promise<ReadFileResult> {
    const file = this.files.get(path);
    const metadata = this.metadata(path);
    const format = path.toLowerCase().endsWith('.md') ? 'md' : 'txt';
    if (!file || !metadata) throw new FileOperationError('not-found', 'File not found');
    return { path, format, text: file.text, metadata };
  }

  async statFile(path: string): Promise<FileMetadata | null> {
    return this.metadata(path);
  }

  async writeFile(
    path: string,
    contents: string,
    expectation: WriteExpectation,
  ): Promise<FileMetadata> {
    const current = this.metadata(path);
    if (expectation.kind === 'missing' && current) {
      throw new FileOperationError('conflict', 'File exists', current);
    }
    if (expectation.kind === 'fingerprint') {
      if (!current) throw new FileOperationError('conflict', 'File is missing');
      if (current.fingerprint !== expectation.fingerprint) {
        throw new FileOperationError('conflict', 'File changed', current);
      }
    }
    if (this.holdWrite) {
      this.writeStartedResolve?.();
      await new Promise<void>((resolve) => {
        this.releaseWrite = resolve;
      });
    }
    if (this.failWrites) throw this.failWrites;

    const previous = this.files.get(path);
    const file = { text: contents, mtimeMs: (previous?.mtimeMs ?? 0) + 1 };
    this.files.set(path, file);
    this.writes.push(contents);
    return this.metadata(path) as FileMetadata;
  }

  deferNextWrite(): { started: Promise<void>; release: () => void } {
    this.holdWrite = true;
    const started = new Promise<void>((resolve) => {
      this.writeStartedResolve = resolve;
    });
    return {
      started,
      release: () => {
        this.holdWrite = false;
        this.releaseWrite?.();
        this.releaseWrite = null;
      },
    };
  }
}

interface InteractionResults {
  loss: boolean;
  overwrite: boolean;
  conflict: 'overwrite' | 'reload' | 'cancel';
  reload: boolean;
  close: CloseChoice;
}

function makeInteractions(results: Partial<InteractionResults> = {}) {
  const choices: InteractionResults = {
    loss: true,
    overwrite: true,
    conflict: 'cancel',
    reload: true,
    close: 'cancel',
    ...results,
  };
  const calls = {
    loss: vi.fn(),
    overwrite: vi.fn(),
    conflict: vi.fn(),
    reload: vi.fn(),
    close: vi.fn(),
    notify: vi.fn(),
  };
  const interactions: FileInteractions = {
    confirmFormattingLoss: async (_format, loss) => {
      calls.loss(loss.features);
      return choices.loss;
    },
    confirmOverwrite: async (path) => {
      calls.overwrite(path);
      return choices.overwrite;
    },
    chooseConflict: async (path, current) => {
      calls.conflict(path, current);
      return choices.conflict;
    },
    confirmReload: async (path) => {
      calls.reload(path);
      return choices.reload;
    },
    chooseCloseUnsaved: async (path) => {
      calls.close(path);
      return choices.close;
    },
    notify: (message) => calls.notify(message),
  };
  return { interactions, calls, choices };
}

const controllers: WorkspaceController[] = [];

async function start(
  repository: WorkspaceRepository,
  service: FakeFileService,
  interactions: FileInteractions,
) {
  const controller = new WorkspaceController(repository, service, interactions);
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
  if (!tab) throw new Error('No active tab');
  return tab;
}

function insertText(controller: WorkspaceController, text: string) {
  const session = controller.getSnapshot().activeTab?.session;
  if (!session) throw new Error('No session');
  const next = session.state.apply(session.state.tr.insertText(text, 1));
  controller.updateEditorState(next, true);
  return next;
}

function replaceDocument(controller: WorkspaceController, document: PMNode) {
  const session = controller.getSnapshot().activeTab?.session;
  if (!session) throw new Error('No session');
  const next = session.state.apply(
    session.state.tr.replaceWith(0, session.state.doc.content.size, document.content),
  );
  controller.updateEditorState(next, true);
}

function boldDocument(text: string): PMNode {
  return documentFromBlocks([
    {
      descriptor: { kind: 'paragraph', align: 'left' },
      runs: [{ text, marks: [{ type: 'bold', attrs: {} }] }],
    },
  ]);
}

function repositoryPair(): { repository: WorkspaceRepository; storage: PreviewStorage } {
  const storage = createMemoryStorage();
  return { repository: createPreviewRepository(storage), storage };
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  vi.useRealTimers();
});

describe('external file workflows', () => {
  it('treats cancelled open and save dialogs as normal no-ops', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openFile()).toBe(false);
    expect(controller.getSnapshot().lastError).toBeNull();
    expect(controller.getSnapshot().tabs).toHaveLength(0);

    await createNote(controller);
    expect(await controller.saveActiveTab(true)).toBe(false);
    expect(controller.getSnapshot().activeTab?.session.external).toBeNull();
    expect(controller.getSnapshot().activeTab?.session.externalDirty).toBe(false);
    expect(controller.getSnapshot().lastError).toBeNull();
  });

  it('opens a TXT file as an associated tab without changing the file', async () => {
    const { repository, storage } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/notes.txt', 'Line one\r\nLine two\r\n');
    service.openQueue.push('/tmp/notes.txt');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openFile()).toBe(true);
    const tab = controller.getSnapshot().activeTab;
    expect(tab?.title).toBe('notes.txt');
    expect(tab?.session.external?.format).toBe('txt');
    expect(tab?.session.external?.path).toBe('/tmp/notes.txt');
    expect(tab?.session.externalDirty).toBe(false);
    expect(projectDocument(tab?.session.state.doc as PMNode)).toBe('Line one\nLine two');
    expect(service.files.get('/tmp/notes.txt')?.text).toBe('Line one\r\nLine two\r\n');

    const saved = await repository.loadWorkspace();
    expect(saved.tabs[0]?.note.externalPath).toBe('/tmp/notes.txt');
    expect(saved.tabs[0]?.note.externalFormat).toBe('txt');
    expect(saved.tabs[0]?.note.isTemporary).toBe(false);
    expect(storage.getItem('linote.preview.workspace.v2')).toBeTruthy();
  });

  it('opens Markdown with formatting and activates an already-open file', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/todo.md', '# Tasks\n\n- **one**\n- two\n');
    service.openQueue.push('/tmp/todo.md', '/tmp/todo.md');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openFile()).toBe(true);
    const document = controller.getSnapshot().activeTab?.session.state.doc as PMNode;
    const blocks = flattenDocument(document);
    expect(blocks[0]?.descriptor.kind).toBe('heading');
    expect(blocks[1]?.runs[0]?.marks).toEqual([{ type: 'bold', attrs: {} }]);

    expect(await controller.openFile()).toBe(true);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
  });

  it('opens an extensionless text file from the launcher as plain text', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/Idiums', 'desktop note\n');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openPaths(['/tmp/Idiums'])).toBe(true);

    const snapshot = controller.getSnapshot();
    expect(snapshot.lastError).toBeNull();
    expect(snapshot.tabs).toHaveLength(1);
    const tab = snapshot.tabs[0];
    expect(tab?.session.external?.path).toBe('/tmp/Idiums');
    expect(tab?.session.external?.format).toBe('txt');
    expect(tab?.session.mode).toBe('plain');
  });

  it('opens files named on the command line without a dialog', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/from-launcher.txt', 'Hello');
    service.addFile('/tmp/from-launcher.md', '# Hello\n');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openPaths(['/tmp/from-launcher.txt', '/tmp/from-launcher.md'])).toBe(
      true,
    );

    const snapshot = controller.getSnapshot();
    expect(snapshot.lastError).toBeNull();
    expect(snapshot.tabs).toHaveLength(2);
    expect(snapshot.tabs.map((tab) => tab.session.external?.path)).toEqual([
      '/tmp/from-launcher.txt',
      '/tmp/from-launcher.md',
    ]);
    expect(snapshot.activeTabId).toBe(snapshot.tabs[1]?.id);
    expect(snapshot.tabs[0]?.session.mode).toBe('plain');
    expect(snapshot.tabs[1]?.session.mode).toBe('rich');
    expect(service.openQueue).toHaveLength(0);
  });

  it('collapses a repeated command-line path and focuses the open tab', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/once.txt', 'Once');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openPaths(['/tmp/once.txt', '/tmp/once.txt'])).toBe(true);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
    expect(controller.getSnapshot().lastError).toBeNull();

    expect(await controller.openPaths(['/tmp/once.txt'])).toBe(true);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
    // Reopening brings the existing tab forward without a redundant notice.
    expect(controller.getSnapshot().notice).toBeNull();
  });

  it('reports an unreadable command-line path but opens the rest', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/kept.md', '# Kept\n');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.openPaths(['/tmp/missing.txt', '/tmp/kept.md'])).toBe(true);
    const snapshot = controller.getSnapshot();
    expect(snapshot.tabs).toHaveLength(1);
    expect(snapshot.tabs[0]?.session.external?.path).toBe('/tmp/kept.md');
    expect(snapshot.lastError).toContain('missing.txt');
  });

  it('does not create a tab when parsing fails, and leaves the workspace intact', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/unsafe.md', '[click](javascript:alert(1))');
    service.openQueue.push('/tmp/unsafe.md');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);

    expect(await controller.openFile()).toBe(false);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
    expect(controller.getSnapshot().lastError).toMatch(/unsafe link|opened/i);
  });

  it('imports a file as an independent temporary note', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/imported.md', '# Imported\n\nBody\n');
    service.openQueue.push('/tmp/imported.md');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);

    expect(await controller.importFile()).toBe(true);
    const tab = controller.getSnapshot().activeTab;
    expect(tab?.title).toBe('imported');
    expect(tab?.session.external).toBeNull();
    const saved = await repository.loadWorkspace();
    expect(saved.tabs[0]?.note.isTemporary).toBe(true);
    expect(saved.tabs[0]?.note.externalPath).toBeNull();
  });

  it('saves a temporary note through Save As and keeps the association after restart', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions, calls } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    insertText(controller, 'Hello file');
    service.saveQueue.push('/tmp/hello.md');

    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(service.files.get('/tmp/hello.md')?.text).toBe('Hello file\n');
    expect(controller.getSnapshot().activeTab?.title).toBe('hello.md');
    expect(controller.getSnapshot().activeTab?.session.externalDirty).toBe(false);
    expect(calls.loss).not.toHaveBeenCalled();

    const saved = await repository.loadWorkspace();
    expect(saved.tabs[0]?.note.externalPath).toBe('/tmp/hello.md');
    expect(saved.tabs[0]?.note.externalFormat).toBe('md');
    controller.dispose();

    const restarted = await start(repository, service, interactions);
    const restored = restarted.getSnapshot().activeTab;
    expect(restored?.title).toBe('hello.md');
    expect(restored?.session.external?.path).toBe('/tmp/hello.md');
    expect(restored?.session.externalDirty).toBe(false);
  });

  it('defaults Save As to TXT while the note is in plain mode', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);

    service.saveQueue.push('/tmp/plain-default.txt');
    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(service.saveRequests.at(-1)).toEqual({ name: 'Untitled note.txt', format: 'txt' });
  });

  it('defaults Save As to Markdown while the note is in rich mode', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    controller.switchMode('rich');

    service.saveQueue.push('/tmp/rich-default.md');
    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(service.saveRequests.at(-1)).toEqual({ name: 'Untitled note.md', format: 'md' });
  });

  it('warns before TXT export, keeps formatting internally, and writes no markers', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions, calls, choices } = makeInteractions({ loss: false });
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    replaceDocument(controller, boldDocument('Bold words'));
    service.saveQueue.push('/tmp/bold.txt');

    expect(await controller.saveActiveTab(true)).toBe(false);
    expect(calls.loss).toHaveBeenCalledTimes(1);
    expect(service.files.has('/tmp/bold.txt')).toBe(false);

    choices.loss = true;
    service.saveQueue.push('/tmp/bold.txt');
    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(service.files.get('/tmp/bold.txt')?.text).toBe('Bold words\n');

    const saved = await repository.loadWorkspace();
    const document = parseDocument(saved.tabs[0]?.note.documentJson ?? '');
    expect(flattenDocument(document)[0]?.runs[0]?.marks).toEqual([{ type: 'bold', attrs: {} }]);
  });

  it('does not warn when a TXT document has no formatting', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions, calls } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    insertText(controller, 'plain');
    service.saveQueue.push('/tmp/plain.txt');

    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(calls.loss).not.toHaveBeenCalled();
  });

  it('flushes pending autosave content before writing the external file', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    insertText(controller, 'not yet autosaved');
    service.saveQueue.push('/tmp/pending.md');

    expect(await controller.saveActiveTab(true)).toBe(true);
    expect(service.files.get('/tmp/pending.md')?.text).toContain('not yet autosaved');
  });

  it('marks the external file dirty when the user types during a save', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    insertText(controller, 'first');
    service.saveQueue.push('/tmp/race.md');

    const gate = service.deferNextWrite();
    const saving = controller.saveActiveTab(true);
    await gate.started;
    insertText(controller, ' later');
    gate.release();

    expect(await saving).toBe(true);
    const session = controller.getSnapshot().activeTab?.session;
    expect(session?.externalDirty).toBe(true);
    expect(service.files.get('/tmp/race.md')?.text).toBe('first\n');
  });

  it('cancels a conflict without overwriting and overwrites only after confirmation', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/note.md', 'Original\n');
    service.openQueue.push('/tmp/note.md');
    const { interactions, calls, choices } = makeInteractions({ conflict: 'cancel' });
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    insertText(controller, 'Mine ');

    service.addFile('/tmp/note.md', 'Changed elsewhere\n');
    expect(await controller.saveActiveTab(false)).toBe(false);
    expect(service.files.get('/tmp/note.md')?.text).toBe('Changed elsewhere\n');
    expect(calls.conflict).toHaveBeenCalledTimes(1);

    choices.conflict = 'overwrite';
    expect(await controller.saveActiveTab(false)).toBe(true);
    expect(service.files.get('/tmp/note.md')?.text).toContain('Mine ');
    expect(controller.getSnapshot().activeTab?.session.externalDirty).toBe(false);
  });

  it('reloads the external version after explicit confirmation', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/reload.md', 'Internal\n');
    service.openQueue.push('/tmp/reload.md');
    const { interactions, choices, calls } = makeInteractions({ conflict: 'reload' });
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    insertText(controller, 'changed internals ');

    service.addFile('/tmp/reload.md', '# External version\n\nFrom disk\n');
    expect(await controller.saveActiveTab(false)).toBe(true);

    const session = controller.getSnapshot().activeTab?.session;
    expect(projectDocument(session?.state.doc as PMNode)).toBe('External version\nFrom disk');
    expect(session?.externalDirty).toBe(false);
    expect(calls.reload).toHaveBeenCalledTimes(1);
    const saved = await repository.loadWorkspace();
    expect(saved.tabs[0]?.note.documentJson).toContain('External version');
    void choices;
  });

  it('offers Save As when the associated file disappears', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/gone.md', 'Content\n');
    service.openQueue.push('/tmp/gone.md');
    const { interactions, calls } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    service.files.delete('/tmp/gone.md');
    service.saveQueue.push('/tmp/new-place.md');

    expect(await controller.saveActiveTab(false)).toBe(true);
    expect(calls.notify).toHaveBeenCalled();
    expect(service.files.get('/tmp/new-place.md')?.text).toBe('Content\n');
    expect(controller.getSnapshot().activeTab?.session.external?.path).toBe('/tmp/new-place.md');
  });

  it('keeps internal content and dirty state when an external write fails', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/broken.md', 'Content\n');
    service.openQueue.push('/tmp/broken.md');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    insertText(controller, 'new ');

    service.failWrites = new FileOperationError('disk-full', 'Disk is full');
    expect(await controller.saveActiveTab(false)).toBe(false);
    expect(controller.getSnapshot().activeTab?.session.externalDirty).toBe(true);
    expect(controller.getSnapshot().lastError).toMatch(/Disk is full/);
    expect(service.files.get('/tmp/broken.md')?.text).toBe('Content\n');
    const saved = await repository.loadWorkspace();
    expect(saved.tabs[0]?.note.documentJson).toContain('new Content');
  });

  it('asks before closing a file tab with unsaved external changes', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/closing.md', 'Original\n');
    service.openQueue.push('/tmp/closing.md');
    const { interactions, choices, calls } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    insertText(controller, 'edited ');
    const tabId = controller.getSnapshot().activeTabId ?? '';

    await controller.closeTab(tabId);
    expect(calls.close).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().tabs).toHaveLength(1);
    expect(service.files.get('/tmp/closing.md')?.text).toBe('Original\n');

    choices.close = 'save';
    await controller.closeTab(tabId);
    expect(controller.getSnapshot().tabs).toHaveLength(0);
    expect(service.files.get('/tmp/closing.md')?.text).toContain('edited ');
  });

  it('allows discarding external changes on close only after confirmation', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/discard.md', 'Original\n');
    service.openQueue.push('/tmp/discard.md');
    const { interactions } = makeInteractions({ close: 'discard' });
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    insertText(controller, 'discarded ');
    const tabId = controller.getSnapshot().activeTabId ?? '';

    await controller.closeTab(tabId);
    expect(controller.getSnapshot().tabs).toHaveLength(0);
    expect(service.files.get('/tmp/discard.md')?.text).toBe('Original\n');
  });

  it('refuses Save As to a path already associated with another open tab', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    service.addFile('/tmp/first.md', 'First\n');
    service.addFile('/tmp/second.md', 'Second\n');
    service.openQueue.push('/tmp/first.md', '/tmp/second.md');
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await controller.openFile();
    await controller.openFile();
    service.saveQueue.push('/tmp/first.md');

    expect(await controller.saveActiveTab(true)).toBe(false);
    expect(controller.getSnapshot().lastError).toMatch(/already open/);
    expect(service.files.get('/tmp/first.md')?.text).toBe('First\n');
  });

  it('serializes repeated saves and updates metadata each time', async () => {
    const { repository } = repositoryPair();
    const service = new FakeFileService();
    const { interactions } = makeInteractions();
    const controller = await start(repository, service, interactions);
    await createNote(controller);
    insertText(controller, 'save me');
    service.saveQueue.push('/tmp/repeat.md');

    const first = controller.saveActiveTab(true);
    const second = controller.saveActiveTab(false);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(service.writes.length).toBe(2);
    expect(controller.getSnapshot().activeTab?.session.externalDirty).toBe(false);
  });
});
