// Browser- and server-safe rules for CMS uploads: strict allowlist, content sniffing,
// SEO file names and automatic folder categories.

export type MediaKind = 'image' | 'video' | 'document';
export type MediaCategory = 'huisstijl' | 'producten' | 'documenten' | 'videos';

type FileRule = { mime: string; kind: MediaKind; sniff: (b: Uint8Array) => boolean };

const ascii = (b: Uint8Array, from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));
const bytes = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);
const isZip = (b: Uint8Array) => bytes(b, [0x50, 0x4b, 0x03, 0x04]);
const isFtyp = (b: Uint8Array) => ascii(b, 4, 'ftyp');
/** Plain text: no NUL or other binary control bytes and valid UTF-8. */
const isText = (b: Uint8Array) => {
  if (b.some(v => v === 0 || (v < 9) || (v > 13 && v < 32 && v !== 27))) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.length >= 4096 ? b.subarray(0, b.length - 4) : b); return true; } catch { return false; }
};
const isSvg = (b: Uint8Array) => isText(b) && /<svg[\s>]/i.test(new TextDecoder().decode(b));

export const ALLOWED_FILES: Record<string, FileRule> = {
  jpg: { mime: 'image/jpeg', kind: 'image', sniff: b => bytes(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', kind: 'image', sniff: b => bytes(b, [0xff, 0xd8, 0xff]) },
  png: { mime: 'image/png', kind: 'image', sniff: b => bytes(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  webp: { mime: 'image/webp', kind: 'image', sniff: b => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP') },
  svg: { mime: 'image/svg+xml', kind: 'image', sniff: isSvg },
  mp4: { mime: 'video/mp4', kind: 'video', sniff: isFtyp },
  mov: { mime: 'video/quicktime', kind: 'video', sniff: isFtyp },
  webm: { mime: 'video/webm', kind: 'video', sniff: b => bytes(b, [0x1a, 0x45, 0xdf, 0xa3]) },
  pdf: { mime: 'application/pdf', kind: 'document', sniff: b => ascii(b, 0, '%PDF-') },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document', sniff: isZip },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'document', sniff: isZip },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'document', sniff: isZip },
  txt: { mime: 'text/plain', kind: 'document', sniff: isText },
  csv: { mime: 'text/csv', kind: 'document', sniff: isText },
};

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
export const UPLOAD_ACCEPT = Object.keys(ALLOWED_FILES).map(e => `.${e}`).join(',');

export function fileExtension(name: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name.trim());
  return m ? m[1]!.toLowerCase() : '';
}

/** Rule for a file name, or null when its extension is not on the allowlist. */
export function uploadRule(name: string): (FileRule & { ext: string }) | null {
  const ext = fileExtension(name);
  const rule = Object.prototype.hasOwnProperty.call(ALLOWED_FILES, ext) ? ALLOWED_FILES[ext] : undefined;
  return rule ? { ...rule, ext } : null;
}

/** Browser pre-check: allowed extension and a browser-reported type that matches (or is empty). */
export function isAllowedUpload(file: { name: string; type: string; size: number }) {
  const rule = uploadRule(file.name);
  if (!rule || file.size <= 0 || file.size > MAX_UPLOAD_BYTES) return false;
  const type = file.type.toLowerCase();
  return type === '' || type === rule.mime || (rule.ext === 'csv' && (type === 'application/vnd.ms-excel' || type === 'text/plain'));
}

/** Server check on the real file head: the content must match the extension's format. */
export function contentMatches(name: string, head: Uint8Array) {
  const rule = uploadRule(name);
  return !!rule && rule.sniff(head);
}

/** SEO-friendly base name: lowercase, no accents, words joined by hyphens. */
export function seoBaseName(input: string) {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' en ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 110).replace(/-+$/, '');
}

/** New file name keeping the current extension; null when nothing usable remains. */
export function seoFileName(input: string, currentName: string) {
  const ext = fileExtension(currentName);
  const typed = fileExtension(input) === ext ? input.slice(0, -(ext.length + 1)) : input;
  const base = seoBaseName(typed);
  return base && ext ? `${base}.${ext}` : null;
}

/** Human-readable file name for the currently selected image, including renamed CMS media. */
export function mediaFileName(source: string) {
  try {
    const part = new URL(source, 'https://cms.local').pathname.split('/').filter(Boolean).pop() ?? '';
    return decodeURIComponent(part) || 'Afbeelding';
  } catch {
    return 'Afbeelding';
  }
}

/** Folder an upload goes to when uploaded into the general Bestanden folder; null keeps it there. */
export function autoCategory(name: string, kind: MediaKind): MediaCategory | null {
  if (kind === 'video') return 'videos';
  if (kind === 'document') return 'documenten';
  const n = name.toLowerCase();
  if (/(logo|huisstijl|brand|favicon|beeldmerk)/.test(n)) return 'huisstijl';
  if (/(product|artikel)/.test(n)) return 'producten';
  return null;
}
