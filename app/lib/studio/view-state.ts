export function resolveSelectedFolder(current: string, folders: { id: string; name: string }[]) {
  const visible = folders.filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main");
  if (visible.some((folder) => folder.id === current)) return current;
  return visible[0]?.id ?? folders[0]?.id ?? "main";
}

export function mediaForFolder<T extends { subGalleryId?: string }>(items: T[], folderId: string) {
  return items.filter((item) => (item.subGalleryId ?? "main") === folderId);
}

export function folderSelectionState<T>(currentItems: T[], nextFolderId: string, currentFolderId: string) {
  if (nextFolderId === currentFolderId) return { folderId: currentFolderId, items: currentItems, changed: false };
  return { folderId: nextFolderId, items: [] as T[], changed: true };
}

export function applyLoadedFolderMedia<T>(input: {
  requestId: number;
  latestRequestId: number;
  requestedFolderId: string;
  selectedFolderId: string;
  items: T[];
}) {
  if (input.requestId !== input.latestRequestId) return null;
  if (input.requestedFolderId !== input.selectedFolderId) return null;
  return input.items;
}

export function shouldStartGalleryLoad(loadedEventId: string, eventId: string) {
  return eventId !== "" && loadedEventId !== eventId;
}

export function claimSingleSubmit(state: { pending: boolean }) {
  if (state.pending) return false;
  state.pending = true;
  return true;
}

export function releaseSubmit(state: { pending: boolean }) {
  state.pending = false;
}

export function displayedClientPhone(override: string | null, storedPhone: string | undefined) {
  if (override !== null) return override;
  return storedPhone ?? "";
}
