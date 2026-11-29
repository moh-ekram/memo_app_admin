import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  ExternalLink,
  HelpCircle,
  Megaphone,
  Users,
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
import {
  EXCEL_TABLE,
  EXCEL_TABLE_WRAPPER,
  EXCEL_TBODY,
  EXCEL_TD,
  EXCEL_TD_INDEX,
  EXCEL_TH,
  EXCEL_TH_INDEX,
  EXCEL_THEAD_ROW,
  EXCEL_TR,
} from '../../utils/excelStyles';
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

  const courseItems = contentCatalog.filter((c) => c.type === 'course' && !c.isDeleted);
  const bookItems = contentCatalog.filter((c) => c.type === 'book' && !c.isDeleted);
  const qbItems = contentCatalog.filter((c) => c.type === 'qb' && !c.isDeleted);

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
      label: 'Courses',
      value: `${courseItems.filter((c) => c.isPublished).length} / ${courseItems.length}`,
      subtext: 'Active / total',
      icon: BookOpen,
      onClick: () => onNavigate('courses_catalog'),
    },
    {
      label: 'Exams & Running',
      value: `${publishedCoursesCount} / ${runningExamsCount}`,
      subtext: `${examControls.length} exams`,
      icon: CalendarCheck2,
      onClick: () => onNavigate('exams'),
    },
    {
      label: 'Users',
      value: totalUsers,
      subtext: `${activeAdmins} admins · ${suspendedUsers} suspended`,
      icon: Users,
      onClick: () => onNavigate('users'),
    },
    {
      label: 'Books',
      value: `${bookItems.filter((b) => b.isPublished).length} / ${bookItems.length}`,
      subtext: 'Active / total',
      icon: BookMarked,
      onClick: () => onNavigate('books_catalog'),
    },
    {
      label: 'Question Bank',
      value: `${qbItems.filter((q) => q.isPublished).length} / ${qbItems.length}`,
      subtext: 'Active / total',
      icon: HelpCircle,
      onClick: () => onNavigate('qb_catalog'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Summary KPI Grid */}
      <section aria-label="Summary Metrics">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {loading
            ? Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[104px] animate-pulse rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div className="h-3 w-20 rounded bg-slate-200" />
                  <div className="mt-3 h-7 w-16 rounded bg-slate-200" />
                </div>
              ))
            : summaryCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.label}
                    type="button"
                    onClick={card.onClick}
                    className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-indigo-300"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">{card.label}</span>
                      <Icon className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-indigo-600" />
                    </div>
                    <div className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                      {card.value}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{card.subtext}</p>
                  </button>
                );
              })}
        </div>
      </section>

      {/* Drive Sources Excel Table + Maintenance Notice */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className={`${EXCEL_TABLE_WRAPPER} lg:col-span-7`}>
          <div className="flex items-center justify-between gap-4 border-b border-slate-300 bg-slate-50 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900">Drive Sources</h2>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                v{sources.catalogVersion}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sources')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
            >
              Manage
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className={EXCEL_TABLE}>
              <thead>
                <tr className={EXCEL_THEAD_ROW}>
                  <th className={EXCEL_TH_INDEX}>#</th>
                  <th className={EXCEL_TH}>Source</th>
                  <th className={EXCEL_TH}>URL</th>
                  <th className={`${EXCEL_TH} text-right`}>Link</th>
                </tr>
              </thead>
              <tbody className={EXCEL_TBODY}>
                {sourceEntries.map((item, idx) => {
                  const hasUrl = item.url.trim().length > 0 && isSafeHttpUrl(item.url);
                  return (
                    <tr key={item.key} className={EXCEL_TR}>
                      <td className={EXCEL_TD_INDEX}>{idx + 1}</td>
                      <td className={`${EXCEL_TD} font-medium text-slate-900 whitespace-nowrap`}>
                        {item.label}
                      </td>
                      <td className={`${EXCEL_TD} max-w-[260px] truncate font-mono text-[11px] text-slate-500`}>
                        {hasUrl ? item.url : 'Not set'}
                      </td>
                      <td className={`${EXCEL_TD} text-right whitespace-nowrap`}>
                        {hasUrl ? (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                          >
                            Open
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate('sources')}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Set
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-indigo-600" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Maintenance Notice
                </h2>
              </div>
              <StatusBadge
                tone={globalConfig.maintenanceNotice.trim() ? 'upcoming' : 'archive'}
                label={globalConfig.maintenanceNotice.trim() ? 'Active' : 'Inactive'}
              />
            </div>

            <textarea
              value={noticeDraft}
              onChange={(e) => setNoticeDraft(e.target.value)}
              rows={4}
              placeholder="Notice message (optional)"
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={savingNotice || !globalConfig.maintenanceNotice.trim()}
              onClick={() => handleSaveNotice('')}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              Clear
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
              >
                Settings
              </button>
              <button
                type="button"
                disabled={savingNotice}
                onClick={() => handleSaveNotice(noticeDraft)}
                className="min-h-[34px] rounded-lg bg-indigo-600 px-3.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
              >
                {savingNotice ? 'Saving...' : 'Publish'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Exams & Learners Excel Tables */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className={EXCEL_TABLE_WRAPPER}>
          <div className="flex items-center justify-between border-b border-slate-300 bg-slate-50 px-4 py-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Exams ({examControls.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Manage
            </button>
          </div>
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : examControls.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No exams configured.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className={EXCEL_TABLE}>
                <thead>
                  <tr className={EXCEL_THEAD_ROW}>
                    <th className={EXCEL_TH_INDEX}>#</th>
                    <th className={EXCEL_TH}>Exam</th>
                    <th className={EXCEL_TH}>Subject</th>
                    <th className={EXCEL_TH}>RunningDate</th>
                    <th className={EXCEL_TH}>Status</th>
                  </tr>
                </thead>
                <tbody className={EXCEL_TBODY}>
                  {examControls.slice(0, 6).map((exam) => (
                    <tr key={exam.examId} className={EXCEL_TR}>
                      <td className={EXCEL_TD_INDEX}>{exam.serialNumber}</td>
                      <td className={`${EXCEL_TD} font-medium text-slate-900`}>
                        <span className="block max-w-[180px] truncate">{exam.title}</span>
                      </td>
                      <td className={`${EXCEL_TD} text-slate-600 whitespace-nowrap`}>
                        {exam.subject}
                      </td>
                      <td className={`${EXCEL_TD} font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap`}>
                        {exam.runningDate || exam.examDate || '—'}
                      </td>
                      <td className={`${EXCEL_TD} whitespace-nowrap`}>
                        <StatusBadge tone={examStatusToTone(exam.status)} label={exam.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={EXCEL_TABLE_WRAPPER}>
          <div className="flex items-center justify-between border-b border-slate-300 bg-slate-50 px-4 py-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Recent Users ({users.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View All
            </button>
          </div>
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No users found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className={EXCEL_TABLE}>
                <thead>
                  <tr className={EXCEL_THEAD_ROW}>
                    <th className={EXCEL_TH_INDEX}>#</th>
                    <th className={EXCEL_TH}>Learner</th>
                    <th className={EXCEL_TH}>Auth</th>
                    <th className={`${EXCEL_TH} text-right`}>Active</th>
                  </tr>
                </thead>
                <tbody className={EXCEL_TBODY}>
                  {users.slice(0, 6).map((u, idx) => (
                    <tr key={u.uid} className={EXCEL_TR}>
                      <td className={EXCEL_TD_INDEX}>{idx + 1}</td>
                      <td className={EXCEL_TD}>
                        <p className="max-w-[180px] truncate font-medium text-slate-900">
                          {u.displayName || 'Unnamed'}
                        </p>
                        <p className="max-w-[180px] truncate font-mono text-[11px] text-slate-500">
                          {u.email || u.phoneNumber || u.uid}
                        </p>
                      </td>
                      <td className={`${EXCEL_TD} capitalize text-slate-600 whitespace-nowrap`}>
                        {u.authMethod}
                      </td>
                      <td className={`${EXCEL_TD} text-right font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap`}>
                        {formatRelativeTime(u.lastActiveAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
