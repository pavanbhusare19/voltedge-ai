import React, { useEffect, useRef, useState } from 'react';
import { api, setAuthToken } from '../api/client';
import type { ActivePage, AuthStatus, AuthViewMode } from '../types/ev';

interface OperatorAuthGateProps {
  authStatus: AuthStatus | null;
  checking: boolean;
  initialResetToken?: string | null;
  onClearResetToken?: () => void;
  onAuthenticated: (nextStatus: AuthStatus) => void;
  onNavigate: (page: ActivePage) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill';
            }
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

function getPasswordStrengthInfo(pwd: string): {
  valid: boolean;
  score: number;
  label: string;
} {
  if (!pwd) return { valid: false, score: 0, label: 'Min 8 chars, upper, lower & number' };
  const checks = [
    pwd.length >= 8,
    /[A-Z]/.test(pwd),
    /[a-z]/.test(pwd),
    /[0-9]/.test(pwd),
  ];
  const score = checks.filter(Boolean).length;
  const valid = score === 4;
  const label = valid
    ? 'Strong password'
    : score >= 3
      ? 'Almost there: include upper, lower & number'
      : 'Use 8+ chars with uppercase, lowercase & number';
  return { valid, score, label };
}

export const OperatorAuthGate: React.FC<OperatorAuthGateProps> = ({
  authStatus,
  checking,
  initialResetToken,
  onClearResetToken,
  onAuthenticated,
  onNavigate,
}) => {
  const isUnclaimed = authStatus?.mode === 'unclaimed';

  const [viewMode, setViewMode] = useState<AuthViewMode>(
    initialResetToken ? 'reset' : 'login'
  );
  const [setupOpen, setSetupOpen] = useState<boolean>(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // First-run Super Admin setup fields
  const [adminName, setAdminName] = useState('Elena Vance');
  const [adminEmail, setAdminEmail] = useState('elena@voltedge.ai');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Forgot & Reset fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken || '');
  const [resetTokenStatus, setResetTokenStatus] = useState<'checking' | 'valid' | 'invalid'>(
    initialResetToken ? 'checking' : 'invalid'
  );
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetConfirmVal, setResetConfirmVal] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const autoOpenedSetupRef = useRef<boolean>(false);
  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;
  const authStatusRef = useRef(authStatus);
  authStatusRef.current = authStatus;

  const effectiveGoogleClientId =
    (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
    authStatus?.googleClientId?.trim() ||
    '';

  useEffect(() => {
    if (isUnclaimed && !initialResetToken) {
      if (!autoOpenedSetupRef.current) {
        autoOpenedSetupRef.current = true;
        setSetupOpen(true);
      }
    } else {
      autoOpenedSetupRef.current = false;
      setSetupOpen(false);
    }
  }, [isUnclaimed, initialResetToken]);

  useEffect(() => {
    if (!initialResetToken) return;
    setResetToken(initialResetToken);
    setViewMode('reset');
    setResetTokenStatus('checking');
    api
      .validateResetToken(initialResetToken)
      .then((res) => setResetTokenStatus(res.valid ? 'valid' : 'invalid'))
      .catch(() => setResetTokenStatus('invalid'));
  }, [initialResetToken]);

  // Load Google Identity Services when configured & on login/register tab
  useEffect(() => {
    if (!effectiveGoogleClientId || (viewMode !== 'login' && viewMode !== 'register')) return;
    let cancelled = false;

    const initGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: effectiveGoogleClientId,
        callback: async (resp) => {
          if (!resp.credential) {
            setErrorMessage('Google sign-in was cancelled before completing verification.');
            return;
          }
          try {
            setSubmitting(true);
            setErrorMessage(null);
            const result = await api.googleLogin(resp.credential, rememberMe);
            setAuthToken(result.token);
            const curStatus = authStatusRef.current;
            onAuthenticatedRef.current({
              configured: true,
              mode: curStatus?.mode === 'env' ? 'env' : 'claimed',
              authenticated: true,
              googleClientId: effectiveGoogleClientId,
              googleConfigured: true,
              emailConfigured: curStatus?.emailConfigured,
              currency: curStatus?.currency,
              operator: result.operator,
            });
          } catch (err) {
            setErrorMessage(err instanceof Error ? err.message : 'Google authentication failed.');
          } finally {
            setSubmitting(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: viewMode === 'register' ? 'signup_with' : 'continue_with',
        shape: 'rectangular',
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (window.google?.accounts?.id) {
      initGoogleButton();
    } else if (existingScript) {
      existingScript.addEventListener('load', initGoogleButton);
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = initGoogleButton;
      script.onerror = () => {
        if (!cancelled) {
          setErrorMessage('Unable to load Google Identity Services script. Check network access.');
        }
      };
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
    };
  }, [effectiveGoogleClientId, viewMode, rememberMe]);

  const switchMode = (next: AuthViewMode) => {
    setViewMode(next);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (next !== 'reset' && initialResetToken) {
      onClearResetToken?.();
    }
  };

  const finishAuthSuccess = (result: Awaited<ReturnType<typeof api.login>>) => {
    setAuthToken(result.token);
    onAuthenticated({
      configured: true,
      mode: authStatus?.mode === 'env' ? 'env' : 'claimed',
      authenticated: true,
      googleClientId: effectiveGoogleClientId || undefined,
      googleConfigured: Boolean(effectiveGoogleClientId),
      emailConfigured: authStatus?.emailConfigured,
      currency: authStatus?.currency,
      operator: result.operator,
    });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!loginEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(loginEmail.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!loginPassword) {
      setErrorMessage('Please enter your password.');
      return;
    }

    try {
      setSubmitting(true);
      const result = await api.login({
        email: loginEmail.trim(),
        password: loginPassword,
        rememberMe,
      });
      setLoginPassword('');
      finishAuthSuccess(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!adminName.trim() || !adminEmail.trim()) {
      setErrorMessage('Super Admin name and email are required.');
      return;
    }
    if (adminPassword.length < 8) {
      setErrorMessage('Super Admin password must be at least 8 characters.');
      return;
    }
    if (adminPassword !== adminConfirm) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      setSubmitting(true);
      const result = await api.claimAdminPasscode({
        name: adminName.trim(),
        email: adminEmail.trim(),
        password: adminPassword,
      });
      setAdminPassword('');
      setAdminConfirm('');
      finishAuthSuccess(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize Super Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (regName.trim().length < 2) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(regEmail.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!/^\+?[0-9\s\-().]{7,20}$/.test(regMobile.trim())) {
      setErrorMessage('Please enter a valid mobile phone number.');
      return;
    }
    const strength = getPasswordStrengthInfo(regPassword);
    if (!strength.valid) {
      setErrorMessage('Password must be 8+ characters with uppercase, lowercase, and a number.');
      return;
    }
    if (regPassword !== regConfirm) {
      setErrorMessage('Password and Confirm Password do not match.');
      return;
    }
    if (!termsAccepted) {
      setErrorMessage('Please accept the Terms and Conditions to create your account.');
      return;
    }

    try {
      setSubmitting(true);
      const result = await api.register({
        name: regName.trim(),
        email: regEmail.trim(),
        mobileNumber: regMobile.trim(),
        password: regPassword,
        confirmPassword: regConfirm,
        termsAccepted: true,
      });
      setRegPassword('');
      setRegConfirm('');
      finishAuthSuccess(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(forgotEmail.trim())) {
      setErrorMessage('Please enter a valid registered email address.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.forgotPassword(forgotEmail.trim());
      setSuccessMessage(
        res.emailConfigured
          ? res.message
          : `${res.message} Note: SMTP email delivery is not configured on this server yet—configure SMTP_HOST, SMTP_USER, and SMTP_PASS to dispatch reset emails.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to process password reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const strength = getPasswordStrengthInfo(resetPasswordVal);
    if (!strength.valid) {
      setErrorMessage('New password must be 8+ characters with uppercase, lowercase, and a number.');
      return;
    }
    if (resetPasswordVal !== resetConfirmVal) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.resetPassword({
        token: resetToken,
        password: resetPasswordVal,
        confirmPassword: resetConfirmVal,
      });
      setResetPasswordVal('');
      setResetConfirmVal('');
      setSuccessMessage(res.message);
      setViewMode('login');
      onClearResetToken?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnconfiguredGoogleClick = () => {
    setErrorMessage(
      'Google Sign-In requires a Google Cloud OAuth 2.0 Web Client ID (GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID). Configure those environment variables to enable live Google authentication.'
    );
  };

  const regStrength = getPasswordStrengthInfo(regPassword);
  const resetStrength = getPasswordStrengthInfo(resetPasswordVal);

  return (
    <div className="min-h-screen bg-dark-surface text-dark-on-surface font-body antialiased flex flex-col pt-safe pb-safe">
      <header className="border-b border-dark-outline-variant px-gutter-lg py-gutter-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-gutter-md">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="flex items-center gap-gutter-sm text-left"
          >
            <span className="w-9 h-9 rounded bg-electric-blue flex items-center justify-center text-light-on-primary shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                bolt
              </span>
            </span>
            <div>
              <p className="font-headline text-title-md text-dark-on-surface whitespace-nowrap">
                VoltEdge AI
              </p>
              <p className="font-label text-label-sm text-dark-secondary whitespace-nowrap">
                EV Network Access Portal
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-gutter-xs px-3 py-2 rounded border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container-high font-label text-label-sm transition-colors"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-gutter-md sm:p-gutter-lg">
        <section className="w-full max-w-md bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-lg flex flex-col gap-gutter-md">
          {/* Header icon & title */}
          <div className="flex items-start gap-gutter-sm">
            <span className="w-10 h-10 rounded bg-light-primary-container/15 text-light-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {setupOpen
                  ? 'verified_user'
                  : viewMode === 'register'
                    ? 'person_add'
                    : viewMode === 'forgot' || viewMode === 'reset'
                      ? 'lock_reset'
                      : 'lock'}
              </span>
            </span>
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                {checking
                  ? 'Verifying Session...'
                  : setupOpen
                    ? 'Initialize Super Admin'
                    : viewMode === 'register'
                      ? 'Create VoltEdge Account'
                      : viewMode === 'forgot'
                        ? 'Forgot Password'
                        : viewMode === 'reset'
                          ? 'Set New Password'
                          : 'Sign In to VoltEdge AI'}
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                {checking
                  ? 'Checking session and OAuth configuration.'
                  : setupOpen
                    ? 'First-run setup: configure your primary Super Admin account stored in SQLite.'
                    : viewMode === 'register'
                      ? 'Register your EV driver or fleet member profile to manage sessions and payments.'
                      : viewMode === 'forgot'
                        ? 'Enter your registered email to receive a secure password reset link.'
                        : viewMode === 'reset'
                          ? 'Choose a strong replacement password for your account.'
                          : 'Access charging operations, AI load management, or live EV sessions.'}
              </p>
            </div>
          </div>

          {/* Quick mode switcher between Sign In and Create Account when not in reset/checking */}
          {!checking && viewMode !== 'reset' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded bg-light-surface-container border border-light-outline-variant">
              <button
                type="button"
                onClick={() => {
                  setSetupOpen(false);
                  switchMode('login');
                }}
                className={`py-2 rounded font-label text-label-sm transition-colors ${
                  !setupOpen && viewMode === 'login'
                    ? 'bg-dark-surface text-dark-on-surface'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupOpen(false);
                  switchMode('register');
                }}
                className={`py-2 rounded font-label text-label-sm transition-colors ${
                  !setupOpen && viewMode === 'register'
                    ? 'bg-dark-surface text-dark-on-surface'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2.5 font-body text-body-md"
            >
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="rounded border border-light-secondary bg-light-secondary-container text-light-on-secondary-container px-3 py-2.5 font-body text-body-md"
            >
              {successMessage}
            </div>
          )}

          {/* First-Run Unclaimed Super Admin Setup */}
          {!checking && setupOpen && isUnclaimed && (
            <form onSubmit={(e) => void handleClaimSetupSubmit(e)} className="flex flex-col gap-gutter-md">
              <div>
                <label htmlFor="admin-name" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Super Admin Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>
              <div>
                <label htmlFor="admin-email" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Super Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Super Admin Password (min. 8 chars)
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showAdminPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter secure password"
                    className="w-full rounded border border-light-outline-variant pl-3 pr-10 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showAdminPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="admin-confirm" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Confirm Password
                </label>
                <input
                  id="admin-confirm"
                  type={showAdminPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg transition-colors disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  key
                </span>
                <span>{submitting ? 'Configuring...' : 'Create Super Admin & Enter Console'}</span>
              </button>
            </form>
          )}

          {/* Email & Password Login */}
          {!checking && !setupOpen && viewMode === 'login' && (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="flex flex-col gap-gutter-md">
              {isUnclaimed && (
                <div className="rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-body text-label-sm text-light-on-surface-variant">
                    Super Admin not yet configured.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSetupOpen(true)}
                    className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                  >
                    Run Setup
                  </button>
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="driver@voltedge.ai"
                  className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="font-label text-label-sm text-light-on-surface">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(loginEmail);
                      switchMode('forgot');
                    }}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded border border-light-outline-variant pl-3 pr-10 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showLoginPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-light-outline-variant text-electric-blue focus:ring-electric-blue"
                />
                <span className="font-body text-body-md text-light-on-surface-variant">
                  Remember Me on this device (30 days)
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg transition-colors disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  login
                </span>
                <span>{submitting ? 'Signing In...' : 'Login'}</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-light-outline-variant" />
                <span className="px-3 font-label text-label-sm text-light-on-surface-variant">OR</span>
                <div className="flex-grow border-t border-light-outline-variant" />
              </div>

              {effectiveGoogleClientId ? (
                <div ref={googleBtnRef} className="w-full flex justify-center min-h-[44px]" />
              ) : (
                <button
                  type="button"
                  onClick={handleUnconfiguredGoogleClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-gutter-md py-2.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface font-label text-label-lg transition-colors"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                  <span>Continue with Google</span>
                </button>
              )}

              <p className="text-center font-body text-body-md text-light-on-surface-variant">
                New to VoltEdge AI?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-label text-light-primary hover:underline"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {/* User Registration */}
          {!checking && !setupOpen && viewMode === 'register' && (
            <form onSubmit={(e) => void handleRegisterSubmit(e)} className="flex flex-col gap-gutter-sm">
              <div>
                <label htmlFor="reg-name" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <div>
                <label htmlFor="reg-mobile" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Mobile Number
                </label>
                <input
                  id="reg-mobile"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={regMobile}
                  onChange={(e) => setRegMobile(e.target.value)}
                  placeholder="+1 (415) 555-0192"
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="8+ chars, upper, lower & number"
                    className="w-full rounded border border-light-outline-variant pl-3 pr-10 py-2 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showRegPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                <p
                  className={`font-label text-label-sm mt-1 ${
                    regStrength.valid ? 'text-light-secondary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {regStrength.label}
                </p>
              </div>

              <div>
                <label htmlFor="reg-confirm" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="reg-confirm"
                    type={showRegConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded border border-light-outline-variant pl-3 pr-10 py-2 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirm((v) => !v)}
                    aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showRegConfirm ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 rounded border-light-outline-variant text-electric-blue focus:ring-electric-blue"
                />
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  I agree to the VoltEdge AI{' '}
                  <strong className="text-light-on-surface">Terms &amp; Conditions</strong> and EV
                  Charging Service Policy.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="mt-1 w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg transition-colors disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  person_add
                </span>
                <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
              </button>

              {effectiveGoogleClientId ? (
                <div ref={googleBtnRef} className="w-full flex justify-center pt-1 min-h-[44px]" />
              ) : (
                <button
                  type="button"
                  onClick={handleUnconfiguredGoogleClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface font-label text-label-sm"
                >
                  <span>Sign up with Google</span>
                </button>
              )}

              <p className="text-center font-body text-body-md text-light-on-surface-variant pt-1">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-label text-light-primary hover:underline"
                >
                  Login here
                </button>
              </p>
            </form>
          )}

          {/* Forgot Password */}
          {!checking && !setupOpen && viewMode === 'forgot' && (
            <form onSubmit={(e) => void handleForgotSubmit(e)} className="flex flex-col gap-gutter-md">
              <div>
                <label htmlFor="forgot-email" className="block font-label text-label-sm text-light-on-surface mb-1">
                  Registered Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="driver@voltedge.ai"
                  className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg transition-colors disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  mail
                </span>
                <span>{submitting ? 'Sending Request...' : 'Send Password Reset Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-center font-label text-label-sm text-light-primary hover:underline"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {/* Reset Password */}
          {!checking && viewMode === 'reset' && (
            <div className="flex flex-col gap-gutter-md">
              {resetTokenStatus === 'checking' && (
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Validating secure reset token...
                </p>
              )}

              {resetTokenStatus === 'invalid' && (
                <div className="flex flex-col gap-gutter-md">
                  <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2.5 font-body text-body-md">
                    This password reset link is invalid or has expired. Please request a new reset email.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearResetToken?.();
                      switchMode('forgot');
                    }}
                    className="w-full py-2.5 rounded bg-electric-blue text-light-on-primary font-label text-label-lg hover:bg-light-primary"
                  >
                    Request New Reset Link
                  </button>
                </div>
              )}

              {resetTokenStatus === 'valid' && (
                <form onSubmit={(e) => void handleResetSubmit(e)} className="flex flex-col gap-gutter-md">
                  <div>
                    <label htmlFor="reset-pwd" className="block font-label text-label-sm text-light-on-surface mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="reset-pwd"
                        type={showResetPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={resetPasswordVal}
                        onChange={(e) => setResetPasswordVal(e.target.value)}
                        placeholder="8+ chars, upper, lower & number"
                        className="w-full rounded border border-light-outline-variant pl-3 pr-10 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPwd((v) => !v)}
                        aria-label={showResetPwd ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-light-on-surface-variant"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {showResetPwd ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                    <p
                      className={`font-label text-label-sm mt-1 ${
                        resetStrength.valid ? 'text-light-secondary' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {resetStrength.label}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="reset-confirm" className="block font-label text-label-sm text-light-on-surface mb-1">
                      Confirm New Password
                    </label>
                    <input
                      id="reset-confirm"
                      type={showResetPwd ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={resetConfirmVal}
                      onChange={(e) => setResetConfirmVal(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full rounded border border-light-outline-variant px-3 py-2.5 text-body-md bg-light-surface text-light-on-surface focus:outline-none focus:border-light-primary"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-electric-blue text-light-on-primary hover:bg-light-primary font-label text-label-lg disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      check_circle
                    </span>
                    <span>{submitting ? 'Updating Password...' : 'Update Password'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between text-light-on-surface-variant font-label text-label-sm">
            <span>RBAC • USD ($)</span>
            <span>SQLite WAL Protected</span>
          </div>
        </section>
      </main>
    </div>
  );
};
