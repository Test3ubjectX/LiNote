import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppInfo, ValidationRecord } from './backend';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

import { invoke } from '@tauri-apps/api/core';
import { backend, runValidationCheck } from './backend';

const invokeMock = vi.mocked(invoke);

const appInfo: AppInfo = {
  name: 'LiNote',
  version: '0.1.0',
  schemaVersion: 1,
  databasePath: '/tmp/linote.db',
  backend: 'rust',
  closeRetentionMs: 5000,
};

const record: ValidationRecord = {
  id: 7,
  label: 'check',
  value: 'first value',
  updatedAt: '2026-11-25 10:00:00',
};

beforeEach(() => {
  invokeMock.mockReset();
});

describe('backend command wrapper', () => {
  it('requests application info through the typed command', async () => {
    invokeMock.mockResolvedValueOnce(appInfo);

    await expect(backend.getAppInfo()).resolves.toEqual(appInfo);
    expect(invokeMock).toHaveBeenCalledWith('app_info');
  });

  it('passes record arguments without exposing SQL', async () => {
    invokeMock.mockResolvedValueOnce(record);

    await backend.createValidationRecord('check', 'first value');
    expect(invokeMock).toHaveBeenCalledWith('create_validation_record', {
      label: 'check',
      value: 'first value',
    });
  });

  it('maps the typed note/workspace command payloads', async () => {
    invokeMock.mockResolvedValueOnce(record);

    await backend.saveNote('note-1', 3, '{"format":"linote-document"}', 'plain', {
      cursorAnchor: 4,
      cursorHead: 6,
      scrollTop: 20,
    });

    expect(invokeMock).toHaveBeenCalledWith('save_note', {
      request: {
        noteId: 'note-1',
        expectedRevision: 3,
        documentJson: '{"format":"linote-document"}',
        mode: 'plain',
        cursorAnchor: 4,
        cursorHead: 6,
        scrollTop: 20,
      },
    });
  });

  it('uses the dedicated workspace and settings commands', async () => {
    invokeMock.mockResolvedValueOnce({
      activeNoteId: null,
      tabs: [],
      pendingCloses: [],
      closeRetentionMs: 5000,
    });
    await expect(backend.loadWorkspace()).resolves.toMatchObject({ closeRetentionMs: 5000 });
    expect(invokeMock).toHaveBeenLastCalledWith('workspace_load');

    invokeMock.mockResolvedValueOnce(undefined);
    await backend.saveSetting('appearance', '{}');
    expect(invokeMock).toHaveBeenLastCalledWith('save_setting', {
      key: 'appearance',
      value: '{}',
    });
  });

  it('runs the full CRUD sequence and reports each step', async () => {
    invokeMock
      .mockResolvedValueOnce(record)
      .mockResolvedValueOnce(record)
      .mockResolvedValueOnce({ ...record, value: 'updated value' })
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const steps = await runValidationCheck();

    expect(steps.map((step) => step.action)).toEqual([
      'Create',
      'Read',
      'Update',
      'Delete',
      'Verify',
      'Count',
    ]);
    expect(invokeMock).toHaveBeenCalledTimes(6);
  });

  it('fails when a deleted row can still be read', async () => {
    invokeMock
      .mockResolvedValueOnce(record)
      .mockResolvedValueOnce(record)
      .mockResolvedValueOnce({ ...record, value: 'updated value' })
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(record);

    await expect(runValidationCheck()).rejects.toThrow(/still readable/i);
  });
});
