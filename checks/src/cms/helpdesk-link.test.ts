import { describe, expect, it } from 'vitest';
import { buildHelpdeskUrl } from './helpdesk-link';

const decode = (url: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(url.split('#ctx=')[1]!.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));

describe('buildHelpdeskUrl', () => {
  it('passes a role without block rights as blocks=false', () => {
    const d = decode(buildHelpdeskUrl({ role: 'Klant Basis', admin: false, perms: { text: true, blocks: false }, site: 'modeshairfashion.nl', version: '3.4.2' }));
    expect(d.role).toBe('Klant Basis'); expect(d.perms.text).toBe(true); expect(d.perms.blocks).toBe(false);
  });
  it('drops unknown keys and never grants admin-only rights to editors', () => {
    const d = decode(buildHelpdeskUrl({ role: 'X', admin: false, perms: { evil: true, users: true } as Record<string, boolean>, site: 's', version: '1' }));
    expect('evil' in d.perms).toBe(false); expect(d.perms.users).toBe(false);
  });
  it('carries context in the fragment, without e-mail', () => {
    const url = buildHelpdeskUrl({ role: 'Administrator', admin: true, perms: {}, site: 's', version: '1' });
    expect(url.startsWith('https://helpdesk.smart-websites.nl/assistent#ctx=')).toBe(true);
    expect(decode(url).perms.blocks).toBe(true); expect(JSON.stringify(decode(url))).not.toMatch(/@/);
  });
});
