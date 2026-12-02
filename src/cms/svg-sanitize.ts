import { parseDocument } from 'htmlparser2';
import render from 'dom-serializer';
import type { ChildNode, Element } from 'domhandler';

// Allowlist SVG sanitizer: everything not listed is removed.
const TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'symbol', 'use', 'title', 'desc', 'text', 'tspan', 'pattern']);
const ATTRS = new Set(['viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity', 'transform', 'id', 'class', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'patternunits', 'clip-path', 'mask', 'xmlns', 'version', 'preserveaspectratio', 'font-size', 'font-family', 'font-weight', 'text-anchor', 'dominant-baseline', 'href', 'xlink:href', 'xmlns:xlink', 'fx', 'fy', 'spreadmethod', 'maskunits', 'clippathunits']);

const safeValue = (name: string, value: string) => {
  const v = value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
  if (name === 'href' || name === 'xlink:href') return /^#[\w-]+$/.test(value.trim());
  if (/javascript:|data:|vbscript:|expression\(/.test(v)) return false;
  if (/url\(/.test(v) && !/^url\(#[\w-]+\)$/.test(v)) return false;
  return true;
};

function clean(nodes: ChildNode[]): ChildNode[] {
  return nodes.filter(node => {
    if (node.type === 'text') return true;
    if (node.type !== 'tag') return false; // comments, CDATA, scripts, styles, processing instructions
    const el = node as Element;
    if (!TAGS.has(el.name.toLowerCase())) return false;
    for (const key of Object.keys(el.attribs)) {
      const name = key.toLowerCase();
      if (!ATTRS.has(name) || !safeValue(name, el.attribs[key] ?? '')) delete el.attribs[key];
    }
    el.children = clean(el.children);
    return true;
  });
}

/** Returns a cleaned SVG, or null when the input has no single svg root. */
export function sanitizeSvg(input: string): string | null {
  if (input.length > 2 * 1024 * 1024 || /<!entity/i.test(input)) return null;
  const doc = parseDocument(input, { xmlMode: true, recognizeCDATA: false });
  const roots = doc.children.filter((n): n is Element => n.type === 'tag');
  if (roots.length !== 1 || roots[0]!.name.toLowerCase() !== 'svg') return null;
  const [root] = clean(roots);
  if (!root) return null;
  const el = root as Element;
  el.attribs['xmlns'] = 'http://www.w3.org/2000/svg';
  return render(el, { xmlMode: true });
}
