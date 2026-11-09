"use client";

import { useSyncExternalStore } from "react";

// A browser-only fence survives token refreshes and late tenant exchanges until
// Auth.js and the native SSO cookie have been cleared. Never store credentials.
const retired = new Set<string>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function retirePortalAccount(subject: string) {
  if (typeof window === "undefined" || !subject) return;
  retired.add(subject);
  for (const listener of listeners) listener();
}
export function usePortalAccountRetired(subject: string | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => Boolean(subject && retired.has(subject)), () => false);
}
