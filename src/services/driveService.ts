import * as XLSX from 'xlsx';
import type {
  DriveFileItem,
  ExamControlItem,
  ExamCourseCatalogItem,
  ExamStatus,
} from '../types/memorizer';
import { normalizeIsoDate, resolveExamStatusByDate } from '../utils/examDate';
import { sanitizeDocId } from '../utils/firestore';

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export function extractDriveFolderId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractDriveFileId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  const fileMatch = trimmed.match(/\/(?:file|spreadsheets|document|presentation)\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

export async function listDriveFolderFiles(
  folderUrlOrId: string,
  accessToken: string
): Promise<DriveFileItem[]> {
  const folderId = extractDriveFolderId(folderUrlOrId);
  if (!folderId) {
    throw new Error('Could not extract a valid Google Drive folder ID from the URL.');
  }
  if (!accessToken) {
    throw new DriveAuthError(
      'Google Drive access token is missing. Click "Reconnect Google Drive" to grant read-only access.'
    );
  }

  const allFiles: DriveFileItem[] = [];
  let pageToken: string | undefined = undefined;

  do {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const fields = encodeURIComponent(
      'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,size)'
    );
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=200${pageParam}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (response.status === 401 || response.status === 403) {
      throw new DriveAuthError(
        'Google Drive authorization expired or lacks permission. Click "Reconnect Google Drive".'
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`Google Drive API error (${response.status}): ${errorText}`);
    }

    const payload = (await response.json()) as {
      files?: DriveFileItem[];
      nextPageToken?: string;
    };
    if (Array.isArray(payload.files)) {
      allFiles.push(...payload.files);
    }
    pageToken = payload.nextPageToken;
  } while (pageToken);

  return allFiles.sort((a, b) => a.name.localeCompare(b.name));
}

export async function downloadDriveWorkbookBuffer(
  fileIdOrUrl: string,
  mimeType: string | undefined,
  accessToken: string
): Promise<ArrayBuffer> {
  const fileId = extractDriveFileId(fileIdOrUrl);
  if (!fileId) {
    throw new Error('Could not extract a valid Google Drive or Google Sheet file ID.');
  }
  if (!accessToken) {
    throw new DriveAuthError(
      'Google Drive access token is missing. Click "Reconnect Google Drive" first.'
    );
  }

  const isGoogleSheet =
    mimeType === 'application/vnd.google-apps.spreadsheet' ||
    fileIdOrUrl.includes('docs.google.com/spreadsheets');

  const url = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=${encodeURIComponent(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )}`
    : `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw new DriveAuthError(
      'Google Drive authorization expired or lacks access to this file. Click "Reconnect Google Drive".'
    );
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Failed to download workbook (${response.status}): ${errText}`);
  }

  return await response.arrayBuffer();
}

export function isCourseOrQbSpreadsheet(file: DriveFileItem): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.mimeType === 'application/vnd.google-apps.spreadsheet' ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv')
  );
}

export function isBookDocument(file: DriveFileItem): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.mimeType === 'application/vnd.google-apps.document' ||
    file.mimeType === 'application/pdf' ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.html') ||
    lower.endsWith('.htm')
  );
}

export function inferCategoryFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.includes('bcs') && lower.includes('gre')) return 'BCS · Bank · GRE';
  if (lower.includes('bcs')) return 'BCS';
  if (lower.includes('gre')) return 'GRE';
  if (lower.includes('ielts')) return 'IELTS';
  if (lower.includes('toefl')) return 'TOEFL';
  if (lower.includes('iba')) return 'IBA';
  if (lower.includes('ssc')) return 'SSC';
  if (lower.includes('barron') || lower.includes('word smart')) return 'Vocabulary';
  if (/[অ-হ]/.test(filename)) return 'Bangla';
  return 'General';
}

export function stripFileExtension(filename: string): string {
  return filename.replace(/\.(xlsx|xls|csv|pdf|docx|doc|txt|html|htm)$/i, '').trim();
}

export function normalizeCourseKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\.(xlsx|xls|csv|pdf|docx|doc|txt|html|htm)$/i, '')
    .replace(/[\s/\\_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export async function getDriveWorkbookSheetNames(
  fileIdOrUrl: string,
  mimeType: string | undefined,
  accessToken: string
): Promise<string[]> {
  const buffer = await downloadDriveWorkbookBuffer(fileIdOrUrl, mimeType, accessToken);
  const workbook = XLSX.read(buffer, { type: 'array', bookSheets: true });
  return Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];
}

export interface ParsedExamWorkbookResult {
  courses: Omit<ExamCourseCatalogItem, 'updatedAt' | 'updatedBy'>[];
  exams: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'>[];
  questionCountsByExamId: Record<string, number>;
  sheetNames: string[];
}

function normalizeRowKeys(row: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  Object.entries(row).forEach(([k, v]) => {
    const cleanKey = k
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    normalized[cleanKey] = v;
  });
  return normalized;
}

function pickStr(norm: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const val = norm[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickBool(norm: Record<string, unknown>, defaultVal: boolean, ...keys: string[]): boolean {
  for (const key of keys) {
    const val = norm[key];
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'boolean') return val;
    const str = String(val).trim().toLowerCase();
    if (['true', '1', 'yes', 'active', 'published'].includes(str)) return true;
    if (['false', '0', 'no', 'inactive', 'hidden', 'draft'].includes(str)) return false;
  }
  return defaultVal;
}

function pickNum(norm: Record<string, unknown>, defaultVal: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = norm[key];
    if (val !== undefined && val !== null && val !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return defaultVal;
}

function pickRaw(norm: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const val = norm[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return '';
}

function normalizeExamStatus(raw: string): ExamStatus | undefined {
  const lower = raw.trim().toLowerCase();
  if (!lower) return undefined;
  if (lower === 'running' || lower === 'live' || lower === 'active') return 'Running';
  if (lower === 'archive' || lower === 'archived' || lower === 'past' || lower === 'completed')
    return 'Archive';
  if (lower === 'upcoming' || lower === 'scheduled' || lower === 'routine') return 'Upcoming';
  return undefined;
}

export function parseExamWorkbookBuffer(
  buffer: ArrayBuffer,
  fallbackSourceUrl = ''
): ParsedExamWorkbookResult {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames;

  const courses: Omit<ExamCourseCatalogItem, 'updatedAt' | 'updatedBy'>[] = [];
  const exams: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'>[] = [];
  const questionCountsByExamId: Record<string, number> = {};

  const findSheet = (candidates: string[]) =>
    sheetNames.find((name) =>
      candidates.some((c) => name.trim().toLowerCase().includes(c))
    );

  const coursesSheetName = findSheet(['course']);
  const examsSheetName = findSheet(['exam', 'routine', 'schedule']);
  const questionsSheetName = findSheet(['question']);

  if (coursesSheetName) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[coursesSheetName],
      { defval: '' }
    );
    rawRows.forEach((raw, idx) => {
      const n = normalizeRowKeys(raw);
      const title = pickStr(n, 'title', 'coursetitle', 'name', 'coursename');
      const rawId = pickStr(n, 'courseid', 'id', 'code') || title;
      const courseId = sanitizeDocId(rawId);
      if (!courseId && !title) return;

      courses.push({
        courseId: courseId || `course_${idx + 1}`,
        title: title || courseId,
        subtitle: pickStr(n, 'subtitle', 'tagline', 'summary'),
        description: pickStr(n, 'description', 'details', 'desc'),
        sourceUrl: pickStr(n, 'sourceurl', 'url', 'sheeturl', 'link') || fallbackSourceUrl,
        isPublished: pickBool(n, true, 'ispublished', 'published', 'active', 'isactive'),
        defaultEnrolled: pickBool(n, false, 'defaultenrolled', 'autoenroll', 'enrolled'),
        sortOrder: pickNum(n, idx + 1, 'sortorder', 'order', 'serial', 'sl'),
      });
    });
  }

  const targetExamSheet =
    examsSheetName ||
    (!coursesSheetName && !questionsSheetName ? sheetNames[0] : undefined);

  if (targetExamSheet) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[targetExamSheet],
      { defval: '' }
    );
    const seenExamIds = new Set<string>();
    rawRows.forEach((raw, idx) => {
      const n = normalizeRowKeys(raw);
      const title = pickStr(n, 'title', 'examtitle', 'name', 'examname');
      const hasQuestionCol = pickStr(n, 'question', 'ques', 'prompt', 'questiontext') !== '';
      const rawCourseId = pickStr(n, 'courseid', 'course', 'group', 'examcourseid');
      const courseId = sanitizeDocId(rawCourseId) || courses[0]?.courseId || 'general_exams';

      const explicitExamId = pickStr(n, 'examid', 'code');
      const rawExamId =
        explicitExamId ||
        (hasQuestionCol && title ? `${courseId}_${title}` : pickStr(n, 'id') || `${title}_${idx + 1}`);
      const examId = sanitizeDocId(rawExamId);
      if (!examId && !title) return;

      if (hasQuestionCol) {
        questionCountsByExamId[examId] = (questionCountsByExamId[examId] || 0) + 1;
      }
      if (seenExamIds.has(examId)) return;
      seenExamIds.add(examId);

      const subject =
        pickStr(n, 'subject', 'subgroup', 'topic', 'section', 'category') || 'General';
      const runningDate = normalizeIsoDate(
        pickRaw(n, 'runningdate', 'examdate', 'date')
      );
      const explicitStatus = normalizeExamStatus(pickStr(n, 'status', 'state'));
      const status = resolveExamStatusByDate(explicitStatus, runningDate);

      exams.push({
        examId: examId || `exam_${idx + 1}`,
        courseId,
        title: title || examId,
        subject,
        serialNumber: pickNum(n, idx + 1, 'serialnumber', 'serial', 'sl', 'no', 'order'),
        status,
        runningDate,
        examDate: runningDate,
        startTime: pickStr(n, 'starttime', 'start'),
        endTime: pickStr(n, 'endtime', 'end'),
        syllabus: pickStr(n, 'syllabus', 'topics', 'description'),
        isPublished: pickBool(n, true, 'ispublished', 'published', 'active', 'isactive'),
      });
    });
  }

  if (questionsSheetName) {
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[questionsSheetName],
      { defval: '' }
    );
    rawRows.forEach((raw) => {
      const n = normalizeRowKeys(raw);
      const rawExamId = pickStr(n, 'examid', 'exam', 'testid');
      const examId = sanitizeDocId(rawExamId);
      if (examId) {
        questionCountsByExamId[examId] = (questionCountsByExamId[examId] || 0) + 1;
      }
    });
  }

  // Ensure any courseId referenced in exams has a corresponding course entry if Courses sheet wasn't present
  if (courses.length === 0 && exams.length > 0) {
    const uniqueCourseIds = Array.from(new Set(exams.map((e) => e.courseId).filter(Boolean)));
    uniqueCourseIds.forEach((cid, idx) => {
      courses.push({
        courseId: cid,
        title: cid.replace(/[_-]+/g, ' '),
        subtitle: `${exams.filter((e) => e.courseId === cid).length} exams imported`,
        description: '',
        sourceUrl: fallbackSourceUrl,
        isPublished: true,
        defaultEnrolled: false,
        sortOrder: idx + 1,
      });
    });
  }

  return { courses, exams, questionCountsByExamId, sheetNames };
}
