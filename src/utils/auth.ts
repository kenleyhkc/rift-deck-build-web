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
  recoveryHash?: string;
  securityQuestion?: string;
  securityAnswerHash?: string;
  createdAt: string;
}

export type AuthProviderKind = 'local' | 'google' | 'discord';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  provider?: AuthProviderKind;
}

export function isCloudUserId(userId: string | null | undefined): boolean {
  return Boolean(userId && userId.startsWith('sb-'));
}

export type AuthErrorCode =
  | 'empty_fields'
  | 'username_too_short'
  | 'password_too_short'
  | 'password_mismatch'
  | 'username_taken'
  | 'invalid_credentials'
  | 'user_not_found'
  | 'recovery_mismatch';

export type AuthResult =
  | { ok: true; user: AuthUser; recoveryKey?: string }
  | { ok: false; error: AuthErrorCode };

export type RecoveryChallenge =
  | {
      found: true;
      username: string;
      hasSecurityQuestion: boolean;
      securityQuestion?: string;
      hasRecoveryKey: boolean;
      isLegacyNoRecovery: boolean;
    }
  | { found: false };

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

function createRecoveryKey(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let part1 = '';
  let part2 = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i++) part1 += chars[bytes[i] % chars.length];
    for (let i = 4; i < 8; i++) part2 += chars[bytes[i] % chars.length];
  } else {
    for (let i = 0; i < 4; i++) part1 += chars[Math.floor(Math.random() * chars.length)];
    for (let i = 0; i < 4; i++) part2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `RF-${part1}-${part2}`;
}

function normalizeRecoveryInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeSecurityAnswer(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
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
      provider: 'local',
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
  securityQuestion?: string;
  securityAnswer?: string;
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
  const recoveryKey = createRecoveryKey();
  const recoveryHash = await hashPassword(normalizeRecoveryInput(recoveryKey), salt);

  const sq = (opts.securityQuestion ?? '').trim();
  const sa = normalizeSecurityAnswer(opts.securityAnswer ?? '');
  const securityAnswerHash = sq && sa ? await hashPassword(sa, salt) : undefined;

  const newUser: StoredUser = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    username,
    displayName,
    passwordHash,
    salt,
    recoveryHash,
    securityQuestion: sq && sa ? sq : undefined,
    securityAnswerHash,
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
    recoveryKey,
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

export function getRecoveryChallenge(usernameInput: string): RecoveryChallenge {
  const normalized = usernameInput.trim().toLowerCase();
  if (!normalized) return { found: false };
  const found = loadUsers().find((u) => u.username.toLowerCase() === normalized);
  if (!found) return { found: false };

  const hasSecurityQuestion = Boolean(found.securityQuestion && found.securityAnswerHash);
  const hasRecoveryKey = Boolean(found.recoveryHash);
  return {
    found: true,
    username: found.username,
    hasSecurityQuestion,
    securityQuestion: found.securityQuestion,
    hasRecoveryKey,
    isLegacyNoRecovery: !hasSecurityQuestion && !hasRecoveryKey,
  };
}

export async function resetUserPassword(opts: {
  username: string;
  verificationInput?: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<AuthResult> {
  const username = opts.username.trim();
  if (!username || !opts.newPassword) {
    return { ok: false, error: 'empty_fields' };
  }
  if (opts.newPassword.length < 4) {
    return { ok: false, error: 'password_too_short' };
  }
  if (opts.newPassword !== opts.confirmPassword) {
    return { ok: false, error: 'password_mismatch' };
  }

  const users = loadUsers();
  const normalized = username.toLowerCase();
  const idx = users.findIndex((u) => u.username.toLowerCase() === normalized);
  if (idx === -1) {
    return { ok: false, error: 'user_not_found' };
  }

  const target = users[idx];
  const hasSecurity = Boolean(target.securityAnswerHash);
  const hasKey = Boolean(target.recoveryHash);

  if (hasSecurity || hasKey) {
    const rawVer = opts.verificationInput ?? '';
    if (!rawVer.trim()) {
      return { ok: false, error: 'recovery_mismatch' };
    }

    let verified = false;
    if (hasKey) {
      const candidateKey = normalizeRecoveryInput(rawVer);
      const dashedKey =
        !candidateKey.includes('-') && candidateKey.startsWith('RF') && candidateKey.length === 10
          ? `RF-${candidateKey.slice(2, 6)}-${candidateKey.slice(6, 10)}`
          : candidateKey;
      const keyHash = await hashPassword(dashedKey, target.salt);
      if (keyHash === target.recoveryHash) verified = true;
    }

    if (!verified && hasSecurity) {
      const ansHash = await hashPassword(normalizeSecurityAnswer(rawVer), target.salt);
      if (ansHash === target.securityAnswerHash) verified = true;
    }

    if (!verified) {
      return { ok: false, error: 'recovery_mismatch' };
    }
  }

  const nextSalt = createSalt();
  const nextPasswordHash = await hashPassword(opts.newPassword, nextSalt);
  const nextRecoveryKey = createRecoveryKey();
  const nextRecoveryHash = await hashPassword(
    normalizeRecoveryInput(nextRecoveryKey),
    nextSalt
  );

  // Preserve security question/answer if user provided it via recovery; re-hash answer if verified by answer
  let nextSecurityAnswerHash = target.securityAnswerHash;
  if (target.securityAnswerHash && opts.verificationInput) {
    const ansHashOld = await hashPassword(
      normalizeSecurityAnswer(opts.verificationInput),
      target.salt
    );
    if (ansHashOld === target.securityAnswerHash) {
      nextSecurityAnswerHash = await hashPassword(
        normalizeSecurityAnswer(opts.verificationInput),
        nextSalt
      );
    } else {
      // Old salt was used to hash the answer, so keep security question cleared if reset via recovery key
      nextSecurityAnswerHash = undefined;
    }
  }

  const updated: StoredUser = {
    ...target,
    salt: nextSalt,
    passwordHash: nextPasswordHash,
    recoveryHash: nextRecoveryHash,
    securityQuestion: nextSecurityAnswerHash ? target.securityQuestion : undefined,
    securityAnswerHash: nextSecurityAnswerHash,
  };

  const nextUsers = [...users];
  nextUsers[idx] = updated;
  saveUsers(nextUsers);

  try {
    localStorage.setItem(STORAGE_SESSION_KEY, updated.id);
  } catch {
    // ignore
  }

  return {
    ok: true,
    user: {
      id: updated.id,
      username: updated.username,
      displayName: updated.displayName,
    },
    recoveryKey: nextRecoveryKey,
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
