import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dashboard = readFileSync('src/routes/smart-websites.tsx', 'utf8');
const overview = readFileSync('src/routes/smart-websites_.sites.tsx', 'utf8');

describe('client-sites overview is a Master-only screen', () => {
  it('shows the Klantwebsites tab only on the Master', () => {
    const trigger = dashboard.match(/\{([^{}]*)&&\s*<TabsTrigger value="sites"/);
    expect(trigger, 'Klantwebsites tab is missing').not.toBeNull();
    expect(trigger![1]).toContain('isMaster');
  });
  it('never shows the tab for a client website administrator', () => {
    expect(dashboard).not.toMatch(/\{role === 'admin' && <TabsTrigger value="sites"/);
  });
  it('closes the overview itself on any host outside the Master', () => {
    expect(overview).toMatch(/masterHosts[^\n]*setState\('denied'\)/);
  });
});
