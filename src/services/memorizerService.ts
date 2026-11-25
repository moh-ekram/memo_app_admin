import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  DEFAULT_CONTENT_SOURCES,
  DEFAULT_GLOBAL_CONFIG,
  type ContentCatalogItem,
  type ContentCatalogType,
  type ContentSourcesConfig,
  type CourseLeaderboardEntry,
  type DriveFileItem,
  type ExamAttempt,
  type ExamControlItem,
  type ExamCourseCatalogItem,
  type ExamEnrollment,
  type ExamLeaderboardEntry,
  type ExamStatus,
  type ExtraSourceCategory,
  type ExtraSourceItem,
  type GlobalAppConfig,
  type UserProfile,
} from '../types/memorizer';
import {
  formatFirestoreError,
  isPrimaryAdminEmail,
  OperationType,
  sanitizeDocId,
} from '../utils/firestore';
import { inferCategoryFromFilename, stripFileExtension } from './driveService';

export const FALLBACK_COURSE_FILENAMES = [
  'Bank-BCS-GRE.xlsx',
  'Barron.xlsx',
  'Idiom and phrases.xlsx',
  'IELTS.xlsx',
  'One word sub.xlsx',
  'Previous year exam vocabulary.xlsx',
  'SSC.xlsx',
  'Word smart I .xlsx',
  'এক কথায় প্রকাশ.xlsx',
  'ণ-ত্ব ও ষ-ত্ব বানান পরীক্ষা.xlsx',
  'ধ্বনি পরিবর্তন.xlsx',
  'পরিভাষা.xlsx',
  'বাংলা বাগধারা.xlsx',
  'বানান চেক.xlsx',
  'সকল সমাস পরীক্ষা.xlsx',
];

export const FALLBACK_QB_FILENAMES = [
  'BCS Q.Bank.xlsx',
  'GRE analytical practice.xlsx',
  'GRE analytical T1 S1-S4.xlsx',
  'IBA English QB.xlsx',
  'TOEFL All Exercise.xlsx',
];

function requireDb() {
  if (!db) {
    throw new Error('Firebase is not configured. Check your VITE_FIREBASE_* environment variables.');
  }
  return db;
}

function getCurrentUser() {
  return auth?.currentUser ?? null;
}

export async function bumpCatalogVersion(adminUid?: string): Promise<number | null> {
  const firestore = requireDb();
  const path = 'appConfig/sources';
  const uid = adminUid || getCurrentUser()?.uid || '';
  try {
    await setDoc(
      doc(firestore, 'appConfig', 'sources'),
      {
        catalogVersion: increment(1),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const snap = await getDoc(doc(firestore, 'appConfig', 'sources'));
    const ver = snap.data()?.catalogVersion;
    return typeof ver === 'number' ? ver : null;
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

/* ============================================================
 * Users (users/{uid})
 * ============================================================ */
export async function fetchAllUsers(): Promise<UserProfile[]> {
  const firestore = requireDb();
  const path = 'users';
  try {
    const q = query(collection(firestore, path), orderBy('lastActiveAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        uid: String(data.uid ?? docSnap.id),
        displayName: String(data.displayName ?? ''),
        email: String(data.email ?? ''),
        phoneNumber: String(data.phoneNumber ?? ''),
        authMethod: (data.authMethod ?? 'google') as UserProfile['authMethod'],
        role: (data.role ?? (data.isAdmin ? 'admin' : 'user')) as UserProfile['role'],
        isAdmin: Boolean(data.isAdmin),
        isSuspended: Boolean(data.isSuspended),
        dailyWordGoal: typeof data.dailyWordGoal === 'number' ? data.dailyWordGoal : 20,
        targetExam: String(data.targetExam ?? ''),
        bio: String(data.bio ?? ''),
        lastActiveAt: typeof data.lastActiveAt === 'number' ? data.lastActiveAt : 0,
        updatedAt: data.updatedAt ?? null,
      };
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function toggleUserSuspension(user: UserProfile, nextSuspended: boolean): Promise<void> {
  if (isPrimaryAdminEmail(user.email)) {
    throw new Error('The primary admin account cannot be suspended.');
  }
  const firestore = requireDb();
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(firestore, 'users', user.uid), {
      isSuspended: nextSuspended,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function toggleUserAdminRole(user: UserProfile, makeAdmin: boolean): Promise<void> {
  if (isPrimaryAdminEmail(user.email) && !makeAdmin) {
    throw new Error('The primary admin account cannot be demoted.');
  }
  const firestore = requireDb();
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(firestore, 'users', user.uid), {
      isAdmin: makeAdmin,
      role: makeAdmin ? 'admin' : 'user',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function updateUserGoalAndExam(
  uid: string,
  dailyWordGoal: number,
  targetExam: string
): Promise<void> {
  const clampedGoal = Math.min(500, Math.max(5, Math.round(dailyWordGoal)));
  const firestore = requireDb();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(firestore, 'users', uid), {
      dailyWordGoal: clampedGoal,
      targetExam: targetExam.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function deleteUserRecord(user: UserProfile): Promise<void> {
  if (isPrimaryAdminEmail(user.email)) {
    throw new Error('The primary admin account cannot be deleted.');
  }
  const firestore = requireDb();
  const path = `users/${user.uid}`;
  try {
    await deleteDoc(doc(firestore, 'users', user.uid));
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

export async function fetchUserActivity(uid: string): Promise<{
  enrollments: ExamEnrollment[];
  attempts: ExamAttempt[];
}> {
  const firestore = requireDb();
  const enrollmentsPath = `users/${uid}/examEnrollments`;
  const attemptsPath = `users/${uid}/examAttempts`;

  let enrollments: ExamEnrollment[] = [];
  let attempts: ExamAttempt[] = [];

  try {
    const enrollSnap = await getDocs(collection(firestore, 'users', uid, 'examEnrollments'));
    enrollments = enrollSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? d.id),
        isEnrolled: Boolean(data.isEnrolled),
        updatedAt: data.updatedAt ?? null,
      };
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, enrollmentsPath, getCurrentUser());
  }

  try {
    const attemptsSnap = await getDocs(collection(firestore, 'users', uid, 'examAttempts'));
    attempts = attemptsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        examTitle: String(data.examTitle ?? 'Untitled Exam'),
        obtainedMarks: Number(data.obtainedMarks ?? 0),
        totalMarks: Number(data.totalMarks ?? 0),
        passed: Boolean(data.passed),
        isRunningAttempt: Boolean(data.isRunningAttempt),
        attemptedAt: data.attemptedAt ?? null,
      };
    });
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, attemptsPath, getCurrentUser());
  }

  return { enrollments, attempts };
}

/* ============================================================
 * Unified Content Catalog (contentCatalog/{itemId})
 * ============================================================ */
export async function fetchContentCatalog(): Promise<ContentCatalogItem[]> {
  const firestore = requireDb();
  const path = 'contentCatalog';
  try {
    const snap = await getDocs(collection(firestore, path));
    const items = snap.docs.map((d) => {
      const data = d.data();
      const rawType = String(data.type ?? 'course');
      const type: ContentCatalogType =
        rawType === 'course' || rawType === 'qb' || rawType === 'book' || rawType === 'article'
          ? rawType
          : 'course';
      return {
        id: String(data.id ?? d.id),
        type,
        title: String(data.title ?? ''),
        subtitle: String(data.subtitle ?? ''),
        category: String(data.category ?? ''),
        sourceUrl: String(data.sourceUrl ?? ''),
        isPublished: Boolean(data.isPublished),
        sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
        updatedAt: data.updatedAt ?? null,
      };
    });
    return items.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function saveContentCatalogItem(
  input: Omit<ContentCatalogItem, 'updatedAt' | 'updatedBy'>,
  adminActor: string,
  adminUid: string
): Promise<{ id: string; nextVersion: number | null }> {
  const firestore = requireDb();
  const docId = sanitizeDocId(input.id);
  if (!docId) {
    throw new Error('Item ID is required.');
  }
  const path = `contentCatalog/${docId}`;
  try {
    await setDoc(
      doc(firestore, 'contentCatalog', docId),
      {
        id: docId,
        type: input.type,
        title: input.title.trim(),
        subtitle: input.subtitle.trim(),
        category: input.category.trim(),
        sourceUrl: input.sourceUrl.trim(),
        isPublished: Boolean(input.isPublished),
        sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
        updatedBy: adminActor,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const nextVersion = await bumpCatalogVersion(adminUid);
    return { id: docId, nextVersion };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function toggleContentCatalogPublished(
  itemId: string,
  isPublished: boolean,
  adminActor: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(itemId);
  const path = `contentCatalog/${docId}`;
  try {
    await updateDoc(doc(firestore, 'contentCatalog', docId), {
      isPublished,
      updatedBy: adminActor,
      updatedAt: serverTimestamp(),
    });
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function batchToggleCatalogPublished(
  itemIds: string[],
  isPublished: boolean,
  adminActor: string,
  adminUid: string
): Promise<number | null> {
  if (itemIds.length === 0) return null;
  const firestore = requireDb();
  const path = 'contentCatalog';
  try {
    const batch = writeBatch(firestore);
    itemIds.forEach((rawId) => {
      const docId = sanitizeDocId(rawId);
      batch.update(doc(firestore, 'contentCatalog', docId), {
        isPublished,
        updatedBy: adminActor,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function deleteContentCatalogItem(
  itemId: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(itemId);
  const path = `contentCatalog/${docId}`;
  try {
    await deleteDoc(doc(firestore, 'contentCatalog', docId));
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

function buildCatalogDocIdFromFilename(type: ContentCatalogType, filename: string): string {
  const base = stripFileExtension(filename)
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '');
  return sanitizeDocId(`${type}_${base || Date.now().toString(36)}`);
}

export async function syncDriveFilesToCatalog(
  type: ContentCatalogType,
  driveFiles: DriveFileItem[],
  existingItems: ContentCatalogItem[],
  adminActor: string,
  adminUid: string
): Promise<{
  mergedItems: ContentCatalogItem[];
  addedCount: number;
  updatedUrlCount: number;
  nextVersion: number | null;
}> {
  const firestore = requireDb();
  const path = 'contentCatalog';
  const existingOfType = existingItems.filter((i) => i.type === type);

  const byDriveFileId = new Map<string, ContentCatalogItem>();
  const byNormalizedTitle = new Map<string, ContentCatalogItem>();

  existingOfType.forEach((item) => {
    const match = item.sourceUrl.match(/\/(?:file|spreadsheets|document)\/d\/([a-zA-Z0-9_-]+)/);
    if (match?.[1]) {
      byDriveFileId.set(match[1], item);
    }
    byNormalizedTitle.set(item.title.trim().toLowerCase(), item);
  });

  const batch = writeBatch(firestore);
  let addedCount = 0;
  let updatedUrlCount = 0;
  let maxSortOrder = existingOfType.reduce((max, i) => Math.max(max, i.sortOrder), 0);
  const nextById = new Map<string, ContentCatalogItem>(
    existingItems.map((item) => [item.id, item])
  );

  driveFiles.forEach((file) => {
    const cleanTitle = stripFileExtension(file.name);
    const driveUrl =
      file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`;

    const existing =
      byDriveFileId.get(file.id) ||
      byNormalizedTitle.get(cleanTitle.toLowerCase()) ||
      existingOfType.find((it) => it.id === sanitizeDocId(`${type}_drive_${file.id}`));

    if (existing) {
      // Preserve admin edits (title, category, isPublished, sortOrder); update sourceUrl only if empty or fallback placeholder
      const needsUrlUpdate =
        !existing.sourceUrl ||
        existing.sourceUrl.includes('/drive/folders/') ||
        existing.sourceUrl !== driveUrl;

      if (needsUrlUpdate) {
        const updatedItem: ContentCatalogItem = {
          ...existing,
          sourceUrl: driveUrl,
          updatedBy: adminActor,
        };
        batch.set(
          doc(firestore, 'contentCatalog', existing.id),
          {
            sourceUrl: driveUrl,
            updatedBy: adminActor,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        nextById.set(existing.id, updatedItem);
        updatedUrlCount += 1;
      }
    } else {
      maxSortOrder += 1;
      const docId = sanitizeDocId(`${type}_drive_${file.id}`);
      const newItem: ContentCatalogItem = {
        id: docId,
        type,
        title: cleanTitle,
        subtitle: file.name,
        category: inferCategoryFromFilename(file.name),
        sourceUrl: driveUrl,
        isPublished: true,
        sortOrder: maxSortOrder,
        updatedBy: adminActor,
      };
      batch.set(doc(firestore, 'contentCatalog', docId), {
        ...newItem,
        updatedAt: serverTimestamp(),
      });
      nextById.set(docId, newItem);
      addedCount += 1;
    }
  });

  try {
    if (addedCount > 0 || updatedUrlCount > 0) {
      await batch.commit();
      const nextVersion = await bumpCatalogVersion(adminUid);
      return {
        mergedItems: Array.from(nextById.values()).sort(
          (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title)
        ),
        addedCount,
        updatedUrlCount,
        nextVersion,
      };
    }
    return {
      mergedItems: existingItems,
      addedCount: 0,
      updatedUrlCount: 0,
      nextVersion: null,
    };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function seedFallbackCatalogItems(
  type: 'course' | 'qb',
  filenames: string[],
  folderUrl: string,
  existingItems: ContentCatalogItem[],
  adminActor: string,
  adminUid: string
): Promise<{
  mergedItems: ContentCatalogItem[];
  seededCount: number;
  nextVersion: number | null;
}> {
  const firestore = requireDb();
  const path = 'contentCatalog';
  const existingOfType = existingItems.filter((i) => i.type === type);
  const existingTitles = new Set(existingOfType.map((i) => i.title.trim().toLowerCase()));

  const batch = writeBatch(firestore);
  let seededCount = 0;
  let sortCursor = existingOfType.reduce((max, i) => Math.max(max, i.sortOrder), 0);
  const nextById = new Map<string, ContentCatalogItem>(
    existingItems.map((item) => [item.id, item])
  );

  filenames.forEach((filename) => {
    const cleanTitle = stripFileExtension(filename);
    if (existingTitles.has(cleanTitle.toLowerCase())) return;
    sortCursor += 1;
    const docId = buildCatalogDocIdFromFilename(type, filename);
    if (nextById.has(docId)) return;

    const item: ContentCatalogItem = {
      id: docId,
      type,
      title: cleanTitle,
      subtitle: filename,
      category: inferCategoryFromFilename(filename),
      sourceUrl: folderUrl,
      isPublished: true,
      sortOrder: sortCursor,
      updatedBy: adminActor,
    };
    batch.set(doc(firestore, 'contentCatalog', docId), {
      ...item,
      updatedAt: serverTimestamp(),
    });
    nextById.set(docId, item);
    seededCount += 1;
  });

  try {
    if (seededCount > 0) {
      await batch.commit();
      const nextVersion = await bumpCatalogVersion(adminUid);
      return {
        mergedItems: Array.from(nextById.values()).sort(
          (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title)
        ),
        seededCount,
        nextVersion,
      };
    }
    return { mergedItems: existingItems, seededCount: 0, nextVersion: null };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

/* ============================================================
 * Exam Course Catalog (examCourseCatalog/{courseId})
 * ============================================================ */
export async function fetchExamCourseCatalog(): Promise<ExamCourseCatalogItem[]> {
  const firestore = requireDb();
  const path = 'examCourseCatalog';
  try {
    const snap = await getDocs(collection(firestore, path));
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        courseId: String(data.courseId ?? d.id),
        title: String(data.title ?? ''),
        subtitle: String(data.subtitle ?? ''),
        description: String(data.description ?? ''),
        sourceUrl: String(data.sourceUrl ?? ''),
        isPublished: Boolean(data.isPublished),
        defaultEnrolled: Boolean(data.defaultEnrolled),
        sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
        updatedAt: data.updatedAt ?? null,
      };
    });
    return items.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function saveExamCourse(
  input: Omit<ExamCourseCatalogItem, 'updatedAt' | 'updatedBy'>,
  adminEmail: string,
  adminUid: string
): Promise<{ courseId: string; nextVersion: number | null }> {
  const firestore = requireDb();
  const docId = sanitizeDocId(input.courseId);
  if (!docId) {
    throw new Error('Course ID is required.');
  }
  const path = `examCourseCatalog/${docId}`;
  try {
    await setDoc(
      doc(firestore, 'examCourseCatalog', docId),
      {
        courseId: docId,
        title: input.title.trim(),
        subtitle: input.subtitle.trim(),
        description: input.description.trim(),
        sourceUrl: input.sourceUrl.trim(),
        isPublished: Boolean(input.isPublished),
        defaultEnrolled: Boolean(input.defaultEnrolled),
        sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const nextVersion = await bumpCatalogVersion(adminUid);
    return { courseId: docId, nextVersion };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function toggleCoursePublished(
  courseId: string,
  isPublished: boolean,
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(courseId);
  const path = `examCourseCatalog/${docId}`;
  try {
    await updateDoc(doc(firestore, 'examCourseCatalog', docId), {
      isPublished,
      updatedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function toggleCourseDefaultEnrolled(
  courseId: string,
  defaultEnrolled: boolean,
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(courseId);
  const path = `examCourseCatalog/${docId}`;
  try {
    await updateDoc(doc(firestore, 'examCourseCatalog', docId), {
      defaultEnrolled,
      updatedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function deleteExamCourse(courseId: string, adminUid: string): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(courseId);
  const path = `examCourseCatalog/${docId}`;
  try {
    await deleteDoc(doc(firestore, 'examCourseCatalog', docId));
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

/* ============================================================
 * Exam Controls & Routine (examControls/{examId})
 * ============================================================ */
export async function fetchExamControls(): Promise<ExamControlItem[]> {
  const firestore = requireDb();
  const path = 'examControls';
  try {
    const snap = await getDocs(collection(firestore, path));
    const items = snap.docs.map((d) => {
      const data = d.data();
      const rawStatus = String(data.status ?? 'Upcoming');
      const status: ExamStatus =
        rawStatus === 'Running' || rawStatus === 'Archive' || rawStatus === 'Upcoming'
          ? rawStatus
          : 'Upcoming';
      const subject = String(data.subject ?? data.subgroup ?? '').trim() || 'General';
      return {
        examId: String(data.examId ?? d.id),
        courseId: String(data.courseId ?? ''),
        title: String(data.title ?? ''),
        subject,
        serialNumber: typeof data.serialNumber === 'number' ? data.serialNumber : 1,
        status,
        examDate: String(data.examDate ?? ''),
        startTime: String(data.startTime ?? ''),
        endTime: String(data.endTime ?? ''),
        syllabus: String(data.syllabus ?? ''),
        isPublished: typeof data.isPublished === 'boolean' ? data.isPublished : true,
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
        updatedAt: data.updatedAt ?? null,
      };
    });
    return items.sort(
      (a, b) => a.courseId.localeCompare(b.courseId) || a.serialNumber - b.serialNumber
    );
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function saveExamControl(
  input: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'>,
  adminEmail: string,
  adminUid: string
): Promise<{ examId: string; nextVersion: number | null }> {
  const firestore = requireDb();
  const docId = sanitizeDocId(input.examId);
  const sanitizedCourseId = sanitizeDocId(input.courseId);
  if (!docId) {
    throw new Error('Exam ID is required.');
  }
  const cleanSubject = input.subject.trim() || 'General';
  const path = `examControls/${docId}`;
  try {
    await setDoc(
      doc(firestore, 'examControls', docId),
      {
        examId: docId,
        courseId: sanitizedCourseId,
        title: input.title.trim(),
        subject: cleanSubject,
        subgroup: cleanSubject,
        serialNumber: Number.isFinite(input.serialNumber) ? input.serialNumber : 1,
        status: input.status,
        examDate: input.examDate.trim(),
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        syllabus: input.syllabus.trim(),
        isPublished: Boolean(input.isPublished),
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const nextVersion = await bumpCatalogVersion(adminUid);
    return { examId: docId, nextVersion };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function updateExamStatus(
  examId: string,
  status: ExamStatus,
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(examId);
  const path = `examControls/${docId}`;
  try {
    await updateDoc(doc(firestore, 'examControls', docId), {
      status,
      updatedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function toggleExamControlPublished(
  examId: string,
  isPublished: boolean,
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(examId);
  const path = `examControls/${docId}`;
  try {
    await updateDoc(doc(firestore, 'examControls', docId), {
      isPublished,
      updatedBy: adminEmail,
      updatedAt: serverTimestamp(),
    });
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.UPDATE, path, getCurrentUser());
  }
}

export async function deleteExamControl(examId: string, adminUid: string): Promise<number | null> {
  const firestore = requireDb();
  const docId = sanitizeDocId(examId);
  const path = `examControls/${docId}`;
  try {
    await deleteDoc(doc(firestore, 'examControls', docId));
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

export async function importParsedExamWorkbook(
  parsedCourses: Omit<ExamCourseCatalogItem, 'updatedAt' | 'updatedBy'>[],
  parsedExams: Omit<ExamControlItem, 'updatedAt' | 'updatedBy'>[],
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const path = 'examCourseCatalog & examControls';
  try {
    const batch = writeBatch(firestore);
    parsedCourses.forEach((course) => {
      const cid = sanitizeDocId(course.courseId);
      if (!cid) return;
      batch.set(
        doc(firestore, 'examCourseCatalog', cid),
        {
          courseId: cid,
          title: course.title.trim(),
          subtitle: course.subtitle.trim(),
          description: course.description.trim(),
          sourceUrl: course.sourceUrl.trim(),
          isPublished: Boolean(course.isPublished),
          defaultEnrolled: Boolean(course.defaultEnrolled),
          sortOrder: Number.isFinite(course.sortOrder) ? course.sortOrder : 1,
          updatedBy: adminEmail,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    parsedExams.forEach((exam) => {
      const eid = sanitizeDocId(exam.examId);
      const cid = sanitizeDocId(exam.courseId);
      if (!eid) return;
      const cleanSubject = exam.subject.trim() || 'General';
      batch.set(
        doc(firestore, 'examControls', eid),
        {
          examId: eid,
          courseId: cid,
          title: exam.title.trim(),
          subject: cleanSubject,
          subgroup: cleanSubject,
          serialNumber: Number.isFinite(exam.serialNumber) ? exam.serialNumber : 1,
          status: exam.status,
          examDate: exam.examDate.trim(),
          startTime: exam.startTime.trim(),
          endTime: exam.endTime.trim(),
          syllabus: exam.syllabus.trim(),
          isPublished: Boolean(exam.isPublished),
          updatedBy: adminEmail,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    await batch.commit();
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

/* ============================================================
 * Leaderboards Moderation
 * ============================================================ */
export async function fetchExamLeaderboard(examId: string): Promise<ExamLeaderboardEntry[]> {
  const firestore = requireDb();
  const docId = sanitizeDocId(examId);
  if (!docId) return [];
  const path = `examLeaderboards/${docId}/entries`;
  try {
    const snap = await getDocs(collection(firestore, 'examLeaderboards', docId, 'entries'));
    const entries = snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.userId ?? d.id),
        examId: String(data.examId ?? docId),
        rawExamId: String(data.rawExamId ?? examId),
        examCourseId: String(data.examCourseId ?? ''),
        participantName: String(data.participantName ?? 'Anonymous'),
        obtainedMarks: Number(data.obtainedMarks ?? 0),
        totalMarks: Number(data.totalMarks ?? 0),
        correctCount: Number(data.correctCount ?? 0),
        wrongCount: Number(data.wrongCount ?? 0),
        skippedCount: Number(data.skippedCount ?? 0),
        durationSecondsUsed: Number(data.durationSecondsUsed ?? 0),
        passed: Boolean(data.passed),
        attemptedAt: data.attemptedAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    });
    return entries.sort(
      (a, b) =>
        b.obtainedMarks - a.obtainedMarks || a.durationSecondsUsed - b.durationSecondsUsed
    );
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function deleteExamLeaderboardEntry(examId: string, userId: string): Promise<void> {
  const firestore = requireDb();
  const docId = sanitizeDocId(examId);
  const path = `examLeaderboards/${docId}/entries/${userId}`;
  try {
    await deleteDoc(doc(firestore, 'examLeaderboards', docId, 'entries', userId));
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

export async function fetchCourseLeaderboard(courseId: string): Promise<CourseLeaderboardEntry[]> {
  const firestore = requireDb();
  const docId = sanitizeDocId(courseId);
  if (!docId) return [];
  const path = `examCourseLeaderboards/${docId}/entries`;
  try {
    const snap = await getDocs(
      collection(firestore, 'examCourseLeaderboards', docId, 'entries')
    );
    const entries = snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.userId ?? d.id),
        courseId: String(data.courseId ?? docId),
        rawCourseId: String(data.rawCourseId ?? courseId),
        participantName: String(data.participantName ?? 'Anonymous'),
        totalObtainedMarks: Number(data.totalObtainedMarks ?? 0),
        totalPossibleMarks: Number(data.totalPossibleMarks ?? 0),
        examsParticipated: Number(data.examsParticipated ?? 0),
        avgAccuracyPercent: Number(data.avgAccuracyPercent ?? 0),
        totalDurationSeconds: Number(data.totalDurationSeconds ?? 0),
        updatedAt: data.updatedAt ?? null,
      };
    });
    return entries.sort(
      (a, b) =>
        b.totalObtainedMarks - a.totalObtainedMarks ||
        a.totalDurationSeconds - b.totalDurationSeconds
    );
  } catch (error) {
    throw formatFirestoreError(error, OperationType.LIST, path, getCurrentUser());
  }
}

export async function deleteCourseLeaderboardEntry(
  courseId: string,
  userId: string
): Promise<void> {
  const firestore = requireDb();
  const docId = sanitizeDocId(courseId);
  const path = `examCourseLeaderboards/${docId}/entries/${userId}`;
  try {
    await deleteDoc(doc(firestore, 'examCourseLeaderboards', docId, 'entries', userId));
  } catch (error) {
    throw formatFirestoreError(error, OperationType.DELETE, path, getCurrentUser());
  }
}

/* ============================================================
 * Remote Drive & Content Sources (appConfig/sources)
 * ============================================================ */
function normalizeExtraSources(raw: unknown): ExtraSourceItem[] {
  if (!Array.isArray(raw)) return [];
  const validCategories = new Set<ExtraSourceCategory>(['course', 'qb', 'book', 'article', 'exam']);
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => {
      const rawCat = String(entry.category ?? 'course') as ExtraSourceCategory;
      return {
        id: String(entry.id ?? `extra_${idx + 1}`),
        category: validCategories.has(rawCat) ? rawCat : 'course',
        label: String(entry.label ?? ''),
        url: String(entry.url ?? ''),
        isActive: typeof entry.isActive === 'boolean' ? entry.isActive : true,
      };
    });
}

export async function fetchContentSources(): Promise<ContentSourcesConfig> {
  const firestore = requireDb();
  const path = 'appConfig/sources';
  try {
    const snap = await getDoc(doc(firestore, 'appConfig', 'sources'));
    if (!snap.exists()) {
      return { ...DEFAULT_CONTENT_SOURCES, existsInFirestore: false };
    }
    const data = snap.data();
    return {
      coursesDriveUrl:
        typeof data.coursesDriveUrl === 'string'
          ? data.coursesDriveUrl
          : DEFAULT_CONTENT_SOURCES.coursesDriveUrl,
      questionBankDriveUrl:
        typeof data.questionBankDriveUrl === 'string'
          ? data.questionBankDriveUrl
          : DEFAULT_CONTENT_SOURCES.questionBankDriveUrl,
      booksDriveUrl:
        typeof data.booksDriveUrl === 'string'
          ? data.booksDriveUrl
          : DEFAULT_CONTENT_SOURCES.booksDriveUrl,
      apkUploadDriveUrl:
        typeof data.apkUploadDriveUrl === 'string'
          ? data.apkUploadDriveUrl
          : DEFAULT_CONTENT_SOURCES.apkUploadDriveUrl,
      articlesSourceUrl:
        typeof data.articlesSourceUrl === 'string'
          ? data.articlesSourceUrl
          : typeof data.articlesDriveUrl === 'string'
            ? data.articlesDriveUrl
            : '',
      examsSourceUrl: typeof data.examsSourceUrl === 'string' ? data.examsSourceUrl : '',
      extraSources: normalizeExtraSources(data.extraSources),
      catalogVersion: typeof data.catalogVersion === 'number' ? data.catalogVersion : 1,
      existsInFirestore: true,
      updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
      updatedAt: data.updatedAt ?? null,
    };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.GET, path, getCurrentUser());
  }
}

export async function saveContentSources(
  sources: Omit<ContentSourcesConfig, 'updatedAt' | 'updatedBy' | 'existsInFirestore'>,
  adminUid: string
): Promise<number> {
  const firestore = requireDb();
  const path = 'appConfig/sources';
  try {
    const cleanExtras = sources.extraSources.map((item) => ({
      id: item.id,
      category: item.category,
      label: item.label.trim(),
      url: item.url.trim(),
      isActive: Boolean(item.isActive),
    }));

    await setDoc(
      doc(firestore, 'appConfig', 'sources'),
      {
        coursesDriveUrl: sources.coursesDriveUrl.trim(),
        questionBankDriveUrl: sources.questionBankDriveUrl.trim(),
        booksDriveUrl: sources.booksDriveUrl.trim(),
        apkUploadDriveUrl: sources.apkUploadDriveUrl.trim(),
        articlesSourceUrl: sources.articlesSourceUrl.trim(),
        examsSourceUrl: sources.examsSourceUrl.trim(),
        extraSources: cleanExtras,
        catalogVersion: increment(1),
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    const updatedSnap = await getDoc(doc(firestore, 'appConfig', 'sources'));
    const nextVer = updatedSnap.data()?.catalogVersion;
    return typeof nextVer === 'number' ? nextVer : sources.catalogVersion + 1;
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function initializeDefaultSources(adminUid: string): Promise<ContentSourcesConfig> {
  const firestore = requireDb();
  const path = 'appConfig/sources';
  try {
    const existingSnap = await getDoc(doc(firestore, 'appConfig', 'sources'));
    const hasVersion = typeof existingSnap.data()?.catalogVersion === 'number';
    await setDoc(
      doc(firestore, 'appConfig', 'sources'),
      {
        coursesDriveUrl: DEFAULT_CONTENT_SOURCES.coursesDriveUrl,
        questionBankDriveUrl: DEFAULT_CONTENT_SOURCES.questionBankDriveUrl,
        booksDriveUrl: DEFAULT_CONTENT_SOURCES.booksDriveUrl,
        apkUploadDriveUrl: DEFAULT_CONTENT_SOURCES.apkUploadDriveUrl,
        articlesSourceUrl: DEFAULT_CONTENT_SOURCES.articlesSourceUrl,
        examsSourceUrl: DEFAULT_CONTENT_SOURCES.examsSourceUrl,
        extraSources: [],
        catalogVersion: hasVersion ? increment(1) : 1,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return await fetchContentSources();
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

/* ============================================================
 * Global App Config & Maintenance (appConfig/global)
 * ============================================================ */
export async function fetchGlobalConfig(): Promise<GlobalAppConfig> {
  const firestore = requireDb();
  const path = 'appConfig/global';
  try {
    const snap = await getDoc(doc(firestore, 'appConfig', 'global'));
    if (!snap.exists()) {
      return { ...DEFAULT_GLOBAL_CONFIG };
    }
    const data = snap.data();
    return {
      defaultDailyWordGoal:
        typeof data.defaultDailyWordGoal === 'number'
          ? data.defaultDailyWordGoal
          : DEFAULT_GLOBAL_CONFIG.defaultDailyWordGoal,
      defaultFlipAnimation:
        typeof data.defaultFlipAnimation === 'boolean'
          ? data.defaultFlipAnimation
          : DEFAULT_GLOBAL_CONFIG.defaultFlipAnimation,
      defaultHaptic:
        typeof data.defaultHaptic === 'boolean'
          ? data.defaultHaptic
          : DEFAULT_GLOBAL_CONFIG.defaultHaptic,
      maintenanceNotice:
        typeof data.maintenanceNotice === 'string' ? data.maintenanceNotice : '',
      forceCatalogRefreshAt: data.forceCatalogRefreshAt ?? null,
      updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
      updatedAt: data.updatedAt ?? null,
    };
  } catch (error) {
    throw formatFirestoreError(error, OperationType.GET, path, getCurrentUser());
  }
}

export async function saveGlobalConfig(
  config: Omit<GlobalAppConfig, 'updatedAt' | 'updatedBy' | 'forceCatalogRefreshAt'>,
  adminEmail: string
): Promise<void> {
  const firestore = requireDb();
  const path = 'appConfig/global';
  const clampedGoal = Math.min(500, Math.max(5, Math.round(config.defaultDailyWordGoal)));
  try {
    await setDoc(
      doc(firestore, 'appConfig', 'global'),
      {
        defaultDailyWordGoal: clampedGoal,
        defaultFlipAnimation: Boolean(config.defaultFlipAnimation),
        defaultHaptic: Boolean(config.defaultHaptic),
        maintenanceNotice: config.maintenanceNotice.trim(),
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function triggerForceCatalogRefresh(
  adminEmail: string,
  adminUid: string
): Promise<number | null> {
  const firestore = requireDb();
  const path = 'appConfig/global';
  try {
    await setDoc(
      doc(firestore, 'appConfig', 'global'),
      {
        forceCatalogRefreshAt: serverTimestamp(),
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return await bumpCatalogVersion(adminUid);
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}

export async function saveMaintenanceNoticeOnly(
  maintenanceNotice: string,
  adminEmail: string
): Promise<void> {
  const firestore = requireDb();
  const path = 'appConfig/global';
  try {
    await setDoc(
      doc(firestore, 'appConfig', 'global'),
      {
        maintenanceNotice: maintenanceNotice.trim(),
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    throw formatFirestoreError(error, OperationType.WRITE, path, getCurrentUser());
  }
}
