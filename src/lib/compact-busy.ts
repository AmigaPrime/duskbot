import { useSyncExternalStore } from "react";

// the chat a /compact was refused in because a reply was still running; its card offers Stop
let refusedIn: string | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };

export function compactRefusedBusy(threadId: string): void {
  refusedIn = threadId;
  changed();
}

export function clearCompactRefusal(threadId?: string): void {
  if (refusedIn === null || (threadId !== undefined && refusedIn !== threadId)) return;
  refusedIn = null;
  changed();
}

export function useCompactRefused(threadId: string | undefined): boolean {
  const snapshot = () => Boolean(threadId) && refusedIn === threadId;
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, snapshot, snapshot);
}

export function compactRefusedIn(): string | null {
  return refusedIn;
}
