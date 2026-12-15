/**
 * Offline queue for ticking items off a list in the shop, where reception is often poor.
 * Changes are kept in localStorage and sent when the connection comes back; the list view applies them on top
 * of the (possibly cached) list so what you see matches what you did.
 */
import { api, ApiError } from './api';

export interface PendingPatch { listId: string; itemId: string; body: { checked?: boolean; quantity?: number }; at: number }
const KEY = 'mandje.pending';

export function pending(): PendingPatch[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as PendingPatch[]; } catch { return []; }
}
function save(p: PendingPatch[]) { localStorage.setItem(KEY, JSON.stringify(p)); }

export function enqueue(p: Omit<PendingPatch, 'at'>) {
  p = { ...p, body: Object.fromEntries(Object.entries(p.body).filter(([, v]) => v !== undefined)) };
  // the latest change to the same item wins
  const rest = pending().filter((x) => !(x.listId === p.listId && x.itemId === p.itemId && Object.keys(x.body).join() === Object.keys(p.body).join()));
  save([...rest, { ...p, at: Date.now() }]);
}

/** A failure that means "no connection" rather than "the server said no". */
export function isOffline(e: unknown) {
  return !(e instanceof ApiError) || e.code === 'offline' || e.status === 503;
}

let flushing = false;
/** Send queued changes in order. Returns how many were sent. */
export async function flush(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const p of pending()) {
      try {
        await api(`/api/lists/${p.listId}/items/${p.itemId}`, { method: 'PATCH', json: p.body });
      } catch (e) {
        if (isOffline(e)) break;            // still offline: keep the rest for later
        // 404 etc.: the item or list is gone; drop the change
      }
      save(pending().filter((x) => x.at !== p.at));
      sent++;
    }
  } finally { flushing = false; }
  return sent;
}

export function applyPending<T extends { id: string; items: { id: string; checked: number | boolean; quantity: number }[] }>(list: T): T {
  const mine = pending().filter((p) => p.listId === list.id);
  if (!mine.length) return list;
  return { ...list, items: list.items.map((i) => mine.filter((p) => p.itemId === i.id).reduce((acc, p) => ({
    ...acc, ...(p.body.checked !== undefined ? { checked: p.body.checked ? 1 : 0 } : {}), ...(p.body.quantity !== undefined ? { quantity: p.body.quantity } : {}),
  }), i)) };
}
