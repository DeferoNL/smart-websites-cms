import { describe, expect, it } from 'vitest';
import { announceDue, ANNOUNCE_INTERVAL_MS } from './master-announce';

describe('automatic announcement to the master', () => {
  const now = Date.parse('2026-12-01T13:00:00Z');
  it('announces a site that has not reported yet', () => {
    expect(announceDue(null, now)).toBe(true);
  });
  it('announces at most once per hour', () => {
    expect(announceDue(now - ANNOUNCE_INTERVAL_MS + 1000, now)).toBe(false);
    expect(announceDue(now - ANNOUNCE_INTERVAL_MS, now)).toBe(true);
  });
});
