import { Deck } from '../types/riftbound';
import { SAMPLE_DECKS } from '../data/sampleDecks';

const STORAGE_USERS_KEY = 'riftfield-users-v1';
const STORAGE_SESSION_KEY = 'riftfield-session-v1';
const STORAGE_GUEST_DECKS_KEY = 'riftfield-decks-v1';
const STORAGE_GUEST_ACTIVE_KEY = 'riftfield-active-deck-v1';

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

export type AuthErrorCode =
  | 'empty_fields'
  | 'username_too_short'
  | 'password_too_short'
  | 'password_mismatch'
  | 'username_taken'
  | 'invalid_credentials';

export type AuthResult =
  | { ok: true; user: AuthUser }
  | { ok: false; error: AuthErrorCode };

function loadUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(STORAGE_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveUsers(users: StoredUser[]): void {
  try {
    localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore
  }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for non-secure contexts
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function createSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function getCurrentUser(): AuthUser | null {
  try {
    const userId = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!userId) return null;
    const found = loadUsers().find((u) => u.id === userId);
    if (!found) return null;
    return {
      id: found.id,
      username: found.username,
      displayName: found.displayName,
    };
  } catch {
    return null;
  }
}

export async function registerUser(opts: {
  username: string;
  displayName?: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthResult> {
  const username = opts.username.trim();
  const displayName = (opts.displayName ?? '').trim() || username;
  const password = opts.password;

  if (!username || !password) {
    return { ok: false, error: 'empty_fields' };
  }
  if (username.length < 2) {
    return { ok: false, error: 'username_too_short' };
  }
  if (password.length < 4) {
    return { ok: false, error: 'password_too_short' };
  }
  if (password !== opts.confirmPassword) {
    return { ok: false, error: 'password_mismatch' };
  }

  const users = loadUsers();
  const normalized = username.toLowerCase();
  if (users.some((u) => u.username.toLowerCase() === normalized)) {
    return { ok: false, error: 'username_taken' };
  }

  const salt = createSalt();
  const passwordHash = await hashPassword(password, salt);
  const newUser: StoredUser = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    username,
    displayName,
    passwordHash,
    salt,
    createdAt: new Date().toISOString(),
  };

  saveUsers([...users, newUser]);
  try {
    localStorage.setItem(STORAGE_SESSION_KEY, newUser.id);
  } catch {
    // ignore
  }

  return {
    ok: true,
    user: {
      id: newUser.id,
      username: newUser.username,
      displayName: newUser.displayName,
    },
  };
}

export async function loginUser(
  usernameInput: string,
  password: string
): Promise<AuthResult> {
  const username = usernameInput.trim();
  if (!username || !password) {
    return { ok: false, error: 'empty_fields' };
  }

  const users = loadUsers();
  const normalized = username.toLowerCase();
  const found = users.find((u) => u.username.toLowerCase() === normalized);
  if (!found) {
    return { ok: false, error: 'invalid_credentials' };
  }

  const hash = await hashPassword(password, found.salt);
  if (hash !== found.passwordHash) {
    return { ok: false, error: 'invalid_credentials' };
  }

  try {
    localStorage.setItem(STORAGE_SESSION_KEY, found.id);
  } catch {
    // ignore
  }

  return {
    ok: true,
    user: {
      id: found.id,
      username: found.username,
      displayName: found.displayName,
    },
  };
}

export function logoutUser(): void {
  try {
    localStorage.removeItem(STORAGE_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getDecksStorageKey(userId: string | null): string {
  return userId ? `riftfield-decks-user-${userId}-v1` : STORAGE_GUEST_DECKS_KEY;
}

export function getActiveDeckStorageKey(userId: string | null): string {
  return userId ? `riftfield-active-deck-user-${userId}-v1` : STORAGE_GUEST_ACTIVE_KEY;
}

export function loadDecksForUser(userId: string | null): Deck[] {
  try {
    const raw = localStorage.getItem(getDecksStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return SAMPLE_DECKS;
}

export function saveDecksForUser(userId: string | null, decks: Deck[]): void {
  try {
    localStorage.setItem(getDecksStorageKey(userId), JSON.stringify(decks));
  } catch {
    // ignore
  }
}

export function loadActiveDeckIdForUser(
  userId: string | null,
  decks: Deck[]
): string {
  try {
    const saved = localStorage.getItem(getActiveDeckStorageKey(userId));
    if (saved && decks.some((d) => d.id === saved)) return saved;
  } catch {
    // ignore
  }
  return decks[0]?.id ?? SAMPLE_DECKS[0].id;
}

export function saveActiveDeckIdForUser(
  userId: string | null,
  activeDeckId: string
): void {
  try {
    localStorage.setItem(getActiveDeckStorageKey(userId), activeDeckId);
  } catch {
    // ignore
  }
}
