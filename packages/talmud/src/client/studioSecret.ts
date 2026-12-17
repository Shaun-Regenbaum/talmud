/**
 * The owner's studio secret, as request headers. The owner sets it once per
 * browser with `localStorage.setItem('talmud_studio_secret', '<secret>')` in the
 * console, and the worker treats a request carrying it as the owner's. Empty
 * when it is not set or storage is blocked.
 */
export function studioHeaders(): Record<string, string> {
  try {
    const s = localStorage.getItem('talmud_studio_secret');
    return s ? { 'x-studio-secret': s } : {};
  } catch {
    return {};
  }
}
