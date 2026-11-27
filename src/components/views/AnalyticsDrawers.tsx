import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteCourseLeaderboardEntry,
  deleteExamLeaderboardEntry,
  fetchBookAnalytics,
  fetchCourseAnalytics,
  fetchCourseLeaderboard,
  fetchExamAnalytics,
  fetchExamLeaderboard,
  fetchQbAnalytics,
} from '../../services/memorizerService';
import type {
  BookAnalyticsResult,
  ContentCatalogItem,
  CourseAnalyticsResult,
  CourseLeaderboardEntry,
  ExamAnalyticsResult,
  ExamControlItem,
  ExamCourseCatalogItem,
  ExamLeaderboardEntry,
  QbAnalyticsResult,
  UserProfile,
} from '../../types/memorizer';
import { formatDateTime, formatDuration } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { StatusBadge } from '../StatusBadge';

/* ============================================================
 * Catalog Item Analytics Drawer (Course / E-Book / Q.Bank)
 * ============================================================ */
interface CatalogItemAnalyticsDrawerProps {
  item: ContentCatalogItem | null;
  users: UserProfile[];
  onClose: () => void;
}

export function CatalogItemAnalyticsDrawer({
  item,
  users,
  onClose,
}: CatalogItemAnalyticsDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [courseStats, setCourseStats] = useState<CourseAnalyticsResult | null>(null);
  const [bookStats, setBookStats] = useState<BookAnalyticsResult | null>(null);
  const [qbStats, setQbStats] = useState<QbAnalyticsResult | null>(null);

  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCourseStats(null);
    setBookStats(null);
    setQbStats(null);

    const run = async () => {
      try {
        if (item.type === 'course') {
          const res = await fetchCourseAnalytics(item, users);
          if (!cancelled) setCourseStats(res);
        } else if (item.type === 'book') {
          const res = await fetchBookAnalytics(item, users);
          if (!cancelled) setBookStats(res);
        } else if (item.type === 'qb') {
          const res = await fetchQbAnalytics(item, users);
          if (!cancelled) setQbStats(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load cross-user analytics. Ensure updated firestore.rules are deployed.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [item, users]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalog-analytics-title"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>
                {item.type === 'course'
                  ? 'Course Learning Analytics'
                  : item.type === 'book'
                    ? 'E-Book Reading Analytics'
                    : item.type === 'qb'
                      ? 'Question Bank Practice Analytics'
                      : 'Article Details'}
              </span>
            </div>
            <h3
              id="catalog-analytics-title"
              className="mt-1 truncate font-display text-base font-semibold text-slate-900"
            >
              {item.title}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
              {item.id}
              {item.sheetName ? ` · Sheet: ${item.sheetName}` : ''}
              {item.courseKey ? ` · Key: ${item.courseKey}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close analytics drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="text-xs text-amber-900">
                  <p className="font-semibold">Analytics Query Error</p>
                  <p className="mt-1">{error}</p>
                  <p className="mt-1.5 text-amber-800">
                    Make sure the updated <span className="font-mono">firestore.rules</span> with
                    admin <span className="font-mono">collectionGroup</span> read rules is
                    deployed to Firebase.
                  </p>
                </div>
              </div>
            </div>
          )}

          {loading && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            </div>
          )}

          {/* Course Analytics */}
          {!loading && item.type === 'course' && courseStats && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Enrolled Users</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                    {courseStats.totalEnrolled}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Avg Learning %</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-indigo-700 tabular-nums">
                    {courseStats.avgLearningPercent}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Known / Total Words</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                    {courseStats.totalWordsKnown}{' '}
                    <span className="text-sm font-normal text-slate-500">
                      / {courseStats.totalWordsTracked}
                    </span>
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Enrolled Learners ({courseStats.users.length})
                </h4>
                {courseStats.users.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No learners have enrolled in or synced words for this course yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-2.5 font-medium">Learner</th>
                          <th className="px-4 py-2.5 font-medium">Enrolled</th>
                          <th className="px-4 py-2.5 text-right font-medium">Known</th>
                          <th className="px-4 py-2.5 text-right font-medium">Learning %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {courseStats.users.map((u) => (
                          <tr key={u.uid} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{u.displayName}</p>
                              <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatDateTime(u.enrolledAt)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {u.knowCount}/{u.totalWords}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-indigo-700 tabular-nums">
                              {u.learningPercent}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* E-Book Analytics */}
          {!loading && item.type === 'book' && bookStats && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Users Who Opened Book</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                    {bookStats.totalReaders}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Avg Reading Progress</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-indigo-700 tabular-nums">
                    {bookStats.avgProgressPercent}%
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Readers ({bookStats.users.length})
                </h4>
                {bookStats.users.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No users have synced reading progress for this e-book yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-2.5 font-medium">Reader</th>
                          <th className="px-4 py-2.5 text-right font-medium">Pages</th>
                          <th className="px-4 py-2.5 text-right font-medium">Progress</th>
                          <th className="px-4 py-2.5 text-right font-medium">Last Read</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookStats.users.map((r) => (
                          <tr key={r.uid} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{r.displayName}</p>
                              <p className="truncate text-[11px] text-slate-500">{r.email}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {r.lastReadPage}/{r.totalPages || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-indigo-700 tabular-nums">
                              {r.progressPercent}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatDateTime(r.updatedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Question Bank Analytics */}
          {!loading && item.type === 'qb' && qbStats && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Practiced Users</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                    {qbStats.totalPracticedUsers}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Questions Answered</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
                    {qbStats.totalQuestionsAnswered}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Avg Accuracy %</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-emerald-700 tabular-nums">
                    {qbStats.avgAccuracyPercent}%
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Learner Practice Breakdown ({qbStats.users.length})
                </h4>
                {qbStats.users.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No question bank practice records match this bank yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-2.5 font-medium">Learner</th>
                          <th className="px-4 py-2.5 text-right font-medium">Answered</th>
                          <th className="px-4 py-2.5 text-right font-medium">Correct</th>
                          <th className="px-4 py-2.5 text-right font-medium">Accuracy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {qbStats.users.map((p) => (
                          <tr key={p.uid} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{p.displayName}</p>
                              <p className="truncate text-[11px] text-slate-500">{p.email}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {p.answeredCount}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {p.correctCount}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                              {p.accuracyPercent}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {!loading && item.type === 'article' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600">
              <p className="font-medium text-slate-900">Article Catalog Entry</p>
              <p className="mt-1">Category: {item.category || 'General'}</p>
              <p className="mt-1 break-all font-mono">{item.sourceUrl || 'No URL'}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================
 * Exam Course / Exam Analytics & Leaderboard Drawer
 * ============================================================ */
interface ExamAnalyticsDrawerProps {
  target:
    | { kind: 'course'; course: ExamCourseCatalogItem }
    | { kind: 'exam'; exam: ExamControlItem }
    | null;
  users: UserProfile[];
  onClose: () => void;
}

export function ExamAnalyticsDrawer({ target, users, onClose }: ExamAnalyticsDrawerProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'participants' | 'enrolled' | 'leaderboard'>('participants');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<ExamAnalyticsResult | null>(null);
  const [examLeaderboard, setExamLeaderboard] = useState<ExamLeaderboardEntry[]>([]);
  const [courseLeaderboard, setCourseLeaderboard] = useState<CourseLeaderboardEntry[]>([]);
  const [removingEntryUid, setRemovingEntryUid] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<{
    userId: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAnalytics(null);
    setExamLeaderboard([]);
    setCourseLeaderboard([]);

    const run = async () => {
      try {
        const [stats, lb] = await Promise.all([
          fetchExamAnalytics({
            course: target.kind === 'course' ? target.course : undefined,
            exam: target.kind === 'exam' ? target.exam : undefined,
            users,
          }),
          target.kind === 'exam'
            ? fetchExamLeaderboard(target.exam.examId)
            : fetchCourseLeaderboard(target.course.courseId),
        ]);

        if (cancelled) return;
        setAnalytics(stats);
        if (target.kind === 'exam') {
          setExamLeaderboard(lb as ExamLeaderboardEntry[]);
        } else {
          setCourseLeaderboard(lb as CourseLeaderboardEntry[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load exam analytics.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [target, users]);

  if (!target) return null;

  const title = target.kind === 'course' ? target.course.title : target.exam.title;
  const subId = target.kind === 'course' ? target.course.courseId : target.exam.examId;

  const handleConfirmRemoveLeaderboardEntry = async () => {
    if (!confirmRemoveUid) return;
    setRemovingEntryUid(confirmRemoveUid.userId);
    try {
      if (target.kind === 'exam') {
        await deleteExamLeaderboardEntry(target.exam.examId, confirmRemoveUid.userId);
        setExamLeaderboard((prev) => prev.filter((e) => e.userId !== confirmRemoveUid.userId));
      } else {
        await deleteCourseLeaderboardEntry(target.course.courseId, confirmRemoveUid.userId);
        setCourseLeaderboard((prev) => prev.filter((e) => e.userId !== confirmRemoveUid.userId));
      }
      showToast('Leaderboard entry removed', 'success', confirmRemoveUid.name);
      setConfirmRemoveUid(null);
    } catch (err) {
      showToast('Remove failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setRemovingEntryUid(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-analytics-title"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600">
              <Trophy className="h-3.5 w-3.5" />
              <span>
                {target.kind === 'course' ? 'Exam Course Group Analytics' : 'Exam Analytics & Ranks'}
              </span>
            </div>
            <h3
              id="exam-analytics-title"
              className="mt-1 truncate font-display text-base font-semibold text-slate-900"
            >
              {title}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">{subId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close exam analytics drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
              <div className="h-48 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : analytics && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Enrolled</p>
                  <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
                    {analytics.enrolledCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Participated</p>
                  <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
                    {analytics.participatedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Avg Marks</p>
                  <p className="mt-1 font-display text-xl font-semibold text-indigo-700 tabular-nums">
                    {analytics.avgScorePercent}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Pass Rate</p>
                  <p className="mt-1 font-display text-xl font-semibold text-emerald-700 tabular-nums">
                    {analytics.passRatePercent}%
                  </p>
                </div>
              </div>

              {/* Segmented Tabs */}
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setTab('participants')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === 'participants'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Participated ({analytics.participants.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('enrolled')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === 'enrolled'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Enrolled ({analytics.enrolledUsers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('leaderboard')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === 'leaderboard'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Trophy className="h-3.5 w-3.5" />
                  Leaderboard (
                  {target.kind === 'exam' ? examLeaderboard.length : courseLeaderboard.length})
                </button>
              </div>

              {tab === 'participants' && (
                analytics.participants.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No exam attempts recorded yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-2.5 font-medium">Participant</th>
                          <th className="px-4 py-2.5 text-right font-medium">Marks</th>
                          <th className="px-4 py-2.5 font-medium">Result</th>
                          <th className="px-4 py-2.5 text-right font-medium">Attempted</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.participants.map((p, idx) => (
                          <tr key={`${p.uid}-${idx}`} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{p.displayName}</p>
                              <p className="truncate text-[11px] text-slate-500">
                                {p.email} · {p.examTitle}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-800 tabular-nums">
                              {p.obtainedMarks}/{p.totalMarks} ({p.scorePercent}%)
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                tone={p.passed ? 'passed' : 'failed'}
                                label={p.passed ? 'Passed' : 'Failed'}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatDateTime(p.attemptedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {tab === 'enrolled' && (
                analytics.enrolledUsers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No users enrolled in this exam course yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-2.5 font-medium">Learner</th>
                          <th className="px-4 py-2.5 text-right font-medium">Enrolled Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.enrolledUsers.map((u) => (
                          <tr key={u.uid} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{u.displayName}</p>
                              <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatDateTime(u.enrolledAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {tab === 'leaderboard' && (
                target.kind === 'exam' ? (
                  examLeaderboard.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                      No leaderboard entries for this exam yet.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                            <th className="px-3 py-2.5 font-medium">#</th>
                            <th className="px-3 py-2.5 font-medium">Participant</th>
                            <th className="px-3 py-2.5 text-right font-medium">Marks</th>
                            <th className="px-3 py-2.5 text-right font-medium">Time</th>
                            <th className="px-3 py-2.5 text-right font-medium">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {examLeaderboard.map((entry, idx) => (
                            <tr key={entry.userId} className="hover:bg-slate-50/60">
                              <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2.5">
                                <p className="font-medium text-slate-900">{entry.participantName}</p>
                                <p className="font-mono text-[11px] text-slate-400">{entry.userId}</p>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                                {entry.obtainedMarks}/{entry.totalMarks}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono text-slate-500 tabular-nums">
                                {formatDuration(entry.durationSecondsUsed)}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmRemoveUid({
                                      userId: entry.userId,
                                      name: entry.participantName,
                                    })
                                  }
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  title="Remove invalid leaderboard entry"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : courseLeaderboard.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    No course leaderboard entries yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-3 py-2.5 font-medium">#</th>
                          <th className="px-3 py-2.5 font-medium">Participant</th>
                          <th className="px-3 py-2.5 text-right font-medium">Total Marks</th>
                          <th className="px-3 py-2.5 text-right font-medium">Accuracy</th>
                          <th className="px-3 py-2.5 text-right font-medium">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {courseLeaderboard.map((entry, idx) => (
                          <tr key={entry.userId} className="hover:bg-slate-50/60">
                            <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-slate-900">{entry.participantName}</p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {entry.examsParticipated} exam(s)
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {entry.totalObtainedMarks}/{entry.totalPossibleMarks}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                              {entry.avgAccuracyPercent.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmRemoveUid({
                                    userId: entry.userId,
                                    name: entry.participantName,
                                  })
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                                title="Remove invalid leaderboard entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRemoveUid)}
        title="Remove leaderboard entry?"
        description={`Remove "${confirmRemoveUid?.name}" from this live leaderboard?`}
        confirmLabel="Remove Entry"
        loading={Boolean(removingEntryUid)}
        onConfirm={handleConfirmRemoveLeaderboardEntry}
        onCancel={() => setConfirmRemoveUid(null)}
      />
    </div>
  );
}
