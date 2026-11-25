import { txtCodec } from './txt';
import type { DocumentCodec, FileFormat } from './types';

export { detectFormattingLoss } from './loss';
export type {
  DecodedDocument,
  DocumentCodec,
  EncodedDocument,
  FileFormat,
  FormattingLoss,
} from './types';
export { FILE_FORMATS, isFileFormat } from './types';

/**
 * TXT is always available; the CommonMark parser is loaded only when a Markdown
 * file is actually opened or saved, keeping it out of the startup bundle.
 */
export async function codecForFormat(format: FileFormat): Promise<DocumentCodec> {
  if (format === 'txt') return txtCodec;
  const { markdownCodec } = await import('./markdown');
  return markdownCodec;
}

/** Case-insensitive extension lookup. Unsupported extensions return null. */
export function fileFormatFromPath(path: string): FileFormat | null {
  const name = path.replace(/[\\/]+$/, '');
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) return null;
  const extension = name.slice(dot + 1).toLowerCase();
  return extension === 'txt' || extension === 'md' ? extension : null;
}

export function extensionForFormat(format: FileFormat): string {
  return `.${format}`;
}

/** Last path component, used only for display; never for filesystem access. */
export function displayFileName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return trimmed.slice(index + 1) || trimmed || 'Untitled';
}

function sanitizeFileStem(title: string): string {
  const withoutControlCharacters = [...title]
    .map((character) => (character.charCodeAt(0) < 0x20 ? '-' : character))
    .join('');
  const cleaned = withoutControlCharacters
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.(txt|md)$/i, '');
  const bounded = [...cleaned].slice(0, 120).join('').trim();
  return bounded || 'Untitled note';
}

/** A safe default file name for the native Save As dialog. */
export function suggestedFileName(title: string, format: FileFormat): string {
  return `${sanitizeFileStem(title)}.${format}`;
}

/** PDF is an export name only; it never becomes a document association. */
export function suggestedPdfFileName(title: string): string {
  return `${sanitizeFileStem(title)}.pdf`;
}

/**
 * Adds the selected format's extension when the dialog returns a bare name.
 * An explicit unsupported extension is left alone so the user sees an error
 * rather than silently saving under a different format.
 */
export function ensureFileExtension(path: string, fallback: FileFormat): string {
  if (fileFormatFromPath(path) !== null) return path;
  return displayFileName(path).includes('.') ? path : `${path}.${fallback}`;
}

/** Imported notes use the file stem as their independent internal title. */
export function titleFromFileName(path: string): string {
  const name = displayFileName(path);
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return stem.trim() || 'Imported note';
}
