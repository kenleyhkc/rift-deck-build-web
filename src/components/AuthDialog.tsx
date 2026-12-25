import React, { useEffect, useState } from 'react';
import { LogIn, UserPlus } from 'lucide-react';
import { Locale } from '../types/riftbound';
import {
  AuthErrorCode,
  AuthUser,
  loginUser,
  registerUser,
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

export const AuthDialog: React.FC<AuthDialogProps> = ({
  open,
  onClose,
  locale,
  guestCreatedDeckCount,
  onAuthSuccess,
}) => {
  const zh = locale === 'zh-Hant';
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [importGuestDecks, setImportGuestDecks] = useState(true);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setPassword('');
      setConfirmPassword('');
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
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await loginUser(username, password)
          : await registerUser({
              username,
              displayName,
              password,
              confirmPassword,
            });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onAuthSuccess(res.user, {
        importGuestDecks: mode === 'register' && importGuestDecks && guestCreatedDeckCount > 0,
        mode,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={mode === 'login' ? t(locale, 'authLoginTitle') : t(locale, 'authRegisterTitle')}
      maxWidth="440px"
    >
      <div className="auth-dialog">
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

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field">
            <span>{t(locale, 'authUsername')}</span>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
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

          <label className="auth-field">
            <span>{t(locale, 'authPassword')}</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={zh ? '至少 4 個字元' : 'At least 4 characters'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          {mode === 'register' && (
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
            <button type="button" className="btn btn--secondary" onClick={onClose}>
              {t(locale, 'cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {mode === 'login' ? t(locale, 'authLogin') : t(locale, 'authRegister')}
            </button>
          </div>
        </form>
      </div>
    </NativeDialog>
  );
};
