import { useState } from 'react';
import {
  BookMarked,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FolderKanban,
  HelpCircle,
  Info,
  ListChecks,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  COURSE_TEMPLATE_HEADERS,
  downloadBookStarterTemplate,
  downloadCourseTemplate,
  downloadExamMultiSheetTemplate,
  downloadExamSingleSheetCsvTemplate,
  downloadQbTemplate,
  EXAM_COURSES_HEADERS,
  EXAM_CSV_HEADERS,
  EXAM_QUESTIONS_HEADERS,
  EXAM_ROUTINE_HEADERS,
  QB_TEMPLATE_HEADERS,
} from '../../services/templateGenerator';
import type { AdminSection, ContentSourcesConfig } from '../../types/memorizer';
import { isSafeHttpUrl } from '../../utils/firestore';

export type TemplateGuideTab = 'course' | 'qb' | 'exam' | 'book' | 'workflow';

interface TemplatesGuideViewProps {
  sources: ContentSourcesConfig;
  activeTab: TemplateGuideTab;
  onTabChange: (tab: TemplateGuideTab) => void;
  onNavigate: (section: AdminSection) => void;
}

interface ColumnSpecRow {
  column: string;
  required: boolean;
  rule: string;
  example: string;
}

const TABS: {
  id: TemplateGuideTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'course', label: 'Course Template', icon: BookOpen },
  { id: 'qb', label: 'Question Bank (QB)', icon: HelpCircle },
  { id: 'exam', label: 'Exam Workbook', icon: CalendarClock },
  { id: 'book', label: 'E-Book Guidelines', icon: BookMarked },
  { id: 'workflow', label: 'Drive & Workflow', icon: ListChecks },
];

const COURSE_SPECS: ColumnSpecRow[] = [
  {
    column: 'Id',
    required: true,
    rule: 'Unique ID per row inside a sheet (1, 2, 3...). Blank or duplicate Id rows are skipped automatically.',
    example: '1',
  },
  {
    column: 'place1:Label .. place6:Label',
    required: true,
    rule: 'Dynamic 1–6 flashcard columns. Only include the place# columns you use; Android renders custom labels from the header.',
    example: 'place1:Word, place2:Meaning, place3:Synonyms, place4:Example, place5:Mnemonic',
  },
  {
    column: 'group / group1:Name / group2:Name',
    required: false,
    rule: 'Optional single or multi-axis grouping. Rows with blank group automatically fall under (গ্রুপ নেই).',
    example: 'group1:Topic, group2:Level',
  },
  {
    column: 'CourseId / Status',
    required: false,
    rule: 'Optional custom Course ID override and Active/Inactive status flag.',
    example: 'Active',
  },
];

const QB_SPECS: ColumnSpecRow[] = [
  {
    column: 'Id',
    required: true,
    rule: 'Unique question ID per sheet tab. Note: each sheet tab name becomes the bankName (e.g., English, Analytical).',
    example: '1',
  },
  {
    column: 'Question (or Ques / Prompt / Question Text)',
    required: true,
    rule: 'Main question text shown to learners.',
    example: 'Choose the word most nearly opposite in meaning to "LUCID".',
  },
  {
    column: 'Opt1 .. Opt5',
    required: true,
    rule: 'Answer options (2 to 5 choices). Leave Opt5 blank for 4-option MCQs.',
    example: 'Opt1: Clear, Opt2: Obscure, Opt3: Bright, Opt4: Simple',
  },
  {
    column: 'Ans (or Answer)',
    required: true,
    rule: 'Strict parser: must be A–E (case-insensitive) OR 1–5.',
    example: 'B  (or 2)',
  },
  {
    column: 'Explanation',
    required: false,
    rule: 'Detailed solution note displayed after answering.',
    example: 'Lucid means clear; its antonym is Obscure.',
  },
  {
    column: 'Stem',
    required: false,
    rule: 'Two-pass passage/puzzle reuse: put "Passage1: <full text>" on Q1, and only "Passage1" on Q2, Q3...',
    example: 'Passage1: Urban areas... (next row: Passage1)',
  },
  {
    column: 'filter1:Label .. filter3:Label',
    required: false,
    rule: 'Optional multi-filter chips inside Question Bank (up to 3).',
    example: 'filter1:Subject, filter2:Year',
  },
  {
    column: 'Status',
    required: false,
    rule: 'Optional Active/Inactive row flag.',
    example: 'Active',
  },
];

function SpecTable({ rows }: { rows: ColumnSpecRow[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
              <th className="px-4 py-3">Column Header</th>
              <th className="w-28 px-4 py-3">Rule</th>
              <th className="px-4 py-3">Parser Behavior</th>
              <th className="px-4 py-3">Example</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.column} className="align-top hover:bg-slate-50/60">
                <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                  {row.column}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                      row.required
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {row.required ? 'Mandatory' : 'Optional'}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs leading-relaxed text-slate-700">{row.rule}</td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{row.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HeaderCopyStrip({
  label,
  headers,
  copiedKey,
  onCopy,
}: {
  label: string;
  headers: string[];
  copiedKey: string | null;
  onCopy: (key: string, headers: string[]) => void;
}) {
  const isCopied = copiedKey === label;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">{label}</span>
        <button
          type="button"
          onClick={() => onCopy(label, headers)}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 whitespace-nowrap"
        >
          {isCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied Tab-Separated
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Column Headers
            </>
          )}
        </button>
      </div>
      <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
        {headers.join('  |  ')}
      </div>
    </div>
  );
}

export function TemplatesGuideView({
  sources,
  activeTab,
  onTabChange,
  onNavigate,
}: TemplatesGuideViewProps) {
  const { showToast } = useToast();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyHeaders = async (key: string, headers: string[]) => {
    try {
      // Tab-separated pastes directly across cells in Google Sheets & Excel
      await navigator.clipboard.writeText(headers.join('\t'));
      setCopiedKey(key);
      showToast('Column headers copied', 'success', 'Paste directly into row 1 of Google Sheets or Excel.');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      showToast('Clipboard copy failed', 'error');
    }
  };

  const renderDriveBanner = (
    title: string,
    url: string,
    targetSection: AdminSection,
    sectionLabel: string
  ) => {
    const valid = Boolean(url.trim() && isSafeHttpUrl(url));
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900">{title}</p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            {url || 'Not configured yet — set URL in Drive Sources'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {valid && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
            >
              Open Drive Folder
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onNavigate(targetSection)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
          >
            Go to {sectionLabel}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Drive File Templates &amp; Parser Guide
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Download ready-to-edit .xlsx / .csv templates matching the Android Memorizer parser rules or copy row-1 headers directly into Google Sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sources')}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderKanban className="h-3.5 w-3.5" />
            Configure Drive Sources
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Course Template */}
      {activeTab === 'course' && (
        <div className="space-y-4">
          {renderDriveBanner(
            'Target Drive Folder: Courses Folder (coursesDriveUrl)',
            sources.coursesDriveUrl,
            'courses_catalog',
            'Courses'
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Download Course Starter Template
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Includes 3 realistic English + Unicode Bengali sample flashcards with dynamic <span className="font-mono">place1..place5</span> and <span className="font-mono">group1/group2</span> columns.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadCourseTemplate('xlsx')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .xlsx
              </button>
              <button
                type="button"
                onClick={() => downloadCourseTemplate('csv')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .csv
              </button>
            </div>
          </div>

          <HeaderCopyStrip
            label="Course Row-1 Headers (Paste into Google Sheets / Excel)"
            headers={COURSE_TEMPLATE_HEADERS}
            copiedKey={copiedKey}
            onCopy={handleCopyHeaders}
          />

          <SpecTable rows={COURSE_SPECS} />

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h4 className="text-xs font-semibold text-slate-900">Workbook Modes &amp; Parser Notes</h4>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600 list-disc pl-4">
              <li>
                <strong>Whole-File Mode:</strong> 1 <span className="font-mono">.xlsx</span> or{' '}
                <span className="font-mono">.csv</span> file = 1 Course in the Android app.
              </li>
              <li>
                <strong>Multi-Sheet Mode:</strong> For multi-sheet <span className="font-mono">.xlsx</span> files, click <strong>Split Sheets</strong> on any course row in the Courses menu to publish each worksheet tab as a separate course.
              </li>
              <li>
                <strong>Dynamic Card Buttons:</strong> Only include the <span className="font-mono">place#:Label</span> columns you need (1 to 6). For a simple 3-field deck, use <span className="font-mono">place1:Word</span>, <span className="font-mono">place2:Meaning</span>, <span className="font-mono">place3:Example</span>.
              </li>
              <li>
                <strong>Blank Groups:</strong> Any row with an empty <span className="font-mono">group</span> cell is placed in <span className="font-mono">(গ্রুপ নেই)</span>.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: Question Bank (QB) Template */}
      {activeTab === 'qb' && (
        <div className="space-y-4">
          {renderDriveBanner(
            'Target Drive Folder: Question Bank Folder (questionBankDriveUrl)',
            sources.questionBankDriveUrl,
            'qb_catalog',
            'Question Bank'
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Download Question Bank Starter Template
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Multi-sheet <span className="font-mono">.xlsx</span> contains <span className="font-mono">English</span> and <span className="font-mono">Analytical</span> tabs demonstrating two-pass <span className="font-mono">Stem</span> passage/puzzle linking and <span className="font-mono">filter1/filter2</span> chips.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadQbTemplate('xlsx')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download Multi-Sheet .xlsx
              </button>
              <button
                type="button"
                onClick={() => downloadQbTemplate('csv')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .csv
              </button>
            </div>
          </div>

          <HeaderCopyStrip
            label="Question Bank Row-1 Headers"
            headers={QB_TEMPLATE_HEADERS}
            copiedKey={copiedKey}
            onCopy={handleCopyHeaders}
          />

          <SpecTable rows={QB_SPECS} />

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h4 className="text-xs font-semibold text-slate-900">Two-Pass Stem Reuse &amp; Strict Answer Rule</h4>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600 list-disc pl-4">
              <li>
                <strong>Sheet Tab = bankName:</strong> Every worksheet tab in a QB workbook becomes a separate Question Bank section (e.g., <span className="font-mono">English</span>, <span className="font-mono">Analytical</span>).
              </li>
              <li>
                <strong>Two-Pass Passage Linking:</strong> Write <span className="font-mono">Passage1: Full reading text...</span> in the <span className="font-mono">Stem</span> cell of the first question, then put just <span className="font-mono">Passage1</span> in subsequent rows to attach the same passage without duplicating text.
              </li>
              <li>
                <strong>Strict Ans Column:</strong> Use only <span className="font-mono">A</span>–<span className="font-mono">E</span> (or <span className="font-mono">1</span>–<span className="font-mono">5</span>). Full option text in <span className="font-mono">Ans</span> will not match.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 3: Exam Workbook Template */}
      {activeTab === 'exam' && (
        <div className="space-y-4">
          {renderDriveBanner(
            'Target Drive Source: Exams Workbook / Folder (examsSourceUrl)',
            sources.examsSourceUrl,
            'exams',
            'Exams'
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Download Exam Workbook Templates
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Choose the full Multi-Sheet <span className="font-mono">.xlsx</span> workbook (<span className="font-mono">Courses</span> + <span className="font-mono">Routine</span> + Question sheets) or a quick single-sheet <span className="font-mono">.csv</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={downloadExamMultiSheetTemplate}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Download Multi-Sheet Exam .xlsx
              </button>
              <button
                type="button"
                onClick={downloadExamSingleSheetCsvTemplate}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download Single-Sheet .csv
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">1. Multi-Sheet .xlsx (Recommended)</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Contains <span className="font-mono">Courses</span> tab, <span className="font-mono">Exams</span>/<span className="font-mono">Routine</span> tab, and one Question tab per exam matching <span className="font-mono">SheetName</span>.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">2. 1 Sheet = 1 Exam</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                No Routine sheet needed — each worksheet tab holds questions for one exam with <span className="font-mono">Course</span>, <span className="font-mono">Serial</span>, <span className="font-mono">Subject</span>, and <span className="font-mono">Status</span> columns.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">3. Quick Single-Sheet .csv</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Single flat CSV file combining exam metadata and MCQ questions. Upload or link it directly in <strong>Exams → Import / Sync Exams</strong>.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <HeaderCopyStrip
              label="Sheet 1 — Courses Tab Headers"
              headers={EXAM_COURSES_HEADERS}
              copiedKey={copiedKey}
              onCopy={handleCopyHeaders}
            />
            <HeaderCopyStrip
              label="Sheet 2 — Exams / Routine Tab Headers"
              headers={EXAM_ROUTINE_HEADERS}
              copiedKey={copiedKey}
              onCopy={handleCopyHeaders}
            />
            <HeaderCopyStrip
              label="Sheet 3+ — Question Sheet Headers (matching SheetName)"
              headers={EXAM_QUESTIONS_HEADERS}
              copiedKey={copiedKey}
              onCopy={handleCopyHeaders}
            />
            <HeaderCopyStrip
              label="Single-Sheet CSV Combined Headers"
              headers={EXAM_CSV_HEADERS}
              copiedKey={copiedKey}
              onCopy={handleCopyHeaders}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                RunningDate (YYYY-MM-DD) &amp; Daily Auto-Status Rules
              </h4>
              <p className="mt-1 text-xs text-slate-600">
                Use <span className="font-mono font-semibold text-slate-800">RunningDate</span> (format{' '}
                <span className="font-mono">YYYY-MM-DD</span>, e.g.{' '}
                <span className="font-mono">2026-11-27</span>) in the Routine/Exams sheet (legacy{' '}
                <span className="font-mono">Date</span> and <span className="font-mono">ExamDate</span> headers are also read as fallbacks). Status is calculated automatically from today&apos;s date unless explicitly set to <span className="font-mono">Archive</span>:
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs text-slate-600">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-semibold text-emerald-700">Running (Today === RunningDate)</p>
                <p className="mt-0.5">Live exam open today for timed attempt and leaderboard ranking.</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-semibold text-indigo-700">Upcoming (Today &lt; RunningDate)</p>
                <p className="mt-0.5">Appears in routine schedule &amp; syllabus preview prior to RunningDate.</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-semibold text-slate-700">Archive (Today &gt; RunningDate or Explicit)</p>
                <p className="mt-0.5">Past date or manually archived exam; available for post-exam practice &amp; review.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: E-Book Guidelines */}
      {activeTab === 'book' && (
        <div className="space-y-4">
          {renderDriveBanner(
            'Target Drive Folder: Books Folder (booksDriveUrl)',
            sources.booksDriveUrl,
            'books_catalog',
            'Books'
          )}

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Download E-Book Starter Templates
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pre-configured UTF-8 Unicode templates with Heading 1 / Heading 2 structure for Bangla &amp; English study guides.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadBookStarterTemplate('html')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Download .html Starter
              </button>
              <button
                type="button"
                onClick={() => downloadBookStarterTemplate('md')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .md Starter
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-indigo-600" />
                <h4 className="text-xs font-semibold text-slate-900">Supported File Formats</h4>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                <li>
                  <span className="font-mono font-medium text-slate-800">.pdf</span> — Standard vector/searchable PDFs (embed Bangla Unicode fonts when exporting).
                </li>
                <li>
                  <span className="font-mono font-medium text-slate-800">.docx</span> &amp; <strong>Google Docs</strong> — Google Docs uploaded to the Books folder are auto-exported cleanly as <span className="font-mono">.docx</span>.
                </li>
                <li>
                  <span className="font-mono font-medium text-slate-800">.html</span> / <span className="font-mono font-medium text-slate-800">.txt</span> / <span className="font-mono font-medium text-slate-800">.md</span> — Fast lightweight reading notes.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <h4 className="text-xs font-semibold text-slate-900">Mandatory Encoding &amp; Naming Checklist</h4>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                <li>
                  <strong>Mandatory Unicode Bangla:</strong> Always type/save Bangla in <strong>UTF-8 Unicode</strong> (Avro, Noto Sans Bengali, SolaimanLipi). Never upload ANSI / SutonnyMJ (Bijoy) text.
                </li>
                <li>
                  <strong>Clean Filename = Book Title:</strong> Name files cleanly without random hashes, e.g. <span className="font-mono">BCS Bangla Literature Guide.pdf</span>.
                </li>
                <li>
                  <strong>Heading Hierarchy:</strong> Use <span className="font-mono">Heading 1</span> for chapters and <span className="font-mono">Heading 2</span> for sub-topics in Google Docs or Word.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Drive Sharing & Admin Workflow Checklist */}
      {activeTab === 'workflow' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="font-mono text-[11px] font-semibold text-indigo-600">STEP 01</span>
              <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                Share Google Drive Folders as Viewer
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                In Google Drive, set each content folder (Courses, Question Bank, Books, Exams) to{' '}
                <strong>Anyone with the link → Viewer</strong>. Regular Android learners do not sign into Drive; the app downloads active files using these public viewer links.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('sources')}
                className="mt-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Check Drive Sources
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="font-mono text-[11px] font-semibold text-indigo-600">STEP 02</span>
              <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                Scan &amp; Sync from Drive
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Open <strong>Courses</strong>, <strong>Books</strong>, or <strong>Question Bank</strong> and click <strong>Scan &amp; Sync from Drive</strong>. New files are added cleanly and linked by Drive File ID; soft-deleted items are never resurrected.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('courses_catalog')}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Courses
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('qb_catalog')}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Question Bank
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('books_catalog')}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Books
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="font-mono text-[11px] font-semibold text-indigo-600">STEP 03</span>
              <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                Active / Deactive &amp; Exam Status Controls
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Use <strong>Activate / Deactivate</strong> to control visibility inside the Android app, <strong>Split Sheets</strong> for multi-tab course spreadsheets, and switch exams between <strong>Upcoming</strong>, <strong>Running</strong>, and <strong>Archive</strong> in the Exams view.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="mt-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Open Exams Control
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="font-mono text-[11px] font-semibold text-indigo-600">STEP 04</span>
              <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                Automatic <span className="font-mono">catalogVersion</span> Sync
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Currently at <span className="font-mono font-semibold text-slate-900">Catalog v{sources.catalogVersion}</span>. Every publish, toggle, import, or deletion automatically increments <span className="font-mono">appConfig/sources.catalogVersion</span> so Android learners immediately pick up the new catalog.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
