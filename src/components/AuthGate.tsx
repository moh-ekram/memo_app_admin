import React from 'react';
import { BookOpenCheck, LogOut, ShieldAlert, ShieldCheck, KeyRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isFirebaseConfigured, missingFirebaseEnvKeys } from '../lib/firebase';
import { PRIMARY_ADMIN_EMAIL } from '../types/memorizer';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    user,
    loading,
    isAuthorizedAdmin,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useAuth();

  if (!isFirebaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
            Firebase Environment Variables Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Connect this dashboard to your existing{' '}
            <span className="font-mono text-xs font-medium text-slate-800">
              memorizer-app-ddec5
            </span>{' '}
            Firebase project by defining the Web SDK variables in your{' '}
            <span className="font-mono text-xs font-medium text-slate-800">.env</span> file
            (see <span className="font-mono text-xs font-medium text-slate-800">.env.example</span>).
          </p>
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-700">Missing variables</p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-slate-600">
              {missingFirebaseEnvKeys.map((envKey) => (
                <li key={envKey}>{envKey}</li>
              ))}
            </ul>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            Optional variables: <span className="font-mono">VITE_FIREBASE_STORAGE_BUCKET</span> and{' '}
            <span className="font-mono">VITE_FIREBASE_MESSAGING_SENDER_ID</span>. Restart the dev
            server after updating environment variables.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" />
          <p className="mt-4 text-sm font-medium text-slate-700">
            Verifying administrator session...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <BookOpenCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                Memorizer Admin
              </h1>
              <p className="text-xs text-slate-500">
                Remote control panel · memorizer-app-ddec5
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-6">
            <h2 className="text-base font-semibold text-slate-900">Administrator Sign-In</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Sign in with the verified primary Google account to manage users, exam schedules,
              leaderboards, and remote content sources.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={signInWithGoogle}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-3 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                />
              </svg>
              Sign in with Google
            </button>

            <div className="mt-5 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Restricted to verified primary administrator access</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
            Access Denied — Admin Only
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            This dashboard strictly restricts all Firestore access to the verified primary
            administrator ({PRIMARY_ADMIN_EMAIL}).
          </p>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Signed-in account</span>
              <span className="truncate font-mono font-medium text-slate-900">
                {user.email || 'No email'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-slate-500">Email verified</span>
              <span className="font-medium text-slate-900">
                {user.emailVerified ? 'Verified' : 'Unverified'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={signOutUser}
            className="mt-6 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
