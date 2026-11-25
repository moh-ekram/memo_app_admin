import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  ExternalLink,
  FolderOpen,
  Layers,
  Megaphone,
  ShieldCheck,
  Users,
  UserX,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { saveMaintenanceNoticeOnly } from '../../services/memorizerService';
import type {
  AdminSection,
  ContentCatalogItem,
  ContentSourcesConfig,
  ExamControlItem,
  ExamCourseCatalogItem,
  GlobalAppConfig,
  UserProfile,
} from '../../types/memorizer';
import { formatRelativeTime, isSafeHttpUrl } from '../../utils/firestore';
import { StatusBadge, examStatusToTone } from '../StatusBadge';

interface OverviewViewProps {
  loading: boolean;
  users: UserProfile[];
  contentCatalog: ContentCatalogItem[];
  courses: ExamCourseCatalogItem[];
  examControls: ExamControlItem[];
  sources: ContentSourcesConfig;
  globalConfig: GlobalAppConfig;
  onNavigate: (section: AdminSection) => void;
  onGlobalConfigUpdated: (next: GlobalAppConfig) => void;
}

export function OverviewView({
  loading,
  users,
  contentCatalog,
  courses,
  examControls,
  sources,
  globalConfig,
  onNavigate,
  onGlobalConfigUpdated,
}: OverviewViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [noticeDraft, setNoticeDraft] = useState(globalConfig.maintenanceNotice);
  const [savingNotice, setSavingNotice] = useState(false);

  useEffect(() => {
    setNoticeDraft(globalConfig.maintenanceNotice);
  }, [globalConfig.maintenanceNotice]);

  const totalUsers = users.length;
  const activeAdmins = users.filter((u) => u.isAdmin || u.role === 'admin').length;
  const suspendedUsers = users.filter((u) => u.isSuspended).length;

  const sourceEntries = [
    { key: 'coursesDriveUrl', label: 'Courses Folder', url: sources.coursesDriveUrl },
    {
      key: 'questionBankDriveUrl',
      label: 'Question Bank Folder',
      url: sources.questionBankDriveUrl,
    },
    { key: 'booksDriveUrl', label: 'Books Folder', url: sources.booksDriveUrl },
    { key: 'apkUploadDriveUrl', label: 'APK Upload Drive', url: sources.apkUploadDriveUrl },
    { key: 'articlesSourceUrl', label: 'Articles Source', url: sources.articlesSourceUrl },
    { key: 'examsSourceUrl', label: 'Exams Source', url: sources.examsSourceUrl },
  ];
  const configuredSourcesCount = sourceEntries.filter((s) => s.url.trim().length > 0).length;

  const publishedCatalogCount = contentCatalog.filter((c) => c.isPublished).length;
  const publishedCoursesCount = courses.filter((c) => c.isPublished).length;
  const runningExamsCount = examControls.filter((e) => e.status === 'Running').length;

  const handleSaveNotice = async (nextText: string) => {
    if (!user?.email) return;
    setSavingNotice(true);
    try {
      await saveMaintenanceNoticeOnly(nextText, user.email);
      setNoticeDraft(nextText);
      onGlobalConfigUpdated({
        ...globalConfig,
        maintenanceNotice: nextText.trim(),
        updatedBy: user.email,
      });
      showToast(
        nextText.trim() ? 'Maintenance notice published' : 'Maintenance notice cleared',
        'success'
      );
    } catch (err) {
      showToast(
        'Failed to update maintenance notice',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingNotice(false);
    }
  };

  const summaryCards = [
    {
      label: 'Total Users',
      value: totalUsers,
      subtext: `${activeAdmins} admins · ${suspendedUsers} suspended`,
      icon: Users,
      onClick: () => onNavigate('users'),
    },
    {
      label: 'Content Catalog',
      value: `${publishedCatalogCount} / ${contentCatalog.length}`,
      subtext: 'Published items across 4 tabs',
      icon: Layers,
      onClick: () => onNavigate('catalog'),
    },
    {
      label: 'Drive & Sheet Sources',
      value: `${configuredSourcesCount} / ${sourceEntries.length}`,
      subtext: `Catalog v${sources.catalogVersion} · ${sources.extraSources.length} extra`,
      icon: FolderOpen,
      onClick: () => onNavigate('sources'),
    },
    {
      label: 'Exam Courses & Running',
      value: `${publishedCoursesCount} / ${runningExamsCount}`,
      subtext: `${courses.length} courses · ${examControls.length} controls`,
      icon: CalendarCheck2,
      onClick: () => onNavigate('courses'),
    },
    {
      label: 'Suspended Accounts',
      value: suspendedUsers,
      subtext: `${users.filter((u) => Date.now() - u.lastActiveAt < 86400000).length} active in 24h`,
      icon: suspendedUsers > 0 ? UserX : ShieldCheck,
      onClick: () => onNavigate('users'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Summary KPI Grid */}
      <section aria-label="Summary Metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {loading
            ? Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[116px] animate-pulse rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="h-3.5 w-24 rounded bg-slate-200" />
                  <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
                  <div className="mt-2 h-3 w-32 rounded bg-slate-100" />
                </div>
              ))
            : summaryCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.label}
                    type="button"
                    onClick={card.onClick}
                    className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-indigo-300"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">{card.label}</span>
                      <Icon className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-indigo-600" />
                    </div>
                    <div className="mt-3 font-display text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                      {card.value}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">{card.subtext}</p>
                  </button>
                );
              })}
        </div>
      </section>

      {/* Quick Actions: Drive Sources + Maintenance Notice */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Remote Drive &amp; Sheet Folders
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Jump directly to content folders controlled from{' '}
                <span className="font-mono">appConfig/sources</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sources')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
            >
              Manage Sources
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sourceEntries.map((item) => {
              const hasUrl = item.url.trim().length > 0 && isSafeHttpUrl(item.url);
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{item.label}</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {hasUrl ? item.url : 'Not configured'}
                    </p>
                  </div>
                  {hasUrl ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('sources')}
                      className="inline-flex min-h-[34px] shrink-0 items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                    >
                      Set URL
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Megaphone className="h-4 w-4 text-indigo-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Maintenance Notice
              </h2>
            </div>
            <StatusBadge
              tone={globalConfig.maintenanceNotice.trim() ? 'upcoming' : 'archive'}
              label={globalConfig.maintenanceNotice.trim() ? 'Active Banner' : 'Inactive'}
            />
          </div>

          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Broadcast a live notice banner inside the Memorizer Android app via{' '}
            <span className="font-mono text-slate-700">appConfig/global</span>. Leave blank to
            hide the banner.
          </p>

          <textarea
            value={noticeDraft}
            onChange={(e) => setNoticeDraft(e.target.value)}
            rows={3}
            placeholder="e.g. Scheduled exam server maintenance tonight 11:00 PM – 11:30 PM."
            className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={savingNotice || !globalConfig.maintenanceNotice.trim()}
              onClick={() => handleSaveNotice('')}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              Clear Notice
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
              >
                All Settings
              </button>
              <button
                type="button"
                disabled={savingNotice}
                onClick={() => handleSaveNotice(noticeDraft)}
                className="min-h-[38px] rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
              >
                {savingNotice ? 'Saving...' : 'Publish Notice'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Exam Controls & Recent Active Users */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live &amp; Upcoming Exams
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Manage Exams
            </button>
          </div>
          {loading ? (
            <div className="mt-4 space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : examControls.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No exam controls configured yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {examControls.slice(0, 5).map((exam) => (
                <div key={exam.examId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      #{exam.serialNumber} {exam.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {exam.courseId || 'Unassigned'} · {exam.examDate || 'No date'}{' '}
                      {exam.startTime ? `${exam.startTime}–${exam.endTime}` : ''}
                    </p>
                  </div>
                  <StatusBadge tone={examStatusToTone(exam.status)} label={exam.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recently Active Learners
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View All Users
            </button>
          </div>
          {loading ? (
            <div className="mt-4 space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No user records found.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {users.slice(0, 5).map((u) => (
                <div key={u.uid} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {u.displayName || 'Unnamed User'}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {u.email || u.phoneNumber || u.uid} · {u.authMethod}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                    {formatRelativeTime(u.lastActiveAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
