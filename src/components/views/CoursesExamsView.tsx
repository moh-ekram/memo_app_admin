import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteExamControl,
  deleteExamCourse,
  saveExamControl,
  saveExamCourse,
  toggleCourseDefaultEnrolled,
  toggleCoursePublished,
  updateExamStatus,
} from '../../services/memorizerService';
import type {
  ExamControlItem,
  ExamCourseCatalogItem,
  ExamStatus,
} from '../../types/memorizer';
import { isSafeHttpUrl, sanitizeDocId } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { StatusBadge, examStatusToTone } from '../StatusBadge';

type SubTab = 'catalog' | 'controls';

interface CoursesExamsViewProps {
  loading: boolean;
  courses: ExamCourseCatalogItem[];
  examControls: ExamControlItem[];
  onCoursesChange: (next: ExamCourseCatalogItem[]) => void;
  onExamControlsChange: (next: ExamControlItem[]) => void;
  onCatalogVersionBumped: (nextVersion: number | null) => void;
}

const EMPTY_COURSE_FORM: Omit<ExamCourseCatalogItem, 'updatedAt' | 'updatedBy'> = {
  courseId: '',
  title: '',
  subtitle: '',
  description: '',
  sourceUrl: '',
  isPublished: true,
  defaultEnrolled: false,
  sortOrder: 1,
};

const EMPTY_CONTROL_FORM: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'> = {
  examId: '',
  courseId: '',
  title: '',
  serialNumber: 1,
  status: 'Upcoming',
  examDate: '',
  startTime: '10:00',
  endTime: '11:00',
  syllabus: '',
};

export function CoursesExamsView({
  loading,
  courses,
  examControls,
  onCoursesChange,
  onExamControlsChange,
  onCatalogVersionBumped,
}: CoursesExamsViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<SubTab>('controls');

  // Course Catalog state
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseForm, setCourseForm] = useState(EMPTY_COURSE_FORM);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [savingCourse, setSavingCourse] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState<ExamCourseCatalogItem | null>(null);

  // Exam Controls state
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ExamStatus | 'all'>('all');
  const [controlModalOpen, setControlModalOpen] = useState(false);
  const [controlForm, setControlForm] = useState(EMPTY_CONTROL_FORM);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [savingControl, setSavingControl] = useState(false);
  const [deletingControl, setDeletingControl] = useState<ExamControlItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline routine editor state
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<{
    serialNumber: number;
    examDate: string;
    startTime: string;
    endTime: string;
    syllabus: string;
  }>({
    serialNumber: 1,
    examDate: '',
    startTime: '',
    endTime: '',
    syllabus: '',
  });

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    courses.forEach((c) => map.set(c.courseId, c.title || c.courseId));
    examControls.forEach((e) => {
      if (e.courseId && !map.has(e.courseId)) {
        map.set(e.courseId, e.courseId);
      }
    });
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [courses, examControls]);

  const filteredControls = useMemo(() => {
    return examControls.filter((item) => {
      if (courseFilter !== 'all' && item.courseId !== courseFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [examControls, courseFilter, statusFilter]);

  const openAddCourse = () => {
    setEditingCourseId(null);
    setCourseForm({ ...EMPTY_COURSE_FORM, sortOrder: courses.length + 1 });
    setCourseModalOpen(true);
  };

  const openEditCourse = (c: ExamCourseCatalogItem) => {
    setEditingCourseId(c.courseId);
    setCourseForm({
      courseId: c.courseId,
      title: c.title,
      subtitle: c.subtitle,
      description: c.description,
      sourceUrl: c.sourceUrl,
      isPublished: c.isPublished,
      defaultEnrolled: c.defaultEnrolled,
      sortOrder: c.sortOrder,
    });
    setCourseModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !user?.uid) return;
    const sanitized = sanitizeDocId(courseForm.courseId);
    if (!sanitized) {
      showToast('Course ID is required', 'error');
      return;
    }
    if (!courseForm.title.trim()) {
      showToast('Course title is required', 'error');
      return;
    }
    if (courseForm.sourceUrl.trim() && !isSafeHttpUrl(courseForm.sourceUrl)) {
      showToast('Invalid Source URL', 'error', 'Only http:// and https:// URLs are allowed.');
      return;
    }

    setSavingCourse(true);
    try {
      const { courseId: savedId, nextVersion } = await saveExamCourse(
        courseForm,
        user.email,
        user.uid
      );
      const nextItem: ExamCourseCatalogItem = {
        ...courseForm,
        courseId: savedId,
        title: courseForm.title.trim(),
        subtitle: courseForm.subtitle.trim(),
        description: courseForm.description.trim(),
        sourceUrl: courseForm.sourceUrl.trim(),
        updatedBy: user.email,
      };
      const exists = courses.some((c) => c.courseId === savedId);
      const updatedList = exists
        ? courses.map((c) => (c.courseId === savedId ? nextItem : c))
        : [...courses, nextItem];
      onCoursesChange(
        updatedList.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
      );
      onCatalogVersionBumped(nextVersion);
      showToast(exists ? 'Exam course updated' : 'Exam course created', 'success');
      setCourseModalOpen(false);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingCourse(false);
    }
  };

  const handleTogglePublished = async (course: ExamCourseCatalogItem) => {
    if (!user?.email || !user?.uid) return;
    const nextPublished = !course.isPublished;
    setBusyId(course.courseId);
    try {
      const nextVersion = await toggleCoursePublished(
        course.courseId,
        nextPublished,
        user.email,
        user.uid
      );
      onCoursesChange(
        courses.map((c) =>
          c.courseId === course.courseId ? { ...c, isPublished: nextPublished } : c
        )
      );
      onCatalogVersionBumped(nextVersion);
      showToast(
        nextPublished ? 'Course published' : 'Course unpublished',
        'success',
        course.title
      );
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDefaultEnrolled = async (course: ExamCourseCatalogItem) => {
    if (!user?.email || !user?.uid) return;
    const nextEnrolled = !course.defaultEnrolled;
    setBusyId(course.courseId);
    try {
      const nextVersion = await toggleCourseDefaultEnrolled(
        course.courseId,
        nextEnrolled,
        user.email,
        user.uid
      );
      onCoursesChange(
        courses.map((c) =>
          c.courseId === course.courseId ? { ...c, defaultEnrolled: nextEnrolled } : c
        )
      );
      onCatalogVersionBumped(nextVersion);
      showToast(
        nextEnrolled ? 'Auto-enroll enabled' : 'Auto-enroll disabled',
        'success',
        course.title
      );
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteCourse = async () => {
    if (!deletingCourse || !user?.uid) return;
    setBusyId(deletingCourse.courseId);
    try {
      const nextVersion = await deleteExamCourse(deletingCourse.courseId, user.uid);
      onCoursesChange(courses.filter((c) => c.courseId !== deletingCourse.courseId));
      onCatalogVersionBumped(nextVersion);
      showToast('Exam course deleted', 'success', deletingCourse.title);
      setDeletingCourse(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const openAddControl = () => {
    setEditingExamId(null);
    setControlForm({
      ...EMPTY_CONTROL_FORM,
      courseId: courseFilter !== 'all' ? courseFilter : courses[0]?.courseId || '',
      serialNumber: examControls.length + 1,
    });
    setControlModalOpen(true);
  };

  const openEditControl = (item: ExamControlItem) => {
    setEditingExamId(item.examId);
    setControlForm({
      examId: item.examId,
      courseId: item.courseId,
      title: item.title,
      serialNumber: item.serialNumber,
      status: item.status,
      examDate: item.examDate,
      startTime: item.startTime,
      endTime: item.endTime,
      syllabus: item.syllabus,
    });
    setControlModalOpen(true);
  };

  const openInlineRoutine = (item: ExamControlItem) => {
    setInlineEditId(item.examId);
    setInlineDraft({
      serialNumber: item.serialNumber,
      examDate: item.examDate,
      startTime: item.startTime,
      endTime: item.endTime,
      syllabus: item.syllabus,
    });
  };

  const handleSaveInlineRoutine = async (item: ExamControlItem) => {
    if (!user?.email || !user?.uid) return;
    setBusyId(item.examId);
    try {
      const updatedInput: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'> = {
        examId: item.examId,
        courseId: item.courseId,
        title: item.title,
        status: item.status,
        serialNumber: inlineDraft.serialNumber,
        examDate: inlineDraft.examDate,
        startTime: inlineDraft.startTime,
        endTime: inlineDraft.endTime,
        syllabus: inlineDraft.syllabus,
      };
      const { nextVersion } = await saveExamControl(updatedInput, user.email, user.uid);
      onExamControlsChange(
        examControls
          .map((c) => (c.examId === item.examId ? { ...c, ...updatedInput } : c))
          .sort((a, b) => a.courseId.localeCompare(b.courseId) || a.serialNumber - b.serialNumber)
      );
      onCatalogVersionBumped(nextVersion);
      setInlineEditId(null);
      showToast('Routine schedule updated', 'success', item.title);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveControl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !user?.uid) return;
    const sanitizedExam = sanitizeDocId(controlForm.examId);
    const sanitizedCourse = sanitizeDocId(controlForm.courseId);
    if (!sanitizedExam || !controlForm.title.trim()) {
      showToast('Exam ID and title are required', 'error');
      return;
    }

    setSavingControl(true);
    try {
      const { examId: savedId, nextVersion } = await saveExamControl(
        controlForm,
        user.email,
        user.uid
      );
      const nextItem: ExamControlItem = {
        ...controlForm,
        examId: savedId,
        courseId: sanitizedCourse,
        title: controlForm.title.trim(),
        syllabus: controlForm.syllabus.trim(),
        updatedBy: user.email,
      };
      const exists = examControls.some((c) => c.examId === savedId);
      const updated = exists
        ? examControls.map((c) => (c.examId === savedId ? nextItem : c))
        : [...examControls, nextItem];
      onExamControlsChange(
        updated.sort(
          (a, b) => a.courseId.localeCompare(b.courseId) || a.serialNumber - b.serialNumber
        )
      );
      onCatalogVersionBumped(nextVersion);
      showToast(exists ? 'Exam control updated' : 'Exam control created', 'success');
      setControlModalOpen(false);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingControl(false);
    }
  };

  const handleQuickStatus = async (item: ExamControlItem, nextStatus: ExamStatus) => {
    if (!user?.email || !user?.uid || item.status === nextStatus) return;
    setBusyId(item.examId);
    try {
      const nextVersion = await updateExamStatus(item.examId, nextStatus, user.email, user.uid);
      onExamControlsChange(
        examControls.map((c) => (c.examId === item.examId ? { ...c, status: nextStatus } : c))
      );
      onCatalogVersionBumped(nextVersion);
      showToast(`Exam marked ${nextStatus}`, 'success', item.title);
    } catch (err) {
      showToast('Status update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteControl = async () => {
    if (!deletingControl || !user?.uid) return;
    setBusyId(deletingControl.examId);
    try {
      const nextVersion = await deleteExamControl(deletingControl.examId, user.uid);
      onExamControlsChange(examControls.filter((c) => c.examId !== deletingControl.examId));
      onCatalogVersionBumped(nextVersion);
      showToast('Exam control deleted', 'success', deletingControl.title);
      setDeletingControl(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Switcher + Primary Add CTA */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('controls')}
            className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'controls'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exam Status &amp; Routine ({examControls.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exam Course Catalog ({courses.length})
          </button>
        </div>

        <button
          type="button"
          onClick={activeTab === 'catalog' ? openAddCourse : openAddControl}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          {activeTab === 'catalog' ? 'Add Exam Course' : 'Add Exam Control'}
        </button>
      </div>

      {/* TAB 1: EXAM CONTROLS & ROUTINE */}
      {activeTab === 'controls' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="course-filter" className="text-xs font-medium text-slate-500">
                Course:
              </label>
              <select
                id="course-filter"
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              >
                <option value="all">All Courses</option>
                {courseOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['all', 'Running', 'Upcoming', 'Archive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All Statuses' : st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
              ))}
            </div>
          ) : filteredControls.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No exam controls found</p>
              <p className="mt-1 text-xs text-slate-500">
                Create an exam control override to manage Running / Upcoming / Archive states and
                routine schedules.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredControls.map((item) => {
                const isBusy = busyId === item.examId;
                const isEditingInline = inlineEditId === item.examId;

                return (
                  <div
                    key={item.examId}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                            #{item.serialNumber}
                          </span>
                          <h3 className="truncate text-sm font-semibold text-slate-900">
                            {item.title}
                          </h3>
                          <StatusBadge tone={examStatusToTone(item.status)} label={item.status} />
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="font-mono text-[11px] text-slate-600">
                            ID: {item.examId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Course: {item.courseId || '—'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {item.examDate || 'No date'}{' '}
                            {item.startTime && item.endTime
                              ? `(${item.startTime}–${item.endTime})`
                              : ''}
                          </span>
                        </div>

                        {!isEditingInline && item.syllabus && (
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {item.syllabus}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:border-t-0 lg:pt-0">
                        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                          {(['Running', 'Upcoming', 'Archive'] as const).map((statusOption) => {
                            const selected = item.status === statusOption;
                            return (
                              <button
                                key={statusOption}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickStatus(item, statusOption)}
                                className={`min-h-[30px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                  selected
                                    ? 'bg-white text-slate-900 shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {statusOption}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            isEditingInline ? setInlineEditId(null) : openInlineRoutine(item)
                          }
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                            isEditingInline
                              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          {isEditingInline ? 'Close Routine' : 'Inline Routine'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditControl(item)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          title="Edit full exam control"
                          aria-label={`Edit ${item.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeletingControl(item)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Delete ${item.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Routine Editor */}
                    {isEditingInline && (
                      <div className="border-t border-slate-100 bg-slate-50/70 p-3.5 rounded-lg space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600">
                              Serial #
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={inlineDraft.serialNumber}
                              onChange={(e) =>
                                setInlineDraft((d) => ({
                                  ...d,
                                  serialNumber: Number(e.target.value),
                                }))
                              }
                              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600">
                              Exam Date
                            </label>
                            <input
                              type="date"
                              value={inlineDraft.examDate}
                              onChange={(e) =>
                                setInlineDraft((d) => ({ ...d, examDate: e.target.value }))
                              }
                              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600">
                              Start Time
                            </label>
                            <input
                              type="time"
                              value={inlineDraft.startTime}
                              onChange={(e) =>
                                setInlineDraft((d) => ({ ...d, startTime: e.target.value }))
                              }
                              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600">
                              End Time
                            </label>
                            <input
                              type="time"
                              value={inlineDraft.endTime}
                              onChange={(e) =>
                                setInlineDraft((d) => ({ ...d, endTime: e.target.value }))
                              }
                              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600">
                            Syllabus
                          </label>
                          <textarea
                            rows={2}
                            value={inlineDraft.syllabus}
                            onChange={(e) =>
                              setInlineDraft((d) => ({ ...d, syllabus: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setInlineEditId(null)}
                            className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveInlineRoutine(item)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save Routine
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EXAM COURSE CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-3">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
            ))
          ) : courses.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No exam courses in catalog</p>
              <p className="mt-1 text-xs text-slate-500">
                Add a course to publish remote Excel/Google Sheet exam workbooks to the Android
                app.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {courses.map((course) => {
                const isBusy = busyId === course.courseId;
                const safeSource = course.sourceUrl.trim() && isSafeHttpUrl(course.sourceUrl);
                return (
                  <div
                    key={course.courseId}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-semibold text-slate-900">
                            {course.title}
                          </h3>
                          {course.subtitle && (
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {course.subtitle}
                            </p>
                          )}
                        </div>
                        <StatusBadge
                          tone={course.isPublished ? 'published' : 'archive'}
                          label={course.isPublished ? 'Published' : 'Unpublished'}
                        />
                      </div>

                      {course.description && (
                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {course.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="font-mono text-[11px] text-slate-600">
                          ID: {course.courseId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Order #{course.sortOrder}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            course.defaultEnrolled
                              ? 'font-medium text-indigo-600'
                              : 'text-slate-500'
                          }
                        >
                          {course.defaultEnrolled ? 'Auto-Enrolled' : 'Manual Enroll'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                      <div className="flex items-center gap-2">
                        {safeSource ? (
                          <a
                            href={course.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                          >
                            Sheet / Drive
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">No source URL</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleDefaultEnrolled(course)}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                            course.defaultEnrolled
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                          title="Toggle automatic enrollment for Android users"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          {course.defaultEnrolled ? 'Auto-Enroll' : 'Manual'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTogglePublished(course)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          {course.isPublished ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Unpublish
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Publish
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCourse(course)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          aria-label={`Edit ${course.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeletingCourse(course)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Delete ${course.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Course Add/Edit Modal */}
      {courseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCourse}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingCourseId ? 'Edit Exam Course' : 'Add Exam Course'}
              </h3>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Course ID</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingCourseId)}
                    value={courseForm.courseId}
                    onChange={(e) => setCourseForm({ ...courseForm, courseId: e.target.value })}
                    placeholder="e.g. bcs_47_preliminary"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  {courseForm.courseId && (
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      Doc ID: {sanitizeDocId(courseForm.courseId)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Sort Order</label>
                  <input
                    type="number"
                    value={courseForm.sortOrder}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, sortOrder: Number(e.target.value) })
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Title</label>
                <input
                  type="text"
                  required
                  value={courseForm.title}
                  onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                  placeholder="47th BCS Preliminary Model Test"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Subtitle</label>
                <input
                  type="text"
                  value={courseForm.subtitle}
                  onChange={(e) => setCourseForm({ ...courseForm, subtitle: e.target.value })}
                  placeholder="200 Marks · Full Subject-Wise Series"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Google Sheet or Drive Excel Source URL
                </label>
                <input
                  type="url"
                  value={courseForm.sourceUrl}
                  onChange={(e) => setCourseForm({ ...courseForm, sourceUrl: e.target.value })}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={courseForm.description}
                  onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={courseForm.isPublished}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, isPublished: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Published in App
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={courseForm.defaultEnrolled}
                    onChange={(e) =>
                      setCourseForm({ ...courseForm, defaultEnrolled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Default Enrolled (auto-enroll users)
                </label>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCourse}
                className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingCourse ? 'Saving...' : 'Save Course'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Exam Control Add/Edit Modal */}
      {controlModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveControl}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingExamId ? 'Edit Exam Control & Routine' : 'Add Exam Control'}
              </h3>
              <button
                type="button"
                onClick={() => setControlModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Exam ID</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingExamId)}
                    value={controlForm.examId}
                    onChange={(e) => setControlForm({ ...controlForm, examId: e.target.value })}
                    placeholder="e.g. bcs47_exam_01"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  {controlForm.examId && (
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      Doc ID: {sanitizeDocId(controlForm.examId)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Serial #</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={controlForm.serialNumber}
                    onChange={(e) =>
                      setControlForm({ ...controlForm, serialNumber: Number(e.target.value) })
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Course ID</label>
                  <input
                    type="text"
                    list="catalog-course-ids"
                    value={controlForm.courseId}
                    onChange={(e) => setControlForm({ ...controlForm, courseId: e.target.value })}
                    placeholder="Select or enter courseId"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <datalist id="catalog-course-ids">
                    {courseOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Status</label>
                  <select
                    value={controlForm.status}
                    onChange={(e) =>
                      setControlForm({ ...controlForm, status: e.target.value as ExamStatus })
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="Running">Running</option>
                    <option value="Upcoming">Upcoming</option>
                    <option value="Archive">Archive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Exam Title</label>
                <input
                  type="text"
                  required
                  value={controlForm.title}
                  onChange={(e) => setControlForm({ ...controlForm, title: e.target.value })}
                  placeholder="Model Test 01: Bangla & English"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Exam Date</label>
                  <input
                    type="date"
                    value={controlForm.examDate}
                    onChange={(e) => setControlForm({ ...controlForm, examDate: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Start Time</label>
                  <input
                    type="time"
                    value={controlForm.startTime}
                    onChange={(e) => setControlForm({ ...controlForm, startTime: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">End Time</label>
                  <input
                    type="time"
                    value={controlForm.endTime}
                    onChange={(e) => setControlForm({ ...controlForm, endTime: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Syllabus</label>
                <textarea
                  rows={3}
                  value={controlForm.syllabus}
                  onChange={(e) => setControlForm({ ...controlForm, syllabus: e.target.value })}
                  placeholder="Chapters, grammar topics, and negative marking instructions..."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setControlModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingControl}
                className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingControl ? 'Saving...' : 'Save Exam Control'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Course */}
      <ConfirmDialog
        open={Boolean(deletingCourse)}
        title="Delete exam course?"
        description={`Remove "${deletingCourse?.title}" (${deletingCourse?.courseId}) from examCourseCatalog?`}
        confirmLabel="Delete Course"
        loading={Boolean(deletingCourse && busyId === deletingCourse.courseId)}
        onConfirm={handleConfirmDeleteCourse}
        onCancel={() => setDeletingCourse(null)}
      />

      {/* Confirm Delete Exam Control */}
      <ConfirmDialog
        open={Boolean(deletingControl)}
        title="Delete exam control?"
        description={`Remove "${deletingControl?.title}" (${deletingControl?.examId}) from examControls?`}
        confirmLabel="Delete Exam Control"
        loading={Boolean(deletingControl && busyId === deletingControl.examId)}
        onConfirm={handleConfirmDeleteControl}
        onCancel={() => setDeletingControl(null)}
      />
    </div>
  );
}
