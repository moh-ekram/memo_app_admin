import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../contexts/AuthContext';
import {
  downloadDriveWorkbookBuffer,
  DriveAuthError,
  parseExamQuestionsFromRows,
  parseExamWorkbookBuffer,
} from '../services/driveService';
import {
  fetchCourseLeaderboard,
  fetchExamAnalytics,
} from '../services/memorizerService';
import type {
  CourseLeaderboardEntry,
  ExamControlItem,
  ExamCourseCatalogItem,
  ExamParticipantStat,
  ParsedExamQuestion,
  UserProfile,
} from '../types/memorizer';
import { formatDuration } from '../utils/firestore';
import { StatusBadge, examStatusToTone } from './StatusBadge';

type MobileExamTab = 'Running' | 'Archive' | 'Participated' | 'Routine' | 'Leaderboard';

const TABS: MobileExamTab[] = ['Running', 'Archive', 'Participated', 'Routine', 'Leaderboard'];
const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

function resolveCorrectIndex(ansRaw: string, optionsCount: number): number {
  const clean = ansRaw.trim().toUpperCase();
  if (!clean) return -1;
  const letterIdx = OPTION_LETTERS.indexOf(clean as (typeof OPTION_LETTERS)[number]);
  if (letterIdx >= 0 && letterIdx < optionsCount) return letterIdx;
  const num = Number(clean);
  if (Number.isInteger(num) && num >= 1 && num <= optionsCount) return num - 1;
  return -1;
}

interface MobileExamViewModalProps {
  course: ExamCourseCatalogItem | null;
  exams: ExamControlItem[];
  users: UserProfile[];
  onClose: () => void;
}

export function MobileExamViewModal({
  course,
  exams,
  users,
  onClose,
}: MobileExamViewModalProps) {
  const { driveAccessToken, clearDriveToken } = useAuth();
  const [activeTab, setActiveTab] = useState<MobileExamTab>('Running');

  // Course-level Participated & Leaderboard data
  const [metaLoading, setMetaLoading] = useState(false);
  const [participants, setParticipants] = useState<ExamParticipantStat[]>([]);
  const [leaderboard, setLeaderboard] = useState<CourseLeaderboardEntry[]>([]);

  // Active exam question reader state
  const [selectedExam, setSelectedExam] = useState<ExamControlItem | null>(null);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ParsedExamQuestion[]>([]);
  const [answersByQid, setAnswersByQid] = useState<Record<string, number>>({});

  const courseExams = useMemo(() => {
    if (!course) return [];
    return exams
      .filter((e) => e.courseId === course.courseId)
      .sort((a, b) => a.serialNumber - b.serialNumber);
  }, [course, exams]);

  const runningExams = useMemo(
    () => courseExams.filter((e) => e.status === 'Running'),
    [courseExams]
  );
  const archiveExams = useMemo(
    () => courseExams.filter((e) => e.status === 'Archive'),
    [courseExams]
  );
  const routineExams = useMemo(
    () =>
      [...courseExams].sort((a, b) =>
        (a.runningDate || '9999-99-99').localeCompare(b.runningDate || '9999-99-99') ||
        a.serialNumber - b.serialNumber
      ),
    [courseExams]
  );

  useEffect(() => {
    if (!course) return;
    setActiveTab('Running');
    setSelectedExam(null);
    setQuestions([]);
    setQuestionsError(null);

    let cancelled = false;
    setMetaLoading(true);
    Promise.all([
      fetchExamAnalytics({ course, users }).catch(() => null),
      fetchCourseLeaderboard(course.courseId).catch(() => []),
    ])
      .then(([analyticsRes, lbRes]) => {
        if (cancelled) return;
        setParticipants(analyticsRes?.participants ?? []);
        setLeaderboard(lbRes ?? []);
      })
      .finally(() => {
        if (!cancelled) setMetaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [course, users]);

  const handleOpenExamQuestions = async (exam: ExamControlItem) => {
    setSelectedExam(exam);
    setQuestions([]);
    setQuestionsError(null);

    // Restore per-question Id backup progress
    try {
      const saved = window.localStorage.getItem(`memorizer_exam_progress_${exam.examId}`);
      setAnswersByQid(saved ? (JSON.parse(saved) as Record<string, number>) : {});
    } catch {
      setAnswersByQid({});
    }

    const fileRef = course?.driveFileId || course?.sourceUrl?.trim();
    if (!fileRef) {
      setQuestionsError('Course workbook URL is not configured.');
      return;
    }

    setQuestionsLoading(true);
    try {
      const buffer = await downloadDriveWorkbookBuffer(fileRef, undefined, driveAccessToken);
      const parsed = parseExamWorkbookBuffer(
        buffer,
        course?.sourceUrl || '',
        course?.driveFileId || '',
        course?.fileName || ''
      );

      let resolved = parsed.questionsByExamId[exam.examId] ?? [];

      // Fallback: match directly by exam.sheetName if ExamId differed
      if (resolved.length === 0 && exam.sheetName) {
        const wb = XLSX.read(buffer, { type: 'array' });
        const exactTab = wb.SheetNames.find(
          (n) => n.trim().toLowerCase() === exam.sheetName!.trim().toLowerCase()
        );
        if (exactTab) {
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[exactTab], {
            defval: '',
          });
          resolved = parseExamQuestionsFromRows(rows);
        }
      }

      setQuestions(resolved);
      if (resolved.length === 0) {
        setQuestionsError(
          exam.sheetName
            ? `No questions found in sheet "${exam.sheetName}".`
            : 'No question rows matched this exam.'
        );
      }
    } catch (err) {
      if (err instanceof DriveAuthError) clearDriveToken();
      setQuestionsError(err instanceof Error ? err.message : 'Unable to load exam questions.');
    } finally {
      setQuestionsLoading(false);
    }
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (!selectedExam) return;
    setAnswersByQid((prev) => {
      const next = { ...prev, [questionId]: optionIdx };
      try {
        window.localStorage.setItem(
          `memorizer_exam_progress_${selectedExam.examId}`,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  if (!course) return null;

  const renderExamCardList = (list: ExamControlItem[], emptyLabel: string) => {
    if (list.length === 0) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
          {emptyLabel}
        </div>
      );
    }
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {list.map((exam) => (
          <div
            key={exam.examId}
            className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                  #{exam.serialNumber}
                </span>
                <p className="truncate text-sm font-semibold text-slate-900">{exam.title}</p>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                <span className="font-sans font-medium text-slate-600">{exam.subject}</span>
                <span>·</span>
                <span>{exam.runningDate || exam.examDate || 'No date'}</span>
                <span>·</span>
                <span>{exam.durationMinutes ?? 30}m</span>
                <span>·</span>
                <span>
                  +{exam.marksPerQuestion ?? 1} / -{exam.negativeMark ?? 0}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleOpenExamQuestions(exam)}
              className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-600 whitespace-nowrap"
            >
              Open
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[88vh] w-full max-w-[430px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#F2F2F7] shadow-2xl">
        {/* Minimal iOS Top Navigation Bar */}
        <header className="border-b border-slate-200 bg-white/95 px-4 pt-3.5 pb-3 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            {selectedExam ? (
              <button
                type="button"
                onClick={() => setSelectedExam(null)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <span className="font-mono text-[11px] font-medium text-slate-400 tabular-nums">
                {courseExams.length} exams
              </span>
            )}

            <h3 className="min-w-0 flex-1 truncate text-center font-display text-sm font-semibold text-slate-900">
              {selectedExam ? selectedExam.title : course.title}
            </h3>

            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close mobile exam view"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 5 iOS Segmented Controls: Running | Archive | Participated | Routine | Leaderboard */}
          {!selectedExam && (
            <div className="mt-3 grid grid-cols-5 gap-0.5 rounded-lg bg-slate-200/80 p-0.5">
              {TABS.map((tab) => {
                const active = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-md py-1.5 text-[11px] font-medium transition-colors truncate px-1 ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {selectedExam ? (
            <>
              {/* Exam Meta Strip */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px] text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {selectedExam.durationMinutes ?? 30} min
                </span>
                <span>
                  +{selectedExam.marksPerQuestion ?? 1} / -{selectedExam.negativeMark ?? 0}
                </span>
                <span>
                  Answered {Object.keys(answersByQid).length}/{questions.length}
                </span>
              </div>

              {questionsLoading && (
                <div className="rounded-xl border border-slate-200 bg-white py-12 text-center">
                  <RefreshCw className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
                  <p className="mt-2 text-xs text-slate-500">Loading questions...</p>
                </div>
              )}

              {questionsError && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{questionsError}</span>
                </div>
              )}

              {!questionsLoading &&
                questions.map((q, qIdx) => {
                  const chosen = answersByQid[q.id];
                  const hasChosen = typeof chosen === 'number';
                  const correctIdx = resolveCorrectIndex(q.ans, q.options.length);

                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                        <span>Q{qIdx + 1}</span>
                        <span>ID: {q.id}</span>
                      </div>

                      {q.stem && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700">
                          {q.stem}
                        </div>
                      )}

                      <p className="text-sm font-medium leading-snug text-slate-900">
                        {q.question}
                      </p>

                      {/* Options: 4 options if Opt5 is empty, 5 options if Opt5 is populated */}
                      <div className="space-y-1.5">
                        {q.options.map((optText, optIdx) => {
                          const isSelected = chosen === optIdx;
                          const isCorrect = correctIdx === optIdx;

                          let btnClass =
                            'border-slate-200 bg-white text-slate-800 hover:bg-slate-50';
                          if (hasChosen) {
                            if (isCorrect) {
                              btnClass = 'border-emerald-300 bg-emerald-50 text-emerald-900';
                            } else if (isSelected && !isCorrect) {
                              btnClass = 'border-red-300 bg-red-50 text-red-900';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() => handleSelectOption(q.id, optIdx)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${btnClass}`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-semibold text-slate-500">
                                  {OPTION_LETTERS[optIdx]}.
                                </span>
                                <span className="break-words">{optText}</span>
                              </span>
                              {hasChosen && isCorrect && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              )}
                              {hasChosen && isSelected && !isCorrect && (
                                <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {hasChosen && q.explanation && (
                        <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-slate-700">
                          <span className="font-semibold text-indigo-800">Explanation: </span>
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
            </>
          ) : (
            <>
              {activeTab === 'Running' &&
                renderExamCardList(runningExams, 'No running exams today.')}

              {activeTab === 'Archive' &&
                renderExamCardList(archiveExams, 'No archived exams yet.')}

              {activeTab === 'Participated' && (
                metaLoading ? (
                  <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
                    Loading attempts...
                  </div>
                ) : participants.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
                    No participated attempts recorded for this course.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {participants.map((p, i) => (
                      <div key={`${p.uid}-${i}`} className="flex items-center justify-between gap-2 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {p.examTitle}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">{p.displayName}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {p.obtainedMarks}/{p.totalMarks}
                          </span>
                          <StatusBadge
                            tone={p.passed ? 'passed' : 'failed'}
                            label={p.passed ? 'Pass' : 'Fail'}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {activeTab === 'Routine' && (
                routineExams.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
                    No scheduled exams.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {routineExams.map((ex) => (
                      <div key={ex.examId} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            #{ex.serialNumber} {ex.title}
                          </p>
                          <StatusBadge tone={examStatusToTone(ex.status)} label={ex.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {ex.runningDate || 'TBD'}
                          </span>
                          <span>{ex.subject}</span>
                          <span>{ex.durationMinutes ?? 30}m</span>
                        </div>
                        {ex.syllabus && (
                          <p className="line-clamp-2 text-[11px] text-slate-600">{ex.syllabus}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}

              {activeTab === 'Leaderboard' && (
                metaLoading ? (
                  <div className="rounded-xl border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
                    Loading leaderboard...
                  </div>
                ) : leaderboard.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
                    <Trophy className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                    No course leaderboard entries yet.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {leaderboard.map((entry, idx) => (
                      <div
                        key={entry.userId}
                        className="flex items-center justify-between gap-2 px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {entry.participantName}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {entry.examsParticipated} exams · {formatDuration(entry.totalDurationSeconds)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <p className="text-xs font-semibold text-slate-900">
                            {entry.totalObtainedMarks}/{entry.totalPossibleMarks}
                          </p>
                          <p className="text-[10px] text-emerald-700">
                            {entry.avgAccuracyPercent.toFixed(1)}%
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
