import { describe, expect, it } from 'vitest';
import {
  displayFileName,
  ensureFileExtension,
  fileFormatFromPath,
  suggestedFileName,
  titleFromFileName,
} from './index';

describe('file format helpers', () => {
  it('recognizes only TXT and Markdown extensions, case-insensitively', () => {
    expect(fileFormatFromPath('/tmp/note.txt')).toBe('txt');
    expect(fileFormatFromPath('/tmp/NOTE.MD')).toBe('md');
    expect(fileFormatFromPath('/tmp/note.markdown')).toBeNull();
    expect(fileFormatFromPath('/tmp/note.html')).toBeNull();
    expect(fileFormatFromPath('/tmp/note')).toBeNull();
  });

  it('uses the last path component for display and import titles', () => {
    expect(displayFileName('/home/user/My notes.md')).toBe('My notes.md');
    expect(displayFileName('/home/user/')).toBe('user');
    expect(titleFromFileName('/home/user/My notes.md')).toBe('My notes');
    expect(titleFromFileName('/home/user/.hidden')).toBe('.hidden');
  });

  it('suggests a safe Save As name with exactly one supported extension', () => {
    expect(suggestedFileName('Notes', 'md')).toBe('Notes.md');
    expect(suggestedFileName('Notes.md', 'md')).toBe('Notes.md');
    expect(suggestedFileName('Notes.txt', 'txt')).toBe('Notes.txt');
    expect(suggestedFileName('a/b:c*d?', 'txt')).toBe('a-b-c-d-.txt');
    expect(suggestedFileName('   ', 'md')).toBe('Untitled note.md');
  });

  it('adds a missing extension but leaves an explicit unsupported one visible', () => {
    expect(ensureFileExtension('/tmp/notes', 'md')).toBe('/tmp/notes.md');
    expect(ensureFileExtension('/tmp/notes', 'txt')).toBe('/tmp/notes.txt');
    expect(ensureFileExtension('/tmp/notes.md', 'txt')).toBe('/tmp/notes.md');
    expect(ensureFileExtension('/tmp/notes.html', 'md')).toBe('/tmp/notes.html');
    expect(ensureFileExtension('/tmp/.hidden', 'md')).toBe('/tmp/.hidden');
  });
});
