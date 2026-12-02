export type MediaFolder = { id: string; name: string; system_key?: string | null };
export type MediaFolderKey = 'all' | `f:${string}`;
export const ROOT_FOLDER_NAME = 'Bestanden';
const SYSTEM_ORDER = ['huisstijl', 'producten', 'documenten', 'videos'];

/** Fixed main folders first in their set order, then custom folders by name. */
export function sortMediaFolders<T extends MediaFolder>(folders: T[]): T[] {
  const rank = (f: T) => { const i = SYSTEM_ORDER.indexOf(f.system_key ?? ''); return i < 0 ? 99 : i; };
  return [...folders].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'nl'));
}

export function belongsToMediaFolder(item: { folderId?: string | null }, folder: MediaFolderKey) {
  // "Bestanden" is a real folder for unassigned items, never a combined overview.
  return folder === 'all' ? item.folderId == null : item.folderId === folder.slice(2);
}

export function mediaFolderName(folderId: string | null | undefined, folders: MediaFolder[]) {
  return folders.find(folder => folder.id === folderId)?.name ?? ROOT_FOLDER_NAME;
}