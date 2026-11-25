import { useEffect, useState } from 'react';
import { ExternalLink, Info, RotateCcw, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { saveContentSources } from '../../services/memorizerService';
import {
  DEFAULT_CONTENT_SOURCES,
  type ContentSourcesConfig,
} from '../../types/memorizer';
import { formatDateTime, isSafeHttpUrl } from '../../utils/firestore';

interface SourcesViewProps {
  loading: boolean;
  sources: ContentSourcesConfig;
  onSourcesChange: (next: ContentSourcesConfig) => void;
}

type SourceFieldKey =
  | 'coursesDriveUrl'
  | 'questionBankDriveUrl'
  | 'booksDriveUrl'
  | 'articlesDriveUrl'
  | 'examsSourceUrl'
  | 'apkUploadDriveUrl';

const SOURCE_CARDS: {
  key: SourceFieldKey;
  title: string;
  description: string;
  placeholder: string;
  defaultUrl?: string;
}[] = [
  {
    key: 'coursesDriveUrl',
    title: 'Courses',
    description: 'Google Drive folder holding flashcard & vocabulary course CSV/XLSX decks.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.coursesDriveUrl,
  },
  {
    key: 'questionBankDriveUrl',
    title: 'Q. Bank',
    description: 'Google Drive folder for subject-wise MCQ question banks and practice sets.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.questionBankDriveUrl,
  },
  {
    key: 'booksDriveUrl',
    title: 'Books',
    description: 'Google Drive folder containing PDF textbooks and study reference guides.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.booksDriveUrl,
  },
  {
    key: 'articlesDriveUrl',
    title: 'Articles',
    description: 'Optional Google Drive folder or Sheet URL for curated reading articles.',
    placeholder: 'https://drive.google.com/drive/folders/...',
  },
  {
    key: 'examsSourceUrl',
    title: 'Exams',
    description: 'Master Google Drive folder or Google Sheet workbook URL for live exams.',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
  },
  {
    key: 'apkUploadDriveUrl',
    title: 'APK Drive',
    description: 'Google Drive release folder where signed Memorizer APK builds are hosted.',
    placeholder: 'https://drive.google.com/drive/folders/...',
    defaultUrl: DEFAULT_CONTENT_SOURCES.apkUploadDriveUrl,
  },
];

export function SourcesView({ loading, sources, onSourcesChange }: SourcesViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState<ContentSourcesConfig>(sources);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(sources);
  }, [sources]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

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

    setSaving(true);
    try {
      await saveContentSources(form, user.email);
      const next: ContentSourcesConfig = {
        ...form,
        updatedBy: user.email,
      };
      onSourcesChange(next);
      showToast('Content sources saved to appConfig/sources', 'success');
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Hybrid Content Sources (<span className="font-mono text-sm">appConfig/sources</span>)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Update remote Google Drive and Sheet URLs without rebuilding or re-uploading the
            Android APK.
            {sources.updatedBy && (
              <span>
                {' '}
                · Last saved by {sources.updatedBy}
                {sources.updatedAt ? ` on ${formatDateTime(sources.updatedAt)}` : ''}
              </span>
            )}
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || loading}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save All Sources'}
        </button>
      </div>

      {/* 6 Source Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SOURCE_CARDS.map((card) => {
          const val = form[card.key];
          const isValidExternal = val.trim().length > 0 && isSafeHttpUrl(val);

          return (
            <div
              key={card.key}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    {card.title}
                  </h3>
                  {card.defaultUrl && val !== card.defaultUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, [card.key]: card.defaultUrl! }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset Default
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

              <div className="mt-3.5 flex items-center justify-between gap-2 pt-2">
                <span className="font-mono text-[11px] text-slate-400">{card.key}</span>
                {isValidExternal ? (
                  <a
                    href={val.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                  >
                    Open in Google Drive
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">Enter a valid http(s) URL</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Guide Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <div className="space-y-2 text-xs leading-relaxed text-slate-600">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              How Remote Drive & Sheet Updates Work
            </h3>
            <p>
              1. Keep sharing permissions on your Google Drive folders and Google Sheets set to{' '}
              <span className="font-medium text-slate-800">Anyone with the link can view</span>{' '}
              so the Memorizer Android client can fetch workbook exports without OAuth prompts.
            </p>
            <p>
              2. Editing vocabulary spreadsheets, adding PDFs to the Books folder, or updating
              question bank workbooks inside the linked Drive folders takes effect immediately on
              learners&apos; next sync—no Play Store or APK rebuild required.
            </p>
            <p>
              3. Use <span className="font-medium text-slate-800">Courses &amp; Exams</span> to
              publish new workbook URLs in <span className="font-mono">examCourseCatalog</span> or
              flip live <span className="font-mono">Running / Upcoming / Archive</span> schedules.
            </p>
          </div>
        </div>
      </section>
    </form>
  );
}
