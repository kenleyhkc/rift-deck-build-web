import { Deck } from '../types/riftbound';
import { isCloudUserId } from './auth';

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error';

export interface PersistDeckOptions {
  userId: string | null;
  decks: Deck[];
  activeDeckId: string;
  saveLocal: (userId: string | null, decks: Deck[]) => void;
  saveActiveLocal: (userId: string | null, activeDeckId: string) => void;
  saveCloud?: (
    userId: string,
    decks: Deck[],
    activeDeckId: string
  ) => Promise<boolean>;
}

export interface PersistDeckResult {
  ok: boolean;
  syncedCloud: boolean;
  savedAt: string;
}

/**
 * Always writes localStorage synchronously first so switching decks or closing
 * the tab never loses edits, then flushes Supabase Cloud when signed in via OAuth.
 */
export async function persistDeckChangesNow(
  opts: PersistDeckOptions
): Promise<PersistDeckResult> {
  opts.saveLocal(opts.userId, opts.decks);
  opts.saveActiveLocal(opts.userId, opts.activeDeckId);

  let syncedCloud = false;
  let ok = true;

  if (isCloudUserId(opts.userId) && opts.userId && opts.saveCloud) {
    syncedCloud = await opts.saveCloud(opts.userId, opts.decks, opts.activeDeckId);
    ok = syncedCloud;
  }

  return {
    ok,
    syncedCloud,
    savedAt: new Date().toISOString(),
  };
}

export function formatSavedClock(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
