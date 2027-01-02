import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Deck } from '../types/riftbound';
import type { AuthProviderKind, AuthUser } from '../utils/auth';
import type { RawAiAnalysisPayload } from '../utils/deckAnalysis';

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

export type EdgeAiInvokeResult =
  | { ok: true; model: string; report: RawAiAnalysisPayload }
  | {
      ok: false;
      code: 'not_signed_in' | 'missing_api_key' | 'request_failed';
      message: string;
    };

export async function requestEdgeAiAnalysis(
  payload: unknown
): Promise<EdgeAiInvokeResult> {
  try {
    const supabase = getSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      return {
        ok: false,
        code: 'not_signed_in',
        message: 'Sign in with Google or Discord (or use a personal Gemini API key) to run Deep AI Strategy.',
      };
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/analyze-deck`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(payload),
    });

    const json = (await res.json().catch(() => ({}))) as {
      model?: string;
      report?: RawAiAnalysisPayload;
      code?: string;
      error?: string;
    };

    if (!res.ok) {
      if (json.code === 'missing_api_key') {
        return {
          ok: false,
          code: 'missing_api_key',
          message: json.error || 'Server Gemini API key is not set yet.',
        };
      }
      return {
        ok: false,
        code: 'request_failed',
        message: json.error || `Request failed (${res.status})`,
      };
    }

    return {
      ok: true,
      model: json.model || 'gemini-helium',
      report: json.report || {},
    };
  } catch (err) {
    return {
      ok: false,
      code: 'request_failed',
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

function extractRestInteractionText(data: Record<string, unknown>): string {
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  const outputs = data.outputs as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(outputs)) {
    const text = outputs
      .filter((o) => o?.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text as string)
      .join('');
    if (text.trim()) return text;
  }
  const steps = data.steps as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(steps)) {
    for (let i = steps.length - 1; i >= 0; i--) {
      const content = steps[i]?.content as Array<Record<string, unknown>> | undefined;
      if (Array.isArray(content)) {
        const text = content
          .filter((c) => c?.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text as string)
          .join('');
        if (text.trim()) return text;
      }
    }
  }
  return '{}';
}

export async function requestByokGeminiAnalysis(
  apiKey: string,
  payload: { locale?: string; [key: string]: unknown }
): Promise<{ ok: true; model: string; report: RawAiAnalysisPayload } | { ok: false; message: string }> {
  try {
    const model = 'gemini-helium';
    const isZh = payload.locale === 'zh-Hant';
    const systemInstruction = isZh
      ? '你是資深 Riftbound 卡牌構築教練。只能使用輸入資料中實際出現的牌名與規則效果，嚴禁編造不存在的卡片或勝率百分比。cuts 只能選目前牌組裡有的牌；adds 請優先從 top4Candidates 或同領域合法單卡中挑選。請用繁體中文回傳 JSON。'
      : 'You are an expert Riftbound TCG deck coach. Ground every observation strictly in the provided decklist, card rules text, and top4Candidates. Never invent cards or win-rate percentages. Return JSON only.';

    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
      body: JSON.stringify({
        model,
        store: false,
        system_instruction: systemInstruction,
        input: JSON.stringify(payload),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              archetypeSummary: { type: 'string' },
              gameplan: { type: 'string' },
              strengths: { type: 'array', items: { type: 'string' } },
              weaknesses: { type: 'array', items: { type: 'string' } },
              mulliganGuide: { type: 'string' },
              sideboardPlan: { type: 'string' },
              cuts: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cardName: { type: 'string' },
                    zone: { type: 'string', enum: ['main', 'sideboard'] },
                    reason: { type: 'string' },
                  },
                  required: ['cardName', 'reason'],
                },
              },
              adds: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cardName: { type: 'string' },
                    zone: { type: 'string', enum: ['main', 'sideboard', 'battlefield'] },
                    reason: { type: 'string' },
                  },
                  required: ['cardName', 'reason'],
                },
              },
            },
            required: [
              'archetypeSummary',
              'gameplan',
              'strengths',
              'weaknesses',
              'mulliganGuide',
              'sideboardPlan',
              'cuts',
              'adds',
            ],
          },
        },
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = data.error as { message?: string } | undefined;
      return {
        ok: false,
        message: errObj?.message || `Gemini API returned ${res.status}`,
      };
    }

    const rawText = extractRestInteractionText(data);
    const parsed = JSON.parse(rawText) as RawAiAnalysisPayload;
    return { ok: true, model, report: parsed };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gemini request failed',
    };
  }
}
