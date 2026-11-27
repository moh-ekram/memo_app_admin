import { useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Pencil,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteUserRecord,
  fetchUserActivity,
  toggleUserAdminRole,
  toggleUserSuspension,
  updateUserGoalAndExam,
} from '../../services/memorizerService';
import type {
  ExamAttempt,
  ExamEnrollment,
  UserBookProgress,
  UserCourseProgress,
  UserProfile,
} from '../../types/memorizer';
import { formatDateTime, formatRelativeTime, isPrimaryAdminEmail } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { StatusBadge } from '../StatusBadge';

type UserFilter = 'all' | 'active' | 'admins' | 'suspended';

interface UsersViewProps {
  loading: boolean;
  users: UserProfile[];
  onUsersChange: (users: UserProfile[]) => void;
}

export function UsersView({ loading, users, onUsersChange }: UsersViewProps) {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Edit Modal State
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [goalInput, setGoalInput] = useState<number>(20);
  const [targetExamInput, setTargetExamInput] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete Confirmation State
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Activity Drawer State
  const [activityUser, setActivityUser] = useState<UserProfile | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [enrollments, setEnrollments] = useState<ExamEnrollment[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [userCourses, setUserCourses] = useState<UserCourseProgress[]>([]);
  const [userBooks, setUserBooks] = useState<UserBookProgress[]>([]);

  const counts = useMemo(
    () => ({
      all: users.length,
      active: users.filter((u) => !u.isSuspended).length,
      admins: users.filter((u) => u.isAdmin || u.role === 'admin').length,
      suspended: users.filter((u) => u.isSuspended).length,
    }),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'active' && u.isSuspended) return false;
      if (filter === 'admins' && !(u.isAdmin || u.role === 'admin')) return false;
      if (filter === 'suspended' && !u.isSuspended) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phoneNumber.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, filter]);

  const handleToggleSuspend = async (target: UserProfile) => {
    if (isPrimaryAdminEmail(target.email)) {
      showToast('Protected account', 'error', 'Primary admin cannot be suspended.');
      return;
    }
    const nextSuspended = !target.isSuspended;
    setBusyUid(target.uid);
    try {
      await toggleUserSuspension(target, nextSuspended);
      onUsersChange(
        users.map((u) => (u.uid === target.uid ? { ...u, isSuspended: nextSuspended } : u))
      );
      showToast(
        nextSuspended ? 'User suspended' : 'User activated',
        'success',
        target.displayName || target.email || target.uid
      );
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdmin = async (target: UserProfile) => {
    const currentlyAdmin = target.isAdmin || target.role === 'admin';
    if (isPrimaryAdminEmail(target.email) && currentlyAdmin) {
      showToast('Protected account', 'error', 'Primary admin cannot be demoted.');
      return;
    }
    const makeAdmin = !currentlyAdmin;
    setBusyUid(target.uid);
    try {
      await toggleUserAdminRole(target, makeAdmin);
      onUsersChange(
        users.map((u) =>
          u.uid === target.uid
            ? { ...u, isAdmin: makeAdmin, role: makeAdmin ? 'admin' : 'user' }
            : u
        )
      );
      showToast(
        makeAdmin ? 'Admin role granted' : 'Admin role removed',
        'success',
        target.displayName || target.email || target.uid
      );
    } catch (err) {
      showToast('Role update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyUid(null);
    }
  };

  const openEditModal = (target: UserProfile) => {
    setEditingUser(target);
    setGoalInput(target.dailyWordGoal || 20);
    setTargetExamInput(target.targetExam || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!Number.isFinite(goalInput) || goalInput < 5 || goalInput > 500) {
      showToast('Invalid daily word goal', 'error', 'Enter a value between 5 and 500.');
      return;
    }
    setSavingEdit(true);
    try {
      await updateUserGoalAndExam(editingUser.uid, goalInput, targetExamInput);
      onUsersChange(
        users.map((u) =>
          u.uid === editingUser.uid
            ? {
                ...u,
                dailyWordGoal: Math.round(goalInput),
                targetExam: targetExamInput.trim(),
              }
            : u
        )
      );
      showToast('Learner profile updated', 'success');
      setEditingUser(null);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    setDeletingBusy(true);
    try {
      await deleteUserRecord(deletingUser);
      onUsersChange(users.filter((u) => u.uid !== deletingUser.uid));
      showToast('User record deleted', 'success', deletingUser.email || deletingUser.uid);
      setDeletingUser(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setDeletingBusy(false);
    }
  };

  const openActivityDrawer = async (target: UserProfile) => {
    setActivityUser(target);
    setActivityLoading(true);
    setEnrollments([]);
    setAttempts([]);
    setUserCourses([]);
    setUserBooks([]);
    try {
      const result = await fetchUserActivity(target.uid);
      setEnrollments(result.enrollments);
      setAttempts(result.attempts);
      setUserCourses(result.courses);
      setUserBooks(result.books);
    } catch (err) {
      showToast(
        'Could not load user activity',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setActivityLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Users', value: counts.all },
          { label: 'Active', value: counts.active },
          { label: 'Admins', value: counts.admins },
          { label: 'Suspended', value: counts.suspended },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5"
          >
            <p className="text-xs font-medium text-slate-500">{stat.label}</p>
            <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
              {loading ? '—' : stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, or phone..."
            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'admins', label: `Admins (${counts.admins})` },
              { id: 'suspended', label: `Suspended (${counts.suspended})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Auth · Status</th>
                <th className="px-4 py-3 text-right">Goal</th>
                <th className="px-4 py-3">Target Exam</th>
                <th className="px-4 py-3 text-right">Last Active</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-3.5">
                      <div className="h-6 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                    No users match the current search or filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isPrimary = isPrimaryAdminEmail(u.email);
                  const isAdminUser = u.isAdmin || u.role === 'admin';
                  const busy = busyUid === u.uid;

                  return (
                    <tr key={u.uid} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">
                            {u.displayName || 'Unnamed User'}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {u.email || u.phoneNumber || u.uid}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs capitalize text-slate-600">{u.authMethod}</span>
                          {isAdminUser && (
                            <StatusBadge
                              tone="admin"
                              label={isPrimary ? 'Primary Admin' : 'Admin'}
                            />
                          )}
                          <StatusBadge
                            tone={u.isSuspended ? 'suspended' : 'published'}
                            label={u.isSuspended ? 'Suspended' : 'Active'}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {u.dailyWordGoal}/day
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <span className="block max-w-[160px] truncate">
                          {u.targetExam || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {formatRelativeTime(u.lastActiveAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={busy || isPrimary}
                            onClick={() => handleToggleSuspend(u)}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap ${
                              u.isSuspended
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-slate-200 bg-white text-amber-700 hover:bg-amber-50'
                            }`}
                            title={isPrimary ? 'Primary admin protected' : undefined}
                          >
                            {u.isSuspended ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Activate
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" />
                                Suspend
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busy || (isPrimary && isAdminUser)}
                            onClick={() => handleToggleAdmin(u)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap"
                            title={isPrimary ? 'Primary admin protected' : undefined}
                          >
                            {isAdminUser ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" />
                                Remove Admin
                              </>
                            ) : (
                              <>
                                <Shield className="h-3.5 w-3.5" />
                                Make Admin
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openActivityDrawer(u)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            title="View Activity"
                          >
                            <Activity className="h-3.5 w-3.5 text-indigo-600" />
                            Activity
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit goal & target exam"
                            aria-label={`Edit ${u.displayName || u.email}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={busy || isPrimary}
                            onClick={() => setDeletingUser(u)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
                            title={isPrimary ? 'Primary admin protected' : 'Delete user record'}
                            aria-label="Delete user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile & Tablet Cards */}
      <div className="grid grid-cols-1 gap-3 lg:hidden">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white p-4" />
          ))
        ) : filteredUsers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No users match the current search or filter.
          </div>
        ) : (
          filteredUsers.map((u) => {
            const isPrimary = isPrimaryAdminEmail(u.email);
            const isAdminUser = u.isAdmin || u.role === 'admin';
            const busy = busyUid === u.uid;

            return (
              <div key={u.uid} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {u.displayName || 'Unnamed User'}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {u.email || u.phoneNumber || u.uid}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAdminUser && (
                      <StatusBadge tone="admin" label={isPrimary ? 'Primary' : 'Admin'} />
                    )}
                    <StatusBadge
                      tone={u.isSuspended ? 'suspended' : 'published'}
                      label={u.isSuspended ? 'Suspended' : 'Active'}
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="capitalize">{u.authMethod}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{u.dailyWordGoal} words/day</span>
                  <span aria-hidden="true">·</span>
                  <span>{u.targetExam || 'No target exam'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatRelativeTime(u.lastActiveAt)}</span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => openActivityDrawer(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Activity className="h-3.5 w-3.5 text-indigo-600" />
                    Activity
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy || (isPrimary && isAdminUser)}
                    onClick={() => handleToggleAdmin(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    {isAdminUser ? 'Remove Admin' : 'Make Admin'}
                  </button>
                  <button
                    type="button"
                    disabled={busy || isPrimary}
                    onClick={() => handleToggleSuspend(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    {u.isSuspended ? 'Activate' : 'Suspend'}
                  </button>
                  <button
                    type="button"
                    disabled={busy || isPrimary}
                    onClick={() => setDeletingUser(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Edit Goal & Target Exam Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="edit-user-title" className="text-base font-semibold text-slate-900">
                  Edit Learner Settings
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {editingUser.displayName || editingUser.email || editingUser.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="daily-word-goal"
                  className="block text-xs font-medium text-slate-700"
                >
                  Daily Word Goal (5 – 500)
                </label>
                <input
                  id="daily-word-goal"
                  type="number"
                  min={5}
                  max={500}
                  required
                  value={goalInput}
                  onChange={(e) => setGoalInput(Number(e.target.value))}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              <div>
                <label htmlFor="target-exam" className="block text-xs font-medium text-slate-700">
                  Target Exam
                </label>
                <input
                  id="target-exam"
                  type="text"
                  maxLength={120}
                  value={targetExamInput}
                  onChange={(e) => setTargetExamInput(e.target.value)}
                  placeholder="e.g. BCS 47th, IELTS Academic"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Activity Side Drawer */}
      {activityUser && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
          <div
            className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="activity-drawer-title"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div className="min-w-0">
                <h3
                  id="activity-drawer-title"
                  className="truncate font-display text-base font-semibold text-slate-900"
                >
                  {activityUser.displayName || 'User Activity'}
                </h3>
                <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                  {activityUser.email || activityUser.phoneNumber || activityUser.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivityUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close activity drawer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {activityUser.bio && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                  <span className="font-medium text-slate-900">Bio: </span>
                  {activityUser.bio}
                </div>
              )}

              {/* Enrollments */}
              <section>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Exam Enrollments
                  </h4>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {enrollments.length}
                  </span>
                </div>
                {activityLoading ? (
                  <div className="mt-3 space-y-2">
                    <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
                  </div>
                ) : enrollments.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
                    No exam enrollments recorded.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {enrollments.map((enr) => (
                      <div
                        key={enr.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {enr.title}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {enr.id} · {formatDateTime(enr.updatedAt)}
                          </p>
                        </div>
                        <StatusBadge
                          tone={enr.isEnrolled ? 'published' : 'archive'}
                          label={enr.isEnrolled ? 'Enrolled' : 'Unenrolled'}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Enrolled Courses */}
              <section>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Enrolled Courses
                  </h4>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {userCourses.length}
                  </span>
                </div>
                {activityLoading ? (
                  <div className="mt-3 space-y-2">
                    <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                  </div>
                ) : userCourses.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                    No vocabulary courses synced.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {userCourses.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{c.title}</p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {c.id} · {formatDateTime(c.updatedAt || c.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* E-Books Progress */}
              <section>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    E-Books Opened
                  </h4>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {userBooks.length}
                  </span>
                </div>
                {activityLoading ? (
                  <div className="mt-3 space-y-2">
                    <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                  </div>
                ) : userBooks.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                    No e-book reading progress synced.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {userBooks.map((b) => {
                      const pct =
                        b.totalPages > 0
                          ? Math.min(100, Math.round((b.lastReadPage / b.totalPages) * 1000) / 10)
                          : 0;
                      return (
                        <div key={b.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{b.title}</p>
                            <p className="truncate font-mono text-[11px] text-slate-500">
                              Page {b.lastReadPage}/{b.totalPages || '—'} · {formatDateTime(b.updatedAt)}
                            </p>
                          </div>
                          <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Exam Attempts */}
              <section>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Exam Attempts
                  </h4>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {attempts.length}
                  </span>
                </div>
                {activityLoading ? (
                  <div className="mt-3 space-y-2">
                    <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
                  </div>
                ) : attempts.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
                    No exam attempts recorded.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {attempts.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {att.examTitle}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums">
                              {att.obtainedMarks}/{att.totalMarks}
                            </span>{' '}
                            · {att.isRunningAttempt ? 'Running exam' : 'Practice'} ·{' '}
                            {formatDateTime(att.attemptedAt)}
                          </p>
                        </div>
                        <StatusBadge
                          tone={att.passed ? 'passed' : 'failed'}
                          label={att.passed ? 'Passed' : 'Failed'}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingUser)}
        title="Delete user record?"
        description={`This permanently removes the Firestore profile for ${
          deletingUser?.displayName || deletingUser?.email || deletingUser?.uid
        }. Authentication credentials are not altered.`}
        confirmLabel="Delete User"
        loading={deletingBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingUser(null)}
      />
    </div>
  );
}
