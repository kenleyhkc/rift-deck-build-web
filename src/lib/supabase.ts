import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Deck } from '../types/riftbound';
import type { AuthProviderKind, AuthUser } from '../utils/auth';

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
export const SUPABASE_PROJECT_REF = 'imehqdtsvrsjpeqmueka';
export const SUPABASE_URL =
  viteEnv?.VITE_SUPABASE_URL || `https://${SUPABASE_PROJECT_REF}.supabase.co`;
export const SUPABASE_PUBLISHABLE_KEY =
  viteEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_54tZf9aK9lr97b5Re5pXaA_hqXvUfdX';

export const SUPABASE_CALLBACK_URL = `${SUPABASE_URL}/auth/v1/callback`;
export const SUPABASE_DASHBOARD_PROVIDERS_URL = `https://supabase.com/dashboard/project/${SUPABASE_PROJECT_REF}/auth/providers`;
export const OAUTH_IMPORT_GUEST_KEY = 'riftfield-oauth-import-guest-v1';

export type OAuthProviderOption = 'google' | 'discord';

export interface OAuthProviderAvailability {
  google: boolean;
  discord: boolean;
  checked: boolean;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!cachedClient) {
    const isBrowser = typeof window !== 'undefined';
    cachedClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: isBrowser,
        persistSession: isBrowser,
        autoRefreshToken: isBrowser,
      },
    });
  }
  return cachedClient;
}

export function getOAuthRedirectUrl(): string {
  if (typeof window === 'undefined') {
    return 'https://kenleyhkc.github.io/rift-deck-build-web/';
  }
  return `${window.location.origin}${window.location.pathname}`;
}

export async function fetchOAuthProviderAvailability(): Promise<OAuthProviderAvailability> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    });
    if (!res.ok) {
      return { google: false, discord: false, checked: false };
    }
    const json = (await res.json()) as {
      external?: Record<string, boolean | undefined>;
    };
    return {
      google: Boolean(json.external?.google),
      discord: Boolean(json.external?.discord),
      checked: true,
    };
  } catch {
    return { google: false, discord: false, checked: false };
  }
}

export type OAuthStartResult =
  | { ok: true }
  | { ok: false; code: 'provider_not_enabled' | 'oauth_failed'; message?: string };

export async function startOAuthSignIn(
  provider: OAuthProviderOption,
  importGuestDecks: boolean
): Promise<OAuthStartResult> {
  const availability = await fetchOAuthProviderAvailability();
  if (availability.checked && !availability[provider]) {
    return { ok: false, code: 'provider_not_enabled' };
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      if (importGuestDecks) {
        sessionStorage.setItem(OAUTH_IMPORT_GUEST_KEY, '1');
      } else {
        sessionStorage.removeItem(OAUTH_IMPORT_GUEST_KEY);
      }
    }
  } catch {
    // ignore storage failures
  }

  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: getOAuthRedirectUrl(),
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  });

  if (error) {
    const msg = error.message || '';
    if (msg.toLowerCase().includes('not enabled') || msg.toLowerCase().includes('unsupported')) {
      return { ok: false, code: 'provider_not_enabled', message: msg };
    }
    return { ok: false, code: 'oauth_failed', message: msg };
  }

  return { ok: true };
}

export function mapSupabaseUser(sbUser: User): AuthUser {
  const meta = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (sbUser.app_metadata ?? {}) as Record<string, unknown>;
  const customClaims = (meta.custom_claims ?? {}) as Record<string, unknown>;

  const rawProvider = String(appMeta.provider ?? '').toLowerCase();
  const provider: AuthProviderKind =
    rawProvider === 'google'
      ? 'google'
      : rawProvider === 'discord'
        ? 'discord'
        : 'local';

  const email = typeof sbUser.email === 'string' ? sbUser.email : undefined;
  const displayNameRaw =
    meta.full_name ??
    meta.name ??
    customClaims.global_name ??
    meta.preferred_username ??
    meta.user_name ??
    (email ? email.split('@')[0] : 'Player');

  const usernameRaw =
    meta.user_name ??
    meta.preferred_username ??
    email ??
    `${provider}_${sbUser.id.slice(0, 8)}`;

  const avatarRaw = meta.avatar_url ?? meta.picture;

  return {
    id: `sb-${sbUser.id}`,
    username: String(usernameRaw),
    displayName: String(displayNameRaw),
    email,
    avatarUrl: typeof avatarRaw === 'string' ? avatarRaw : undefined,
    provider,
  };
}

export function consumeOAuthGuestImportFlag(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem(OAUTH_IMPORT_GUEST_KEY);
    if (raw === '1') {
      sessionStorage.removeItem(OAUTH_IMPORT_GUEST_KEY);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export async function loadCloudDecks(
  supabaseUserId: string
): Promise<{ decks: Deck[]; activeDeckId?: string } | null> {
  try {
    const cleanId = supabaseUserId.replace(/^sb-/, '');
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_decks')
      .select('decks, active_deck_id')
      .eq('user_id', cleanId)
      .maybeSingle();

    if (error || !data) return null;
    const decks = Array.isArray(data.decks) ? (data.decks as Deck[]) : [];
    const activeDeckId =
      typeof data.active_deck_id === 'string' ? data.active_deck_id : undefined;
    return { decks, activeDeckId };
  } catch {
    return null;
  }
}

export async function saveCloudDecks(
  supabaseUserId: string,
  decks: Deck[],
  activeDeckId: string
): Promise<boolean> {
  try {
    const cleanId = supabaseUserId.replace(/^sb-/, '');
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_decks').upsert(
      {
        user_id: cleanId,
        decks,
        active_deck_id: activeDeckId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    return !error;
  } catch {
    // fail quietly so offline PWA deck editing keeps working
    return false;
  }
}
