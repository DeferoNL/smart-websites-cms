import { describe, expect, it } from 'vitest';
import { autoIndexMarkerKey, blocksAutoIndexDue } from './block-auto-index';

describe('automatic block indexing', () => {
  it('runs on a fresh installation without indexed blocks', () => {
    expect(blocksAutoIndexDue(0, null)).toBe(true);
  });
  it('does not run when indexed blocks already exist', () => {
    expect(blocksAutoIndexDue(3, null)).toBe(false);
  });
  it('does not bring back deliberately deleted blocks after an earlier automatic run', () => {
    expect(blocksAutoIndexDue(0, '2026-12-01T12:00:00.000Z')).toBe(false);
  });
  it('keeps the marker per website', () => {
    expect(autoIndexMarkerKey('ModesHairfashion.nl')).not.toBe(autoIndexMarkerKey('oldskooloutdoor.nl'));
  });
});
