/* eslint-disable react-refresh/only-export-components -- renderer and its portal live together */
import { createPortal } from 'react-dom';
import type { EditorSession } from '../workspace/useWorkspace';
import { renderDocumentToHtml } from '../../editor/model/document';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/** Print-only document HTML. Never includes editor UI, decorations, or selection. */
export function printHtmlForSession(session: EditorSession): string {
  if (session.mode === 'plain') {
    return `<pre class="print-plain">${escapeHtml(session.draft)}</pre>`;
  }
  return renderDocumentToHtml(session.state.doc);
}

/**
 * The print DOM is portalled to <body> so the app shell (tabs, toolbar, dialogs,
 * and decorations) is excluded by @media print. The HTML is produced by the
 * escaping canonical renderer, never from raw imported HTML.
 */
export function PrintDocument({ html }: { readonly html: string }) {
  // The HTML comes from the escaping canonical renderer, never raw imported HTML.
  return createPortal(
    <div className="print-document" dangerouslySetInnerHTML={{ __html: html }} />,
    document.body,
  );
}
