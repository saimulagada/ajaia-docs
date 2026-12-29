import sanitizeHtml from 'sanitize-html';
import { marked } from 'marked';
import mammoth from 'mammoth';
import path from 'node:path';

export const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.docx'];
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CONTENT_CHARS = 1_000_000;
export const MAX_TITLE_CHARS = 200;

/**
 * Only the markup the editor can produce survives. Everything stored passes through here,
 * whether it came from the editor or from an imported file.
 */
export function sanitizeContent(html) {
  return sanitizeHtml(html, {
    allowedTags: [
      'p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's',
      'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr', 'a',
    ],
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      // Collapse deeper headings to h3 so imported docs map onto the editor's heading levels.
      h4: 'h3', h5: 'h3', h6: 'h3',
    },
  });
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function textToHtml(text) {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Turn an uploaded file into { title, content } for a new document. Throws a user-facing Error on bad input. */
export async function fileToDocument(originalName, buffer) {
  const ext = path.extname(originalName || '').toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new UserError(`Unsupported file type "${ext || 'none'}". Upload a .txt, .md or .docx file.`);
  }
  let html;
  if (ext === '.docx') {
    try {
      html = (await mammoth.convertToHtml({ buffer })).value;
    } catch {
      throw new UserError('That .docx file could not be read. Is it a valid Word document?');
    }
  } else {
    const text = buffer.toString('utf8');
    html = ext === '.md' ? await marked.parse(text) : textToHtml(text);
  }
  const title = path.basename(originalName, path.extname(originalName)).trim().slice(0, MAX_TITLE_CHARS) || 'Imported document';
  return { title, content: sanitizeContent(html) };
}

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
