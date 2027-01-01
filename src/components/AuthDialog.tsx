import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { Locale } from '../types/riftbound';
import {
  getOAuthRedirectUrl,
  OAuthProviderOption,
  startOAuthSignIn,
  SUPABASE_CALLBACK_URL,
  SUPABASE_DASHBOARD_PROVIDERS_URL,
} from '../lib/supabase';
import {
  AuthErrorCode,
  AuthUser,
  getRecoveryChallenge,
  loginUser,
  RecoveryChallenge,
  registerUser,
  resetUserPassword,
} from '../utils/auth';
import { t } from '../utils/i18n';
import { NativeDialog } from './NativeDialog';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  guestCreatedDeckCount: number;
  oauthError?: string | null;
  onClearOAuthError?: () => void;
  onAuthSuccess: (user: AuthUser, opts: { importGuestDecks: boolean; mode: 'login' | 'register' }) => void;
}

const GoogleIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const DiscordIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
  </svg>
);

type AuthMode = 'login' | 'register' | 'forgot';

const SECURITY_QUESTIONS_ZH = [
  '你最喜歡的 Riftbound 傳奇 / 英雄是誰？',
  '你最常玩的領域（Domain）是什麼？',
  '你人生第一款接觸的卡牌遊戲名稱？',
];

const SECURITY_QUESTIONS_EN = [
  'What is your favorite Riftbound Legend / Champion?',
  'Which Riftbound Domain do you play most?',
  'What was the first trading card game you played?',
];

export const AuthDialog: React.FC<AuthDialogProps> = ({
  open,
  onClose,
  locale,
  guestCreatedDeckCount,
  oauthError,
  onClearOAuthError,
  onAuthSuccess,
}) => {
  const zh = locale === 'zh-Hant';
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState(
    zh ? SECURITY_QUESTIONS_ZH[0] : SECURITY_QUESTIONS_EN[0]
  );
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [importGuestDecks, setImportGuestDecks] = useState(true);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot password state
  const [challenge, setChallenge] = useState<RecoveryChallenge | null>(null);
  const [verificationInput, setVerificationInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Recovery key confirmation view after register or password reset
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [recoveryActionKind, setRecoveryActionKind] = useState<'register' | 'reset'>('register');
  const [copiedKey, setCopiedKey] = useState(false);

  // Social OAuth state
  const [oauthPending, setOauthPending] = useState<OAuthProviderOption | null>(null);
  const [oauthErrorLocal, setOauthErrorLocal] = useState<string | null>(null);
  const [oauthSetupProvider, setOauthSetupProvider] = useState<OAuthProviderOption | null>(null);
  const [copiedField, setCopiedField] = useState<'callback' | 'site' | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setPassword('');
      setConfirmPassword('');
      setSecurityAnswer('');
      setChallenge(null);
      setVerificationInput('');
      setNewPassword('');
      setConfirmNewPassword('');
      setIssuedRecoveryKey(null);
      setCopiedKey(false);
      setOauthPending(null);
      setOauthErrorLocal(null);
      setOauthSetupProvider(null);
      setCopiedField(null);
      setImportGuestDecks(guestCreatedDeckCount > 0);
    }
  }, [open, guestCreatedDeckCount]);

  const handleOAuthClick = async (provider: OAuthProviderOption) => {
    setError(null);
    setOauthErrorLocal(null);
    setOauthSetupProvider(null);
    onClearOAuthError?.();
    setOauthPending(provider);
    try {
      const res = await startOAuthSignIn(
        provider,
        importGuestDecks && guestCreatedDeckCount > 0
      );
      if (!res.ok) {
        if (res.code === 'provider_not_enabled') {
          setOauthSetupProvider(provider);
        } else {
          setOauthErrorLocal(res.message || t(locale, 'authOAuthFailed'));
        }
        setOauthPending(null);
      }
    } catch {
      setOauthErrorLocal(t(locale, 'authOAuthFailed'));
      setOauthPending(null);
    }
  };

  const handleCopyValue = async (value: string, kind: 'callback' | 'site') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(kind);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const getErrorMessage = (code: AuthErrorCode): string => {
    switch (code) {
      case 'empty_fields':
        return zh ? '請填寫帳號名稱與密碼' : 'Please enter username and password';
      case 'username_too_short':
        return zh ? '帳號名稱至少需要 2 個字元' : 'Username must be at least 2 characters';
      case 'password_too_short':
        return zh ? '密碼至少需要 4 個字元' : 'Password must be at least 4 characters';
      case 'password_mismatch':
        return zh ? '兩次輸入的密碼不一致' : 'Passwords do not match';
      case 'username_taken':
        return zh ? '此帳號名稱已被註冊' : 'This username is already taken';
      case 'invalid_credentials':
        return zh ? '帳號名稱或密碼錯誤' : 'Invalid username or password';
      case 'user_not_found':
        return zh ? '找不到此帳號名稱' : 'No account found with that username';
      case 'recovery_mismatch':
        return zh
          ? '安全問題答案或救援金鑰不正確'
          : 'Security answer or recovery key does not match';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await loginUser(username, password);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onAuthSuccess(res.user, { importGuestDecks: false, mode: 'login' });
        onClose();
        return;
      }

      if (mode === 'register') {
        const res = await registerUser({
          username,
          displayName,
          password,
          confirmPassword,
          securityQuestion,
          securityAnswer,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onAuthSuccess(res.user, {
          importGuestDecks: importGuestDecks && guestCreatedDeckCount > 0,
          mode: 'register',
        });
        if (res.recoveryKey) {
          setRecoveryActionKind('register');
          setIssuedRecoveryKey(res.recoveryKey);
        } else {
          onClose();
        }
        return;
      }

      // mode === 'forgot'
      if (!challenge || !challenge.found) {
        const found = getRecoveryChallenge(username);
        if (!found.found) {
          setError('user_not_found');
          return;
        }
        setChallenge(found);
        return;
      }

      const resetRes = await resetUserPassword({
        username: challenge.username,
        verificationInput: challenge.isLegacyNoRecovery ? undefined : verificationInput,
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      if (!resetRes.ok) {
        setError(resetRes.error);
        return;
      }

      onAuthSuccess(resetRes.user, { importGuestDecks: false, mode: 'login' });
      if (resetRes.recoveryKey) {
        setRecoveryActionKind('reset');
        setIssuedRecoveryKey(resetRes.recoveryKey);
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRecoveryKey = async () => {
    if (!issuedRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(issuedRecoveryKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const dialogTitle = issuedRecoveryKey
    ? t(locale, 'authRecoverySavedTitle')
    : mode === 'forgot'
      ? t(locale, 'authForgotTitle')
      : mode === 'login'
        ? t(locale, 'authLoginTitle')
        : t(locale, 'authRegisterTitle');

  const questionChoices = zh ? SECURITY_QUESTIONS_ZH : SECURITY_QUESTIONS_EN;

  return (
    <NativeDialog open={open} onClose={onClose} title={dialogTitle} maxWidth="460px">
      {issuedRecoveryKey ? (
        <div className="auth-recovery-box">
          <div className="auth-recovery-banner">
            <ShieldCheck size={20} />
            <div>
              <strong>
                {recoveryActionKind === 'reset'
                  ? t(locale, 'authResetSuccess')
                  : t(locale, 'authRegisterSuccess')}
              </strong>
              <p>{t(locale, 'authRecoveryHint')}</p>
            </div>
          </div>

          <div className="auth-recovery-code-wrap">
            <code className="auth-recovery-code">{issuedRecoveryKey}</code>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={handleCopyRecoveryKey}
            >
              {copiedKey ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey ? t(locale, 'copied') : t(locale, 'authCopyKey')}</span>
            </button>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn--primary" onClick={onClose}>
              {t(locale, 'authDoneBtn')}
            </button>
          </div>
        </div>
      ) : (
        <div className="auth-dialog">
          {mode !== 'forgot' ? (
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
              >
                <LogIn size={14} />
                <span>{t(locale, 'authLogin')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
              >
                <UserPlus size={14} />
                <span>{t(locale, 'authRegister')}</span>
              </button>
            </div>
          ) : (
            <div className="auth-forgot-header">
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                onClick={() => {
                  setMode('login');
                  setChallenge(null);
                  setError(null);
                }}
              >
                <ArrowLeft size={14} />
                <span>{t(locale, 'authBackToLogin')}</span>
              </button>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              <div className="auth-oauth-group">
                <button
                  type="button"
                  className="auth-oauth-btn auth-oauth-btn--google"
                  disabled={oauthPending !== null}
                  onClick={() => handleOAuthClick('google')}
                >
                  <GoogleIcon />
                  <span>
                    {oauthPending === 'google'
                      ? t(locale, 'authOAuthRedirecting')
                      : t(locale, 'authContinueGoogle')}
                  </span>
                </button>
                <button
                  type="button"
                  className="auth-oauth-btn auth-oauth-btn--discord"
                  disabled={oauthPending !== null}
                  onClick={() => handleOAuthClick('discord')}
                >
                  <DiscordIcon />
                  <span>
                    {oauthPending === 'discord'
                      ? t(locale, 'authOAuthRedirecting')
                      : t(locale, 'authContinueDiscord')}
                  </span>
                </button>
              </div>

              {(oauthErrorLocal || oauthError) && (
                <div className="auth-error" role="alert">
                  {oauthErrorLocal || oauthError}
                </div>
              )}

              {oauthSetupProvider && (
                <div className="auth-oauth-setup" role="status">
                  <div className="auth-oauth-setup__head">
                    <strong>
                      {oauthSetupProvider === 'google' ? 'Google (Gmail)' : 'Discord'} —{' '}
                      {t(locale, 'authOAuthSetupTitle')}
                    </strong>
                  </div>
                  <p>{t(locale, 'authOAuthSetupDesc')}</p>

                  <div className="auth-oauth-copy-row">
                    <div>
                      <span className="auth-oauth-copy-label">
                        {t(locale, 'authOAuthCallbackLabel')}
                      </span>
                      <code>{SUPABASE_CALLBACK_URL}</code>
                    </div>
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() => handleCopyValue(SUPABASE_CALLBACK_URL, 'callback')}
                    >
                      {copiedField === 'callback' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>

                  <div className="auth-oauth-copy-row">
                    <div>
                      <span className="auth-oauth-copy-label">
                        {t(locale, 'authOAuthSiteLabel')}
                      </span>
                      <code>{getOAuthRedirectUrl()}</code>
                    </div>
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() => handleCopyValue(getOAuthRedirectUrl(), 'site')}
                    >
                      {copiedField === 'site' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>

                  <a
                    className="btn btn--secondary btn--sm auth-oauth-dashboard-link"
                    href={SUPABASE_DASHBOARD_PROVIDERS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    <span>{t(locale, 'authOAuthOpenDashboard')}</span>
                  </a>
                </div>
              )}

              <div className="auth-divider">
                <span>{t(locale, 'authOrLocal')}</span>
              </div>
            </>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span>{t(locale, 'authUsername')}</span>
              <input
                type="text"
                value={username}
                disabled={mode === 'forgot' && Boolean(challenge?.found)}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setChallenge(null);
                  setError(null);
                }}
                placeholder={zh ? '例：jinx_main' : 'e.g. jinx_main'}
                autoComplete="username"
                required
              />
            </label>

            {mode === 'register' && (
              <label className="auth-field">
                <span>{t(locale, 'authDisplayName')}</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={zh ? '選填，預設同帳號名稱' : 'Optional, defaults to username'}
                  autoComplete="nickname"
                />
              </label>
            )}

            {mode !== 'forgot' && (
              <div className="auth-field">
                <div className="auth-field__head">
                  <span>{t(locale, 'authPassword')}</span>
                  {mode === 'login' && (
                    <button
                      type="button"
                      className="auth-forgot-link"
                      onClick={() => {
                        setMode('forgot');
                        setChallenge(null);
                        setError(null);
                      }}
                    >
                      <KeyRound size={12} />
                      <span>{t(locale, 'authForgotLink')}</span>
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={zh ? '至少 4 個字元' : 'At least 4 characters'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
              </div>
            )}

            {mode === 'register' && (
              <>
                <label className="auth-field">
                  <span>{t(locale, 'authConfirmPassword')}</span>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={zh ? '再次輸入密碼' : 'Re-enter password'}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <label className="auth-field">
                  <span>{t(locale, 'authSecurityQuestion')}</span>
                  <select
                    value={securityQuestion}
                    onChange={(e) => setSecurityQuestion(e.target.value)}
                  >
                    {questionChoices.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="auth-field">
                  <span>{t(locale, 'authSecurityAnswer')}</span>
                  <input
                    type="text"
                    value={securityAnswer}
                    onChange={(e) => setSecurityAnswer(e.target.value)}
                    placeholder={
                      zh
                        ? '選填，用於忘記密碼時快速驗證（不區分大小寫）'
                        : 'Optional — used to recover password (case-insensitive)'
                    }
                  />
                </label>
              </>
            )}

            {mode === 'forgot' && challenge?.found && (
              <>
                {challenge.isLegacyNoRecovery ? (
                  <div className="auth-challenge-card">
                    <strong>{t(locale, 'authLegacyResetTitle')}</strong>
                    <p>{t(locale, 'authLegacyResetDesc')}</p>
                  </div>
                ) : (
                  <div className="auth-challenge-card">
                    {challenge.hasSecurityQuestion && challenge.securityQuestion && (
                      <p className="auth-challenge-q">
                        <strong>{t(locale, 'authQuestionLabel')}:</strong>{' '}
                        {challenge.securityQuestion}
                      </p>
                    )}
                    <label className="auth-field">
                      <span>
                        {challenge.hasSecurityQuestion
                          ? t(locale, 'authVerifyAnswerOrKey')
                          : t(locale, 'authVerifyKeyOnly')}
                      </span>
                      <input
                        type="text"
                        value={verificationInput}
                        autoFocus
                        onChange={(e) => setVerificationInput(e.target.value)}
                        placeholder={
                          challenge.hasSecurityQuestion
                            ? zh
                              ? '輸入安全問題答案 或 救援金鑰 (RF-XXXX-XXXX)'
                              : 'Security answer or Recovery Key (RF-XXXX-XXXX)'
                            : 'RF-XXXX-XXXX'
                        }
                        required
                      />
                    </label>
                  </div>
                )}

                <label className="auth-field">
                  <span>{t(locale, 'authNewPassword')}</span>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={zh ? '至少 4 個字元' : 'At least 4 characters'}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <label className="auth-field">
                  <span>{t(locale, 'authConfirmNewPassword')}</span>
                  <input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder={zh ? '再次輸入新密碼' : 'Re-enter new password'}
                    autoComplete="new-password"
                    required
                  />
                </label>
              </>
            )}

            {mode !== 'forgot' && guestCreatedDeckCount > 0 && (
              <label className="auth-checkbox">
                <input
                  type="checkbox"
                  checked={importGuestDecks}
                  onChange={(e) => setImportGuestDecks(e.target.checked)}
                />
                <span>
                  {zh
                    ? `將目前訪客建立的 ${guestCreatedDeckCount} 副牌組匯入此帳號`
                    : `Import ${guestCreatedDeckCount} guest-created deck(s) into this account`}
                </span>
              </label>
            )}

            {error && (
              <div className="auth-error" role="alert">
                {getErrorMessage(error)}
              </div>
            )}

            <p className="auth-local-note">{t(locale, 'authLocalNote')}</p>

            <div className="modal-actions">
              {mode === 'forgot' && challenge?.found && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setChallenge(null);
                    setError(null);
                  }}
                >
                  {t(locale, 'authChangeUser')}
                </button>
              )}
              <button type="button" className="btn btn--secondary" onClick={onClose}>
                {t(locale, 'cancel')}
              </button>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {mode === 'login'
                  ? t(locale, 'authLogin')
                  : mode === 'register'
                    ? t(locale, 'authRegister')
                    : challenge?.found
                      ? t(locale, 'authResetBtn')
                      : t(locale, 'authFindAccount')}
              </button>
            </div>
          </form>
        </div>
      )}
    </NativeDialog>
  );
};
