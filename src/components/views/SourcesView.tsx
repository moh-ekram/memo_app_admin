import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Info,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  initializeDefaultSources,
  saveContentSources,
} from '../../services/memorizerService';
import {
  DEFAULT_CONTENT_SOURCES,
  type ContentSourcesConfig,
  type ExtraSourceCategory,
  type ExtraSourceItem,
} from '../../types/memorizer';
import { formatDateTime, isSafeHttpUrl } from '../../utils/firestore';
import { StatusBadge } from '../StatusBadge';

interface SourcesViewProps {
  loading: boolean;
  sources: ContentSourcesConfig;
  onSourcesChange: (next: ContentSourcesConfig) => void;
}

type PrimarySourceFieldKey =
  | 'coursesDriveUrl'
  | 'questionBankDriveUrl'
  | 'booksDriveUrl'
  | 'apkUploadDriveUrl'
  | 'articlesSourceUrl'
  | 'examsSourceUrl';

const SOURCE_CARDS: {
  key: PrimarySourceFieldKey;
  title: string;
  description: string;
  placeholder: string;
  defaultUrl?: string;
}[] = [
  {
    key: 'coursesDriveUrl',
    title: 'Courses Drive Folder',
    description: 'Google Drive folder holding flashcard & vocabulary course spreadsheets.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.coursesDriveUrl,
  },
  {
    key: 'questionBankDriveUrl',
    title: 'Question Bank Drive Folder',
    description: 'Google Drive folder for subject-wise MCQ question banks and practice sets.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.questionBankDriveUrl,
  },
  {
    key: 'booksDriveUrl',
    title: 'Books Drive Folder',
    description: 'Google Drive folder containing PDF textbooks and study reference guides.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.booksDriveUrl,
  },
  {
    key: 'apkUploadDriveUrl',
    title: 'APK Upload Drive Folder',
    description: 'Google Drive release folder where signed Memorizer APK builds are hosted.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.apkUploadDriveUrl,
  },
  {
    key: 'articlesSourceUrl',
    title: 'Articles Source URL',
    description: 'Google Drive folder, Google Doc, or Google Sheet URL for reading articles.',
    placeholder: 'https://drive.google.com/drive/folders/... or https://docs.google.com/...',
  },
  {
    key: 'examsSourceUrl',
    title: 'Exams Source URL',
    description: 'Google Drive folder or Google Sheet URL for exam courses, routine & questions.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
  },
];

const EXTRA_CATEGORY_OPTIONS: { value: ExtraSourceCategory; label: string }[] = [
  { value: 'course', label: 'Course' },
  { value: 'qb', label: 'Question Bank' },
  { value: 'book', label: 'Book' },
  { value: 'article', label: 'Article' },
  { value: 'exam', label: 'Exam' },
];

export function SourcesView({ loading, sources, onSourcesChange }: SourcesViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState<ContentSourcesConfig>(sources);
  const [cachedPrimaryUrls, setCachedPrimaryUrls] = useState<
    Partial<Record<PrimarySourceFieldKey, string>>
  >({});
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);

  useEffect(() => {
    setForm(sources);
  }, [sources]);

  const handleTogglePrimaryActive = (key: PrimarySourceFieldKey, defaultUrl?: string) => {
    const current = form[key].trim();
    if (current) {
      setCachedPrimaryUrls((prev) => ({ ...prev, [key]: current }));
      setForm((prev) => ({ ...prev, [key]: '' }));
    } else {
      const restored = cachedPrimaryUrls[key] || defaultUrl || '';
      setForm((prev) => ({ ...prev, [key]: restored }));
    }
  };

  const handleAddExtraSource = () => {
    const nextItem: ExtraSourceItem = {
      id: `src_${Date.now().toString(36)}`,
      category: 'course',
      label: '',
      url: '',
      isActive: true,
    };
    setForm((prev) => ({
      ...prev,
      extraSources: [...prev.extraSources, nextItem],
    }));
  };

  const handleUpdateExtraSource = (
    id: string,
    patch: Partial<Omit<ExtraSourceItem, 'id'>>
  ) => {
    setForm((prev) => ({
      ...prev,
      extraSources: prev.extraSources.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveExtraSource = (id: string) => {
    setForm((prev) => ({
      ...prev,
      extraSources: prev.extraSources.filter((item) => item.id !== id),
    }));
  };

  const handleInitializeDefaults = async () => {
    if (!user?.uid) return;
    setInitializing(true);
    try {
      const initialized = await initializeDefaultSources(user.uid);
      setForm(initialized);
      onSourcesChange(initialized);
      showToast(
        'Default Google Drive links initialized',
        'success',
        `Saved to appConfig/sources (v${initialized.catalogVersion})`
      );
    } catch (err) {
      showToast('Initialization failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setInitializing(false);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;

    for (const card of SOURCE_CARDS) {
      const val = form[card.key].trim();
      if (val && !isSafeHttpUrl(val)) {
        showToast(
          `Invalid URL for ${card.title}`,
          'error',
          'URLs must begin with https:// or http://'
        );
        return;
      }
    }

    for (const extra of form.extraSources) {
      if (!extra.label.trim()) {
        showToast('Extra source label required', 'error', 'Give every extra source link a label.');
        return;
      }
      if (!extra.url.trim() || !isSafeHttpUrl(extra.url)) {
        showToast(
          `Invalid URL for "${extra.label || 'Extra Source'}"`,
          'error',
          'Extra sources must have a valid https:// or http:// URL.'
        );
        return;
      }
    }

    setSaving(true);
    try {
      const nextVersion = await saveContentSources(form, user.uid);
      const updated: ContentSourcesConfig = {
        ...form,
        catalogVersion: nextVersion,
        existsInFirestore: true,
        updatedBy: user.uid,
      };
      onSourcesChange(updated);
      showToast(
        'Sources saved & published to app',
        'success',
        `appConfig/sources updated · Catalog v${nextVersion}`
      );
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {/* Initialize Banner if appConfig/sources doesn't exist yet */}
      {!loading && sources.existsInFirestore === false && (
        <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-indigo-950">
              appConfig/sources is not created in Firestore yet
            </p>
            <p className="mt-0.5 text-xs text-indigo-800">
              Initialize it with the 4 production Google Drive folder URLs currently used by the
              Android app.
            </p>
          </div>
          <button
            type="button"
            disabled={initializing}
            onClick={handleInitializeDefaults}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            {initializing ? 'Initializing...' : 'Initialize / Reset Default Links'}
          </button>
        </div>
      )}

      {/* Header Action Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Remote Drive &amp; Content Sources (
              <span className="font-mono text-sm">appConfig/sources</span>)
            </h2>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 tabular-nums">
              v{form.catalogVersion}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Saving automatically increments <span className="font-mono">catalogVersion</span> so
            the Android app silently re-syncs without an APK rebuild.
            {sources.updatedAt ? ` · Last synced ${formatDateTime(sources.updatedAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={initializing || saving || loading}
            onClick={handleInitializeDefaults}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Initialize / Reset Default Links
          </button>

          <button
            type="submit"
            disabled={saving || loading}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Publishing...' : 'Save & Publish to App'}
          </button>
        </div>
      </div>

      {/* Primary Source Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SOURCE_CARDS.map((card) => {
          const val = form[card.key];
          const isActive = val.trim().length > 0;
          const isValidExternal = isActive && isSafeHttpUrl(val);

          return (
            <div
              key={card.key}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {card.title}
                    </h3>
                    <StatusBadge
                      tone={isActive ? 'published' : 'archive'}
                      label={isActive ? 'Active' : 'Inactive'}
                    />
                  </div>
                  {card.defaultUrl && val !== card.defaultUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, [card.key]: card.defaultUrl! }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Default
                    </button>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {card.description}
                </p>

                <input
                  type="url"
                  value={val}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, [card.key]: e.target.value }))
                  }
                  placeholder={card.placeholder}
                  className="mt-3 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-2">
                <span className="font-mono text-[11px] text-slate-400">{card.key}</span>
                <div className="flex items-center gap-2">
                  {(isActive || cachedPrimaryUrls[card.key] || card.defaultUrl) && (
                    <button
                      type="button"
                      onClick={() => handleTogglePrimaryActive(card.key, card.defaultUrl)}
                      className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {isActive ? 'Set Inactive' : 'Activate'}
                    </button>
                  )}
                  {isValidExternal && (
                    <a
                      href={val.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                    >
                      Open in Drive
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Extra Source Links */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Extra Source Links ({form.extraSources.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Attach additional Google Drive folders or Google Sheets per category and toggle
              visibility independently.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddExtraSource}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Extra Source Link
          </button>
        </div>

        {form.extraSources.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No extra source links added. Click &ldquo;Add Extra Source Link&rdquo; to attach
            additional folders or sheets.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {form.extraSources.map((extra) => {
              const validExtraUrl = extra.url.trim() && isSafeHttpUrl(extra.url);
              return (
                <div
                  key={extra.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 lg:grid-cols-12 lg:items-center"
                >
                  <div className="lg:col-span-2">
                    <select
                      value={extra.category}
                      onChange={(e) =>
                        handleUpdateExtraSource(extra.id, {
                          category: e.target.value as ExtraSourceCategory,
                        })
                      }
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                    >
                      {EXTRA_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-3">
                    <input
                      type="text"
                      value={extra.label}
                      onChange={(e) =>
                        handleUpdateExtraSource(extra.id, { label: e.target.value })
                      }
                      placeholder="Label (e.g. BCS Batch 2)"
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-4">
                    <input
                      type="url"
                      value={extra.url}
                      onChange={(e) =>
                        handleUpdateExtraSource(extra.id, { url: e.target.value })
                      }
                      placeholder="https://drive.google.com/... or https://docs.google.com/..."
                      className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 lg:col-span-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateExtraSource(extra.id, { isActive: !extra.isActive })
                      }
                      className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        extra.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {extra.isActive ? 'Active' : 'Inactive'}
                    </button>

                    {validExtraUrl && (
                      <a
                        href={extra.url.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-indigo-700 whitespace-nowrap"
                        title="Open in Drive"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRemoveExtraSource(extra.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      aria-label="Remove extra source"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Guide Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <div className="space-y-1.5 text-xs leading-relaxed text-slate-600">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              How Remote Drive &amp; Sheet Sync Works
            </h3>
            <p>
              1. Set Google Drive folders and Google Sheets sharing to{' '}
              <span className="font-medium text-slate-800">Anyone with the link can view</span>.
            </p>
            <p>
              2. Every save in Sources, Content Catalog, or Exam Controls increments{' '}
              <span className="font-mono">catalogVersion</span> inside{' '}
              <span className="font-mono">appConfig/sources</span> so the Android app detects the
              update and silently refreshes content without exposing Drive URLs or upload UI to
              regular users.
            </p>
          </div>
        </div>
      </section>
    </form>
  );
}
