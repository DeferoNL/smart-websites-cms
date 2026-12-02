import { describe, expect, it } from 'vitest';
import { belongsToMediaFolder, mediaFolderName } from './media-folders';

describe('media folder choices', () => {
  it('shows only unassigned files in Bestanden, never duplicates from other folders', () => {
    expect(belongsToMediaFolder({ folderId: null }, 'all')).toBe(true);
    expect(belongsToMediaFolder({ folderId: 'photos' }, 'all')).toBe(false);
    expect(belongsToMediaFolder({}, 'all')).toBe(true);
  });
  it('shows only assigned files in an extra folder', () => {
    expect(belongsToMediaFolder({ folderId: 'photos' }, 'f:photos')).toBe(true);
    expect(belongsToMediaFolder({ folderId: null }, 'f:photos')).toBe(false);
    expect(belongsToMediaFolder({ folderId: 'other' }, 'f:photos')).toBe(false);
  });
  it('uses the general Bestanden folder as the default destination', () => {
    expect(mediaFolderName(null, [{ id: 'photos', name: 'Fotos' }])).toBe('Bestanden');
  });
  it('reports the selected file’s current extra folder', () => {
    expect(mediaFolderName('photos', [{ id: 'photos', name: 'Fotos' }])).toBe('Fotos');
  });
});
describe('fixed main folders', () => {
  it('lists Huisstijl, Producten, Documenten and Video’s first, then own folders', async () => {
    const { sortMediaFolders } = await import('./media-folders');
    const out = sortMediaFolders([{ id: '1', name: 'Aaa' }, { id: '2', name: 'Video’s', system_key: 'videos' }, { id: '3', name: 'Huisstijl', system_key: 'huisstijl' }, { id: '4', name: 'Documenten', system_key: 'documenten' }, { id: '5', name: 'Producten', system_key: 'producten' }]);
    expect(out.map(f => f.name)).toEqual(['Huisstijl', 'Producten', 'Documenten', 'Video’s', 'Aaa']);
  });
});
