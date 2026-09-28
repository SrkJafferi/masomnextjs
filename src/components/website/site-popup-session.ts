/** One marker covers every eligible route for the lifetime of this tab session. */
export const SITE_POPUP_SESSION_KEY = "masom:website-popup:seen";

type PopupSessionStorage = Pick<Storage, "getItem" | "setItem">;

/** Access sessionStorage only in the browser and tolerate privacy-mode errors. */
export function getPopupSessionStorage(): PopupSessionStorage | null {
  if (typeof window === "undefined") return null;

  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function wasPopupSeen(storage: PopupSessionStorage | null): boolean {
  if (!storage) return false;

  try {
    return storage.getItem(SITE_POPUP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPopupSeen(storage: PopupSessionStorage | null): void {
  if (!storage) return;

  try {
    storage.setItem(SITE_POPUP_SESSION_KEY, "1");
  } catch {
    // Storage may be unavailable or full. The popup still works without it.
  }
}
