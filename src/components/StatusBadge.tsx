import type { ExamStatus } from '../types/memorizer';

type BadgeTone = 'running' | 'archive' | 'upcoming' | 'suspended' | 'admin' | 'published' | 'passed' | 'failed';

const TONE_CLASSES: Record<BadgeTone, string> = {
  running: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  passed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archive: 'bg-slate-100 text-slate-700 border-slate-200',
  upcoming: 'bg-amber-50 text-amber-800 border-amber-200',
  suspended: 'bg-red-50 text-red-700 border-red-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  admin: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export function StatusBadge({
  tone,
  label,
}: {
  tone: BadgeTone;
  label: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}

export function examStatusToTone(status: ExamStatus): BadgeTone {
  switch (status) {
    case 'Running':
      return 'running';
    case 'Archive':
      return 'archive';
    case 'Upcoming':
    default:
      return 'upcoming';
  }
}
