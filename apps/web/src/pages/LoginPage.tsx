import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import styles from './LoginPage.module.css';

type LocationState = { from?: string };

function ProductMark() {
  return (
    <svg
      className={styles.mark}
      viewBox="0 0 40 40"
      width="40"
      height="40"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        fill="var(--color-accent)"
      />
      <circle
        cx="20"
        cy="20"
        r="9"
        fill="none"
        stroke="#fff"
        strokeWidth="2.25"
      />
      <circle cx="20" cy="20" r="3.25" fill="#fff" />
      <path
        d="M27.5 27.5 L32 32"
        stroke="#fff"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      className={styles.inlineIcon}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="3"
        y="7"
        width="10"
        height="7"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M5 7V5.5a3 3 0 0 1 6 0V7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M3 3l18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M9.9 5.5A10.5 10.5 0 0 1 12 5.25c5 0 9.27 3.11 10.75 7.5a11.4 11.4 0 0 1-4.05 5.05M6.1 6.1A11.5 11.5 0 0 0 1.25 12.75C2.73 17.14 7 20.25 12 20.25c1.4 0 2.74-.25 3.97-.7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      />
    </svg>
  );
}

export function LoginPage() {
  const { status, configured, signIn, completeNewPassword } = useAuth();
  const location = useLocation();
  const from =
    (location.state as LocationState | null)?.from &&
    (location.state as LocationState).from !== '/login'
      ? (location.state as LocationState).from
      : '/incidents';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [challengeSession, setChallengeSession] = useState<
    string | undefined
  >();
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  if (status === 'signed-in') {
    return <Navigate to={from ?? '/incidents'} replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setSubmitting(true);
    try {
      if (challengeSession !== undefined) {
        await completeNewPassword(email, newPassword, challengeSession);
        return;
      }
      const result = await signIn(email, password);
      if (result.status === 'new-password-required') {
        setChallengeSession(result.challengeSession);
        setPassword('');
        setShowPassword(false);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.panel} aria-labelledby="login-heading">
        <header className={styles.brandHeader}>
          <ProductMark />
          <div className={styles.brandCopy}>
            <p className={styles.productName}>IncidentLens AI</p>
            <p className={styles.kicker}>Operator console</p>
          </div>
        </header>

        <h1 id="login-heading" className={styles.title}>
          Sign in
        </h1>
        <p className={styles.lead}>
          AI-assisted incident detection, investigation, and management.
        </p>
        <p className={styles.powered}>Powered by AWS and Amazon Bedrock.</p>

        {!configured ? (
          <p className={styles.notice} role="status">
            Operator sign-in is not configured for this build.
          </p>
        ) : null}

        <form
          className={styles.form}
          onSubmit={(event) => void onSubmit(event)}
        >
          <label className={styles.label} htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            className={styles.input}
            type="email"
            name="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          {challengeSession === undefined ? (
            <>
              <label className={styles.label} htmlFor="login-password">
                Password
              </label>
              <div className={styles.passwordField}>
                <input
                  id="login-password"
                  className={`${styles.input} ${styles.passwordInput}`}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className={styles.visibilityToggle}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p className={styles.notice} role="status">
                A new password is required before you can continue.
              </p>
              <label className={styles.label} htmlFor="login-new-password">
                New password
              </label>
              <div className={styles.passwordField}>
                <input
                  id="login-new-password"
                  className={`${styles.input} ${styles.passwordInput}`}
                  type={showNewPassword ? 'text' : 'password'}
                  name="new-password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
                <button
                  type="button"
                  className={styles.visibilityToggle}
                  onClick={() => setShowNewPassword((value) => !value)}
                  aria-label={
                    showNewPassword ? 'Hide new password' : 'Show new password'
                  }
                  aria-pressed={showNewPassword}
                >
                  <EyeIcon open={showNewPassword} />
                </button>
              </div>
            </>
          )}

          {error !== undefined ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}

          <button className={styles.submit} type="submit" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className={styles.inviteNotice}>
          <LockIcon />
          <span>Secure operator access · Invitation only</span>
        </p>
      </section>

      <p className={styles.footer}>
        IncidentLens AI · Serverless Incident Management Platform
      </p>
    </div>
  );
}
