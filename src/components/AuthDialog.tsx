import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { Locale } from '../types/riftbound';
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
  onAuthSuccess: (user: AuthUser, opts: { importGuestDecks: boolean; mode: 'login' | 'register' }) => void;
}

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
      setImportGuestDecks(guestCreatedDeckCount > 0);
    }
  }, [open, guestCreatedDeckCount]);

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

            {mode === 'register' && guestCreatedDeckCount > 0 && (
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
