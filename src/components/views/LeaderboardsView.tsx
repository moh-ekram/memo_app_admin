import { useEffect, useState } from 'react';
import { Search, Trash2, Trophy } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteCourseLeaderboardEntry,
  deleteExamLeaderboardEntry,
  fetchCourseLeaderboard,
  fetchExamLeaderboard,
} from '../../services/memorizerService';
import type {
  CourseLeaderboardEntry,
  ExamControlItem,
  ExamCourseCatalogItem,
  ExamLeaderboardEntry,
} from '../../types/memorizer';
import { formatDateTime, formatDuration, sanitizeDocId } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { StatusBadge } from '../StatusBadge';

type LeaderboardMode = 'exam' | 'course';

interface LeaderboardsViewProps {
  initialExamId?: string | null;
  courses: ExamCourseCatalogItem[];
  examControls: ExamControlItem[];
}

export function LeaderboardsView({
  initialExamId,
  courses,
  examControls,
}: LeaderboardsViewProps) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<LeaderboardMode>('exam');

  const [selectedId, setSelectedId] = useState<string>(initialExamId || '');
  const [manualId, setManualId] = useState<string>(initialExamId || '');
  const [loadingEntries, setLoadingEntries] = useState(false);

  const [examEntries, setExamEntries] = useState<ExamLeaderboardEntry[]>([]);
  const [courseEntries, setCourseEntries] = useState<CourseLeaderboardEntry[]>([]);

  const [deletingTarget, setDeletingTarget] = useState<{
    userId: string;
    participantName: string;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    if (initialExamId) {
      setMode('exam');
      setSelectedId(initialExamId);
      setManualId(initialExamId);
    }
  }, [initialExamId]);

  useEffect(() => {
    if (mode === 'exam' && !selectedId && examControls.length > 0) {
      setSelectedId(examControls[0].examId);
      setManualId(examControls[0].examId);
    } else if (mode === 'course' && !selectedId && courses.length > 0) {
      setSelectedId(courses[0].courseId);
      setManualId(courses[0].courseId);
    }
  }, [mode, selectedId, examControls, courses]);

  const loadLeaderboard = async (targetRawId: string, currentMode: LeaderboardMode) => {
    const docId = sanitizeDocId(targetRawId);
    if (!docId) {
      setExamEntries([]);
      setCourseEntries([]);
      return;
    }
    setLoadingEntries(true);
    try {
      if (currentMode === 'exam') {
        const rows = await fetchExamLeaderboard(docId);
        setExamEntries(rows);
      } else {
        const rows = await fetchCourseLeaderboard(docId);
        setCourseEntries(rows);
      }
    } catch (err) {
      showToast(
        'Failed to load leaderboard',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoadingEntries(false);
    }
  };

  useEffect(() => {
    if (selectedId) {
      loadLeaderboard(selectedId, mode);
    }
  }, [selectedId, mode]);

  const handleModeSwitch = (nextMode: LeaderboardMode) => {
    setMode(nextMode);
    const defaultId =
      nextMode === 'exam' ? examControls[0]?.examId || '' : courses[0]?.courseId || '';
    setSelectedId(defaultId);
    setManualId(defaultId);
    setExamEntries([]);
    setCourseEntries([]);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const docId = sanitizeDocId(manualId);
    if (!docId) return;
    setSelectedId(docId);
    loadLeaderboard(docId, mode);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingTarget || !selectedId) return;
    setDeletingBusy(true);
    try {
      if (mode === 'exam') {
        await deleteExamLeaderboardEntry(selectedId, deletingTarget.userId);
        setExamEntries((prev) => prev.filter((e) => e.userId !== deletingTarget.userId));
      } else {
        await deleteCourseLeaderboardEntry(selectedId, deletingTarget.userId);
        setCourseEntries((prev) => prev.filter((e) => e.userId !== deletingTarget.userId));
      }
      showToast(
        'Leaderboard entry removed',
        'success',
        deletingTarget.participantName || deletingTarget.userId
      );
      setDeletingTarget(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setDeletingBusy(false);
    }
  };

  const activeDocId = sanitizeDocId(selectedId);

  return (
    <div className="space-y-5">
      {/* Mode & ID Selection Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleModeSwitch('exam')}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'exam'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Per-Exam Leaderboard
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('course')}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'course'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Course Leaderboard
            </button>
          </div>

          {activeDocId && (
            <p className="font-mono text-xs text-slate-500">
              {mode === 'exam'
                ? `examLeaderboards/${activeDocId}/entries`
                : `examCourseLeaderboards/${activeDocId}/entries`}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              {mode === 'exam' ? 'Browse Exam Controls' : 'Browse Exam Courses'}
            </label>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setManualId(e.target.value);
              }}
              className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <option value="">
                {mode === 'exam' ? 'Select an exam...' : 'Select a course...'}
              </option>
              {mode === 'exam'
                ? examControls.map((ex) => (
                    <option key={ex.examId} value={ex.examId}>
                      #{ex.serialNumber} {ex.title} ({ex.examId})
                    </option>
                  ))
                : courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title} ({c.courseId})
                    </option>
                  ))}
            </select>
          </div>

          <form onSubmit={handleManualSubmit}>
            <label className="block text-xs font-medium text-slate-600">
              Or Enter Raw / Sanitized {mode === 'exam' ? 'Exam ID' : 'Course ID'}
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                placeholder={
                  mode === 'exam' ? 'e.g. bcs47/exam-01' : 'e.g. bcs_47_preliminary'
                }
                className="min-h-[40px] flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <Search className="h-3.5 w-3.5" />
                Load
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Rankings Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {!activeDocId ? (
          <div className="p-12 text-center">
            <Trophy className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Select or enter a {mode === 'exam' ? 'Exam ID' : 'Course ID'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              View participant rankings sorted by marks descending and duration ascending.
            </p>
          </div>
        ) : loadingEntries ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : mode === 'exam' ? (
          examEntries.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No entries found in <span className="font-mono">{activeDocId}</span>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Participant</th>
                    <th className="px-4 py-3 text-right">Marks</th>
                    <th className="px-4 py-3 text-right">C / W / S</th>
                    <th className="px-4 py-3 text-right">Duration</th>
                    <th className="px-4 py-3">Result</th>
                    <th className="px-4 py-3 text-right">Attempted</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examEntries.map((entry, idx) => (
                    <tr key={entry.userId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{entry.participantName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{entry.userId}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {entry.obtainedMarks} / {entry.totalMarks}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {entry.correctCount} / {entry.wrongCount} / {entry.skippedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatDuration(entry.durationSecondsUsed)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={entry.passed ? 'passed' : 'failed'}
                          label={entry.passed ? 'Passed' : 'Failed'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {formatDateTime(entry.attemptedAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDeletingTarget({
                              userId: entry.userId,
                              participantName: entry.participantName,
                            })
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Delete entry"
                          aria-label={`Delete entry for ${entry.participantName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : courseEntries.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No entries found in <span className="font-mono">{activeDocId}</span>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Participant</th>
                  <th className="px-4 py-3 text-right">Total Marks</th>
                  <th className="px-4 py-3 text-right">Exams</th>
                  <th className="px-4 py-3 text-right">Avg Accuracy</th>
                  <th className="px-4 py-3 text-right">Total Duration</th>
                  <th className="px-4 py-3 text-right">Updated</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courseEntries.map((entry, idx) => (
                  <tr key={entry.userId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{entry.participantName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{entry.userId}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {entry.totalObtainedMarks} / {entry.totalPossibleMarks}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {entry.examsParticipated}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {entry.avgAccuracyPercent.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {formatDuration(entry.totalDurationSeconds)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {formatDateTime(entry.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDeletingTarget({
                            userId: entry.userId,
                            participantName: entry.participantName,
                          })
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete entry"
                        aria-label={`Delete entry for ${entry.participantName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deletingTarget)}
        title="Delete leaderboard entry?"
        description={`Remove ${deletingTarget?.participantName} (${deletingTarget?.userId}) from this leaderboard? This cannot be undone.`}
        confirmLabel="Remove Entry"
        loading={deletingBusy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeletingTarget(null)}
      />
    </div>
  );
}
