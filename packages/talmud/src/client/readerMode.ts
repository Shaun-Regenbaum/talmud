const readOnlyDemo =
  typeof document !== 'undefined' && document.documentElement.dataset.readerMode === 'saved-only';
export function isSavedOnlyReader(): boolean {
  return readOnlyDemo;
}
