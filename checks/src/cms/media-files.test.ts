import { describe, expect, it } from 'vitest';
import { autoCategory, contentMatches, isAllowedUpload, mediaFileName, seoFileName } from './media-files';
import { sanitizeSvg } from './svg-sanitize';

const enc = (s: string) => new TextEncoder().encode(s);

describe('upload allowlist', () => {
  it('accepts only the safe formats', () => {
    for (const n of ['a.jpg', 'a.png', 'a.webp', 'a.svg', 'a.mp4', 'a.mov', 'a.webm', 'a.pdf', 'a.docx', 'a.xlsx', 'a.pptx', 'a.txt', 'a.csv'])
      expect(isAllowedUpload({ name: n, type: '', size: 10 })).toBe(true);
    for (const n of ['a.exe', 'a.html', 'a.js', 'a.zip', 'a.docm', 'a.gif', 'a.php', 'noext'])
      expect(isAllowedUpload({ name: n, type: '', size: 10 })).toBe(false);
  });
  it('refuses a mismatching browser type and oversized files', () => {
    expect(isAllowedUpload({ name: 'a.jpg', type: 'text/html', size: 10 })).toBe(false);
    expect(isAllowedUpload({ name: 'a.jpg', type: 'image/jpeg', size: 201 * 1024 * 1024 })).toBe(false);
  });
  it('refuses disguised content', () => {
    expect(contentMatches('a.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(contentMatches('a.jpg', enc('MZ\u0090\u0000'))).toBe(false);
    expect(contentMatches('a.pdf', enc('<html><script>'))).toBe(false);
    expect(contentMatches('a.txt', new Uint8Array([0x4d, 0x5a, 0x00, 0x01]))).toBe(false);
  });
});

describe('svg sanitizing', () => {
  it('removes scripts, event handlers and external links but keeps the drawing', () => {
    const out = sanitizeSvg('<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><a href="https://x"><path d="M0 0" /></a><path d="M1 1" fill="red" onclick="x()"/><use href="https://evil/x.svg#a"/><foreignObject><div/></foreignObject></svg>')!;
    expect(out).toContain('d="M1 1"');
    expect(out).not.toMatch(/script|onload|onclick|https|foreignObject/i);
  });
  it('refuses non-svg roots', () => {
    expect(sanitizeSvg('<html><svg/></html>')).toBeNull();
  });
});

describe('seo file names and categories', () => {
  it('makes names lowercase with hyphens and keeps the extension', () => {
    expect(seoFileName('Knippen Kapper Één & Co!', 'shutterstock-1.jpg')).toBe('knippen-kapper-een-en-co.jpg');
    expect(seoFileName('mooi-haar.jpg', 'x.jpg')).toBe('mooi-haar.jpg');
    expect(seoFileName('!!!', 'x.jpg')).toBeNull();
  });
  it('shows the active photo name from both original and renamed media URLs', () => {
    expect(mediaFileName('/images/Beste%20foto.jpg')).toBe('Beste foto.jpg');
    expect(mediaFileName('https://cms.example/cms-media/n/nieuwe-productfoto.webp?v=2')).toBe('nieuwe-productfoto.webp');
    expect(mediaFileName('/cms-media/n/andere-foto.png')).toBe('andere-foto.png');
  });
  it('sorts uploads into the main categories', () => {
    expect(autoCategory('intro.mp4', 'video')).toBe('videos');
    expect(autoCategory('prijslijst.pdf', 'document')).toBe('documenten');
    expect(autoCategory('Logo-wit.svg', 'image')).toBe('huisstijl');
    expect(autoCategory('product-spray.webp', 'image')).toBe('producten');
    expect(autoCategory('IMG_1234.jpg', 'image')).toBeNull();
  });
});
