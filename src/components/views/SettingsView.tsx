import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  saveGlobalConfig,
  triggerForceCatalogRefresh,
} from '../../services/memorizerService';
import type { GlobalAppConfig } from '../../types/memorizer';
import { formatDateTime } from '../../utils/firestore';

interface SettingsViewProps {
  loading: boolean;
  globalConfig: GlobalAppConfig;
  onGlobalConfigChange: (next: GlobalAppConfig) => void;
  onCatalogVersionBumped: (nextVersion: number | null) => void;
}

const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isSignedIn() && request.auth.uid == userId;
    }

    function isAdmin() {
      return isSignedIn()
        && request.auth.token.email == "mohammad.001ekram@gmail.com"
        && request.auth.token.email_verified == true;
    }

    function isNotSuspended(userId) {
      return !exists(/databases/$(database)/documents/users/$(userId))
        || get(/databases/$(database)/documents/users/$(userId)).data.isSuspended != true;
    }

    function isValidUserDoc(data, userId) {
      return data.keys().hasAll(['uid', 'displayName', 'authMethod', 'role', 'isAdmin', 'isSuspended'])
        && data.uid is string
        && data.uid == userId
        && data.displayName is string
        && data.displayName.size() > 0
        && data.displayName.size() <= 120
        && data.authMethod in ['google', 'email', 'phone', 'guest']
        && data.role in ['user', 'admin']
        && data.isAdmin is bool
        && data.isSuspended is bool
        && (!('dailyWordGoal' in data) || (data.dailyWordGoal is int && data.dailyWordGoal >= 5 && data.dailyWordGoal <= 500));
    }

    function isValidSelfUserCreate(userId) {
      let data = request.resource.data;
      return isValidUserDoc(data, userId)
        && data.isSuspended == false
        && (
          (isAdmin() && data.isAdmin == true && data.role == 'admin')
          || (!isAdmin() && data.isAdmin == false && data.role == 'user')
        );
    }

    function isValidSelfUserUpdate(userId) {
      let data = request.resource.data;
      let existing = resource.data;
      return isValidUserDoc(data, userId)
        && data.isSuspended == existing.isSuspended
        && (
          (isAdmin() && data.isAdmin == true && data.role == 'admin')
          || (data.isAdmin == existing.isAdmin && data.role == existing.role)
        );
    }

    match /users/{userId} {
      allow get: if isOwner(userId) || isAdmin();
      allow list: if isAdmin();
      allow create: if (isOwner(userId) && isValidSelfUserCreate(userId)) || isAdmin();
      allow update: if (isOwner(userId) && isValidSelfUserUpdate(userId)) || isAdmin();
      allow delete: if isAdmin();

      match /sync/{docId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /courses/{courseId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /words/{wordId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /qbProgress/{questionId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /articles/{articleId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /books/{bookId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /examEnrollments/{courseId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }

      match /examAttempts/{attemptId} {
        allow read: if isOwner(userId) || isAdmin();
        allow write: if (isOwner(userId) && isNotSuspended(userId)) || isAdmin();
      }
    }

    match /examLeaderboards/{examId}/entries/{userId} {
      allow read: if isSignedIn();
      allow create, update: if (isOwner(userId) && isNotSuspended(userId)
        && request.resource.data.userId == userId
        && request.resource.data.examId == examId
        && request.resource.data.participantName is string
        && request.resource.data.participantName.size() > 0
        && request.resource.data.participantName.size() <= 120) || isAdmin();
      allow delete: if isOwner(userId) || isAdmin();
    }

    match /examCourseLeaderboards/{courseId}/entries/{userId} {
      allow read: if isSignedIn();
      allow create, update: if (isOwner(userId) && isNotSuspended(userId)
        && request.resource.data.userId == userId
        && request.resource.data.courseId == courseId
        && request.resource.data.participantName is string
        && request.resource.data.participantName.size() > 0
        && request.resource.data.participantName.size() <= 120) || isAdmin();
      allow delete: if isOwner(userId) || isAdmin();
    }

    match /appConfig/{configId} {
      allow read: if isSignedIn();
      allow write: if isAdmin();
    }

    // Remote Catalogs & Exam Controls managed from Web Admin Console
    match /contentCatalog/{itemId} {
      allow read: if isSignedIn();
      allow write: if isAdmin();
    }

    match /examCourseCatalog/{courseId} {
      allow read: if isSignedIn();
      allow write: if isAdmin();
    }

    match /examControls/{examId} {
      allow read: if isSignedIn();
      allow write: if isAdmin();
    }

    // Admin CollectionGroup Read Rules for Cross-User Analytics
    match /{path=**}/courses/{docId} {
      allow read: if isAdmin();
    }

    match /{path=**}/words/{docId} {
      allow read: if isAdmin();
    }

    match /{path=**}/books/{docId} {
      allow read: if isAdmin();
    }

    match /{path=**}/qbProgress/{docId} {
      allow read: if isAdmin();
    }

    match /{path=**}/examEnrollments/{docId} {
      allow read: if isAdmin();
    }

    match /{path=**}/examAttempts/{docId} {
      allow read: if isAdmin();
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

export function SettingsView({
  loading,
  globalConfig,
  onGlobalConfigChange,
  onCatalogVersionBumped,
}: SettingsViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState<GlobalAppConfig>(globalConfig);
  const [saving, setSaving] = useState(false);
  const [forcingRefresh, setForcingRefresh] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setForm(globalConfig);
  }, [globalConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

    if (
      !Number.isFinite(form.defaultDailyWordGoal) ||
      form.defaultDailyWordGoal < 5 ||
      form.defaultDailyWordGoal > 500
    ) {
      showToast('Invalid word goal', 'error', 'Default daily word goal must be 5–500.');
      return;
    }

    setSaving(true);
    try {
      await saveGlobalConfig(form, user.email);
      onGlobalConfigChange({
        ...form,
        defaultDailyWordGoal: Math.round(form.defaultDailyWordGoal),
        maintenanceNotice: form.maintenanceNotice.trim(),
        updatedBy: user.email,
      });
      showToast('Global config saved to appConfig/global', 'success');
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleForceRefresh = async () => {
    if (!user?.email || !user?.uid) return;
    setForcingRefresh(true);
    try {
      const nextVersion = await triggerForceCatalogRefresh(user.email, user.uid);
      onGlobalConfigChange({
        ...globalConfig,
        forceCatalogRefreshAt: Date.now(),
        updatedBy: user.email,
      });
      onCatalogVersionBumped(nextVersion);
      showToast(
        'Force catalog refresh signaled',
        'success',
        nextVersion
          ? `forceCatalogRefreshAt updated · Catalog v${nextVersion}`
          : 'forceCatalogRefreshAt updated'
      );
    } catch (err) {
      showToast('Refresh signal failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setForcingRefresh(false);
    }
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_SNIPPET);
      setCopied(true);
      showToast('Security rules copied to clipboard', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy failed', 'error', 'Select and copy the snippet manually.');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Global App Defaults (<span className="font-mono text-sm">appConfig/global</span>)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Controls default learner preferences, maintenance banner, and forced catalog sync.
              {globalConfig.updatedBy && (
                <span>
                  {' '}
                  · Updated by {globalConfig.updatedBy}
                  {globalConfig.updatedAt ? ` (${formatDateTime(globalConfig.updatedAt)})` : ''}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={forcingRefresh || loading}
              onClick={handleForceRefresh}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${forcingRefresh ? 'animate-spin' : ''}`} />
              Force Catalog Refresh
            </button>

            <button
              type="submit"
              disabled={saving || loading}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Global Config'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label
                htmlFor="default-word-goal"
                className="block text-xs font-medium text-slate-700"
              >
                Default Daily Word Goal (5 – 500)
              </label>
              <input
                id="default-word-goal"
                type="number"
                min={5}
                max={500}
                required
                value={form.defaultDailyWordGoal}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    defaultDailyWordGoal: Number(e.target.value),
                  }))
                }
                className="mt-1.5 min-h-[40px] w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Default Card Flip Animation
                  </span>
                  <span className="block text-xs text-slate-500">
                    Enable 3D flashcard flip motion for new installs
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={form.defaultFlipAnimation}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultFlipAnimation: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Default Haptic Feedback
                  </span>
                  <span className="block text-xs text-slate-500">
                    Enable subtle tactile vibration on card review &amp; quiz selection
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={form.defaultHaptic}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, defaultHaptic: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span className="font-medium text-slate-800">Last Force Catalog Refresh: </span>
              <span className="font-mono tabular-nums">
                {formatDateTime(globalConfig.forceCatalogRefreshAt)}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="maintenance-notice"
              className="block text-xs font-medium text-slate-700"
            >
              Maintenance Notice Announcement
            </label>
            <textarea
              id="maintenance-notice"
              rows={7}
              value={form.maintenanceNotice}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, maintenanceNotice: e.target.value }))
              }
              placeholder="Leave empty when no maintenance banner should appear in the app."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
        </div>
      </form>

      {/* Firestore Security Rule Snippets */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Firestore Security Rules Reference
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Includes <span className="font-mono">contentCatalog</span>,{' '}
                <span className="font-mono">examCourseCatalog</span>,{' '}
                <span className="font-mono">examControls</span>, and{' '}
                <span className="font-mono">appConfig</span> so signed-in learners can read and
                only <span className="font-mono">isAdmin()</span> can write.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyRules}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Rules
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
          <code>{FIRESTORE_RULES_SNIPPET}</code>
        </pre>
      </section>
    </div>
  );
}
