import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HardDrive,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  DriveAuthError,
  extractDriveFileId,
  extractDriveFolderId,
  getDriveWorkbookSheetNames,
  isBookDocument,
  isCourseOrQbSpreadsheet,
  listDriveFolderFiles,
  normalizeCourseKey,
} from '../../services/driveService';
import {
  batchToggleCatalogPublished,
  deduplicateCatalogItems,
  deleteContentCatalogItem,
  getCatalogDuplicateIds,
  mergeCourseSheetsIntoWholeFile,
  removeBrokenFolderCatalogItems,
  restoreContentCatalogItem,
  saveContentCatalogItem,
  splitCourseFileIntoSheets,
  syncDriveFilesToCatalog,
  toggleContentCatalogPublished,
} from '../../services/memorizerService';
import {
  downloadBookStarterTemplate,
  downloadCourseTemplate,
  downloadQbTemplate,
} from '../../services/templateGenerator';
import type {
  ContentCatalogItem,
  ContentCatalogType,
  DriveFileItem,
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
import { isSafeHttpUrl, sanitizeDocId } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { ExcelSheetPreviewModal } from '../ExcelSheetPreviewModal';
import { StatusBadge } from '../StatusBadge';
import { CatalogItemAnalyticsDrawer } from './AnalyticsDrawers';

type StatusFilter = 'all' | 'active' | 'inactive' | 'deleted';

interface DriveCatalogConfig {
  heading: string;
  singular: string;
  addLabel: string;
  emptyDescription: string;
  supportsDriveScan: boolean;
  suggestedCategories: string[];
}

const CONFIG_BY_TYPE: Record<ContentCatalogType, DriveCatalogConfig> = {
  course: {
    heading: 'Courses',
    singular: 'Course',
    addLabel: '+ Add Course Link',
    emptyDescription: 'No courses found.',
    supportsDriveScan: true,
    suggestedCategories: ['BCS', 'Bank', 'GRE', 'IELTS', 'SSC', 'Bangla', 'Vocabulary'],
  },
  book: {
    heading: 'Books',
    singular: 'Book',
    addLabel: '+ Add Book URL',
    emptyDescription: 'No books found.',
    supportsDriveScan: true,
    suggestedCategories: ['Literature', 'Grammar', 'Guide', 'BCS', 'English', 'Bangla'],
  },
  qb: {
    heading: 'Question Bank',
    singular: 'Q. Bank',
    addLabel: '+ Add Q.Bank Link',
    emptyDescription: 'No question banks found.',
    supportsDriveScan: true,
    suggestedCategories: ['BCS', 'GRE', 'IBA', 'TOEFL', 'Bank', 'General'],
  },
  article: {
    heading: 'Articles',
    singular: 'Article',
    addLabel: '+ Add Article Link',
    emptyDescription: 'No articles found.',
    supportsDriveScan: true,
    suggestedCategories: ['Editorial', 'Vocabulary', 'Grammar', 'BCS', 'IELTS'],
  },
};

interface DriveCatalogViewProps {
  type: ContentCatalogType;
  folderUrl: string;
  extraFolderUrls?: string[];
  loading: boolean;
  items: ContentCatalogItem[];
  users: UserProfile[];
  catalogError: string | null;
  onItemsChange: (next: ContentCatalogItem[]) => void;
  onCatalogVersionBumped: (nextVersion: number | null) => void;
  onRetryLoad: () => void;
  onOpenTemplatesGuide?: (tab: 'course' | 'qb' | 'book') => void;
}

export function DriveCatalogView({
  type,
  folderUrl,
  extraFolderUrls,
  loading,
  items,
  users,
  catalogError,
  onItemsChange,
  onCatalogVersionBumped,
  onRetryLoad,
  onOpenTemplatesGuide,
}: DriveCatalogViewProps) {
  const { user, driveAccessToken, reconnectGoogleDrive, clearDriveToken, reconnectingDrive } =
    useAuth();
  const { showToast } = useToast();

  const meta = CONFIG_BY_TYPE[type];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [scanningDrive, setScanningDrive] = useState(false);
  const [driveScanError, setDriveScanError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [analyticsItem, setAnalyticsItem] = useState<ContentCatalogItem | null>(null);
  const [previewItem, setPreviewItem] = useState<ContentCatalogItem | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingModal, setSavingModal] = useState(false);
  const [deletingItem, setDeletingItem] = useState<ContentCatalogItem | null>(null);

  const [form, setForm] = useState<Omit<ContentCatalogItem, 'updatedAt' | 'updatedBy'>>({
    id: '',
    type,
    title: '',
    subtitle: '',
    category: '',
    sourceUrl: '',
    isPublished: true,
    isDeleted: false,
    sheetName: '',
    courseKey: '',
    sortOrder: 1,
  });

  const autoScannedKeysRef = useRef<Set<string>>(new Set());
  const scanningRef = useRef(false);

  const itemsOfType = useMemo(
    () =>
      items
        .filter((i) => i.type === type)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title)),
    [items, type]
  );

  const activeCatalogItems = useMemo(
    () => itemsOfType.filter((i) => !i.isDeleted),
    [itemsOfType]
  );

  const duplicateIds = useMemo(() => getCatalogDuplicateIds(type, items), [type, items]);
  const brokenFolderItems = useMemo(
    () =>
      itemsOfType.filter(
        (i) => !i.driveFileId && i.sourceUrl.includes('/drive/folders/')
      ),
    [itemsOfType]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    activeCatalogItems.forEach((item) => {
      if (item.category.trim()) set.add(item.category.trim());
    });
    return Array.from(set).sort();
  }, [activeCatalogItems]);

  const counts = useMemo(
    () => ({
      all: activeCatalogItems.length,
      active: activeCatalogItems.filter((i) => i.isPublished).length,
      inactive: activeCatalogItems.filter((i) => !i.isPublished).length,
      deleted: itemsOfType.filter((i) => i.isDeleted).length,
    }),
    [activeCatalogItems, itemsOfType]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return itemsOfType.filter((item) => {
      if (statusFilter === 'deleted') {
        if (!item.isDeleted) return false;
      } else {
        if (item.isDeleted) return false;
        if (statusFilter === 'active' && !item.isPublished) return false;
        if (statusFilter === 'inactive' && item.isPublished) return false;
      }
      if (categoryFilter !== 'all' && item.category.trim() !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.sheetName || '').toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [itemsOfType, statusFilter, categoryFilter, searchQuery]);

  // Reset filters/selection when switching between Courses / Books / Question Bank / Articles
  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setSelectedIds(new Set());
    setDriveScanError(null);
    setAnalyticsItem(null);
  }, [type]);

  const boundSourceUrls = useMemo(
    () =>
      Array.from(
        new Set(
          [folderUrl, ...(extraFolderUrls ?? [])].map((u) => u.trim()).filter(Boolean)
        )
      ),
    [folderUrl, extraFolderUrls]
  );

  const handleScanAndSyncDrive = useCallback(
    async (explicitToken?: string, silentIfMissingFolder = false) => {
      if (!user?.email || !user?.uid) return;
      if (scanningRef.current) return;
      if (boundSourceUrls.length === 0) {
        if (!silentIfMissingFolder) {
          showToast('Drive source URL not set', 'error', 'Set it under Drive Sources.');
        }
        return;
      }

      const token = explicitToken ?? driveAccessToken;
      scanningRef.current = true;
      setScanningDrive(true);
      setDriveScanError(null);
      try {
        const filesById = new Map<string, DriveFileItem>();

        for (const sourceUrl of boundSourceUrls) {
          if (extractDriveFolderId(sourceUrl)) {
            const folderFiles = await listDriveFolderFiles(sourceUrl, token);
            folderFiles.forEach((f) => {
              if (!filesById.has(f.id)) filesById.set(f.id, f);
            });
          } else {
            const fileId = extractDriveFileId(sourceUrl);
            if (fileId && !filesById.has(fileId)) {
              const isSheet = sourceUrl.includes('docs.google.com/spreadsheets');
              filesById.set(fileId, {
                id: fileId,
                name: `${meta.singular}_${fileId.slice(0, 6)}`,
                mimeType: isSheet
                  ? 'application/vnd.google-apps.spreadsheet'
                  : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                webViewLink: sourceUrl,
              });
            }
          }
        }

        const rawFiles = Array.from(filesById.values());
        const filteredFiles =
          type === 'course' || type === 'qb'
            ? rawFiles.filter(isCourseOrQbSpreadsheet)
            : type === 'book'
              ? rawFiles.filter(isBookDocument)
              : rawFiles.filter((f) => f.mimeType !== 'application/vnd.google-apps.folder');

        const { mergedItems, addedCount, updatedUrlCount, skippedDeletedCount, nextVersion } =
          await syncDriveFilesToCatalog(type, filteredFiles, items, user.email, user.uid);

        onItemsChange(mergedItems);
        if (nextVersion !== null) {
          onCatalogVersionBumped(nextVersion);
        }

        showToast(
          `Synced ${filteredFiles.length} file(s)`,
          'success',
          `${addedCount} added · ${updatedUrlCount} updated${
            skippedDeletedCount > 0 ? ` · ${skippedDeletedCount} skipped` : ''
          }`
        );
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearDriveToken();
          setDriveScanError(err.message);
        } else {
          const msg = err instanceof Error ? err.message : 'Drive scan failed.';
          setDriveScanError(msg);
          if (!silentIfMissingFolder) {
            showToast('Drive scan failed', 'error', msg);
          }
        }
      } finally {
        scanningRef.current = false;
        setScanningDrive(false);
      }
    },
    [
      user?.email,
      user?.uid,
      boundSourceUrls,
      driveAccessToken,
      meta.singular,
      type,
      items,
      onItemsChange,
      onCatalogVersionBumped,
      clearDriveToken,
      showToast,
    ]
  );

  // Auto-scan shared Drive source(s) on load
  useEffect(() => {
    if (loading || catalogError) return;
    if (!user?.email || !user?.uid) return;
    if (boundSourceUrls.length === 0) return;

    const scanKey = `${type}::${boundSourceUrls.join('|')}`;
    if (autoScannedKeysRef.current.has(scanKey)) return;
    autoScannedKeysRef.current.add(scanKey);
    void handleScanAndSyncDrive(driveAccessToken ?? undefined, true);
  }, [
    loading,
    catalogError,
    user?.email,
    user?.uid,
    driveAccessToken,
    boundSourceUrls,
    type,
    handleScanAndSyncDrive,
  ]);

  const handleReconnectAndScan = async () => {
    const scanKey = `${type}::${boundSourceUrls.join('|')}`;
    autoScannedKeysRef.current.add(scanKey);
    const token = await reconnectGoogleDrive();
    if (token && boundSourceUrls.length > 0) {
      await handleScanAndSyncDrive(token, false);
    }
  };

  const handleRemoveDuplicates = async () => {
    if (!user?.uid || duplicateIds.size === 0) return;
    setBulkBusy(true);
    try {
      const { mergedItems, removedCount, nextVersion } = await deduplicateCatalogItems(
        type,
        items,
        user.uid
      );
      onItemsChange(mergedItems);
      if (nextVersion !== null) onCatalogVersionBumped(nextVersion);
      setSelectedIds(new Set());
      showToast(
        `Removed ${removedCount} duplicate entry(s)`,
        'success',
        'Kept Drive-linked records and bumped catalogVersion.'
      );
    } catch (err) {
      showToast('Cleanup failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRemoveBrokenFolderItems = async () => {
    if (!user?.uid || brokenFolderItems.length === 0) return;
    setBulkBusy(true);
    try {
      const { mergedItems, removedCount, nextVersion } = await removeBrokenFolderCatalogItems(
        type,
        items,
        user.uid
      );
      onItemsChange(mergedItems);
      if (nextVersion !== null) onCatalogVersionBumped(nextVersion);
      setSelectedIds(new Set());
      showToast(
        `Removed ${removedCount} broken folder record(s)`,
        'success',
        'Cleaned legacy folder-only entries that cannot be downloaded by the Android app.'
      );
    } catch (err) {
      showToast('Cleanup failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickDownloadTemplate = () => {
    if (type === 'course') {
      downloadCourseTemplate('xlsx');
      showToast('Course template downloaded', 'success', 'Memorizer_Course_Template.xlsx');
    } else if (type === 'qb') {
      downloadQbTemplate('xlsx');
      showToast('Question Bank template downloaded', 'success', 'Memorizer_QuestionBank_Template.xlsx');
    } else if (type === 'book') {
      downloadBookStarterTemplate('html');
      showToast('Book starter template downloaded', 'success', 'Memorizer_Book_Starter_Template.html');
    }
  };

  const handleTogglePublished = async (item: ContentCatalogItem) => {
    if (!user?.email || !user?.uid) return;
    const nextPublished = !item.isPublished;
    setBusyId(item.id);
    try {
      const nextVersion = await toggleContentCatalogPublished(
        item.id,
        nextPublished,
        user.email,
        user.uid
      );
      onItemsChange(
        items.map((it) => (it.id === item.id ? { ...it, isPublished: nextPublished } : it))
      );
      onCatalogVersionBumped(nextVersion);
      showToast(
        nextPublished ? `${meta.singular} activated` : `${meta.singular} deactivated`,
        'success',
        item.title
      );
    } catch (err) {
      showToast('Toggle failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleActivateAll = async () => {
    if (!user?.email || !user?.uid) return;
    const inactiveIds = activeCatalogItems.filter((i) => !i.isPublished).map((i) => i.id);
    if (inactiveIds.length === 0) {
      showToast(`All ${meta.heading.toLowerCase()} are already active`, 'info');
      return;
    }
    setBulkBusy(true);
    try {
      const nextVersion = await batchToggleCatalogPublished(
        inactiveIds,
        true,
        user.email,
        user.uid
      );
      const idSet = new Set(inactiveIds);
      onItemsChange(
        items.map((it) => (idSet.has(it.id) ? { ...it, isPublished: true } : it))
      );
      onCatalogVersionBumped(nextVersion);
      showToast(`Activated ${inactiveIds.length} item(s)`, 'success');
    } catch (err) {
      showToast('Bulk activate failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeactivateSelected = async () => {
    if (!user?.email || !user?.uid || selectedIds.size === 0) return;
    const targetIds = Array.from(selectedIds);
    setBulkBusy(true);
    try {
      const nextVersion = await batchToggleCatalogPublished(
        targetIds,
        false,
        user.email,
        user.uid
      );
      onItemsChange(
        items.map((it) => (selectedIds.has(it.id) ? { ...it, isPublished: false } : it))
      );
      onCatalogVersionBumped(nextVersion);
      setSelectedIds(new Set());
      showToast(`Deactivated ${targetIds.length} selected item(s)`, 'success');
    } catch (err) {
      showToast('Bulk deactivate failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCopyLink = async (item: ContentCatalogItem) => {
    if (!item.sourceUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(item.sourceUrl);
      showToast('Drive link copied', 'success', item.title);
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  const handleToggleSheetMode = async (item: ContentCatalogItem) => {
    if (!user?.email || !user?.uid || !item.driveFileId) return;
    if (item.splitBySheet || item.sheetName) {
      setBusyId(item.id);
      try {
        const { mergedItems, nextVersion } = await mergeCourseSheetsIntoWholeFile(
          item.driveFileId,
          items,
          user.email,
          user.uid
        );
        onItemsChange(mergedItems);
        if (nextVersion !== null) onCatalogVersionBumped(nextVersion);
        showToast('Switched to Whole File as 1 Course', 'success');
      } catch (err) {
        showToast('Switch failed', 'error', err instanceof Error ? err.message : undefined);
      } finally {
        setBusyId(null);
      }
      return;
    }

    setBusyId(item.id);
    try {
      const sheetNames = await getDriveWorkbookSheetNames(
        item.driveFileId,
        undefined,
        driveAccessToken
      );
      if (sheetNames.length === 0) {
        showToast('No sheets detected', 'info');
        return;
      }
      const { mergedItems, createdCount, nextVersion } = await splitCourseFileIntoSheets(
        item,
        sheetNames,
        items,
        user.email,
        user.uid
      );
      onItemsChange(mergedItems);
      if (nextVersion !== null) onCatalogVersionBumped(nextVersion);
      showToast(
        'Switched to 1 Course per Sheet',
        'success',
        `${createdCount} sheet course(s) synced (${sheetNames.join(', ')})`
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearDriveToken();
      }
      showToast('Sheet scan failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreItem = async (item: ContentCatalogItem) => {
    if (!user?.email || !user?.uid) return;
    setBusyId(item.id);
    try {
      const nextVersion = await restoreContentCatalogItem(item.id, user.email, user.uid);
      onItemsChange(
        items.map((it) =>
          it.id === item.id ? { ...it, isDeleted: false, isPublished: true } : it
        )
      );
      onCatalogVersionBumped(nextVersion);
      showToast(`${meta.singular} restored`, 'success', item.title);
    } catch (err) {
      showToast('Restore failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredItems.map((i) => i.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleIds));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      id: `${type}_${Date.now().toString(36)}`,
      type,
      title: '',
      subtitle: '',
      category: meta.suggestedCategories[0] || '',
      sourceUrl: '',
      isPublished: true,
      isDeleted: false,
      sheetName: '',
      courseKey: '',
      sortOrder: activeCatalogItems.length + 1,
    });
    setModalOpen(true);
  };

  const openEditModal = (item: ContentCatalogItem) => {
    setEditingId(item.id);
    setForm({
      id: item.id,
      type: item.type,
      title: item.title,
      subtitle: item.subtitle,
      category: item.category,
      sourceUrl: item.sourceUrl,
      isPublished: item.isPublished,
      isDeleted: Boolean(item.isDeleted),
      driveFileId: item.driveFileId,
      fileName: item.fileName,
      sheetName: item.sheetName || '',
      courseKey: item.courseKey || normalizeCourseKey(item.title),
      splitBySheet: item.splitBySheet,
      sortOrder: item.sortOrder,
    });
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !user?.uid) return;
    const sanitized = sanitizeDocId(form.id);
    if (!sanitized || !form.title.trim()) {
      showToast('ID and title are required', 'error');
      return;
    }
    if (form.sourceUrl.trim() && !isSafeHttpUrl(form.sourceUrl)) {
      showToast('Invalid URL', 'error', 'URL must start with https:// or http://');
      return;
    }

    setSavingModal(true);
    try {
      const { id, nextVersion } = await saveContentCatalogItem(form, user.email, user.uid);
      const nextItem: ContentCatalogItem = {
        ...form,
        id,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        category: form.category.trim(),
        sourceUrl: form.sourceUrl.trim(),
        sheetName: form.sheetName?.trim() || undefined,
        courseKey: form.courseKey?.trim() || normalizeCourseKey(form.title),
        updatedBy: user.email,
      };
      const exists = items.some((it) => it.id === id);
      const nextList = exists
        ? items.map((it) => (it.id === id ? nextItem : it))
        : [...items, nextItem];
      onItemsChange(
        nextList.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
      );
      onCatalogVersionBumped(nextVersion);
      showToast(exists ? `${meta.singular} updated` : `${meta.singular} added`, 'success');
      setModalOpen(false);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || !user?.email || !user?.uid) return;
    setBusyId(deletingItem.id);
    try {
      const nextVersion = await deleteContentCatalogItem(
        deletingItem.id,
        user.email,
        user.uid
      );
      onItemsChange(
        items.map((it) =>
          it.id === deletingItem.id
            ? { ...it, isDeleted: true, isPublished: false }
            : it
        )
      );
      onCatalogVersionBumped(nextVersion);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingItem.id);
        return next;
      });
      showToast(
        `${meta.singular} soft-deleted`,
        'success',
        'Blocked from future Drive rescans and hidden in Android app.'
      );
      setDeletingItem(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const allVisibleSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedIds.has(i.id));

  return (
    <div className="space-y-5">
      {/* Rules Alert if needed */}
      {catalogError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="font-display text-sm font-semibold text-amber-950">
                Firestore Rules Needed for <span className="font-mono">contentCatalog</span>
              </h3>
              <p className="text-xs text-amber-900">{catalogError}</p>
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-[34px] rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drive Sync Header Card */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              {meta.heading}
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {counts.active} active · {counts.inactive} inactive
            </span>
            {boundSourceUrls.length > 1 && (
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                {boundSourceUrls.length} sources
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
            {folderUrl || boundSourceUrls[0] || 'No source URL set'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {meta.supportsDriveScan && (
            <>
              <button
                type="button"
                onClick={() => handleScanAndSyncDrive(undefined, false)}
                disabled={scanningDrive || boundSourceUrls.length === 0}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanningDrive ? 'animate-spin' : ''}`} />
                {scanningDrive ? 'Syncing...' : 'Sync Drive'}
              </button>
              {!driveAccessToken && (
                <button
                  type="button"
                  onClick={handleReconnectAndScan}
                  disabled={reconnectingDrive || scanningDrive}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  {reconnectingDrive ? 'Connecting...' : 'OAuth Drive'}
                </button>
              )}
            </>
          )}

          {type !== 'article' && (
            <>
              <button
                type="button"
                onClick={handleQuickDownloadTemplate}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Template
              </button>
              {onOpenTemplatesGuide && (
                <button
                  type="button"
                  onClick={() => onOpenTemplatesGuide(type)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Guide
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            {meta.addLabel.replace(/^\+\s*/, '')}
          </button>
        </div>
      </div>

      {/* Broken Folder-URL Cleanup Banner */}
      {brokenFolderItems.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-red-900">
            {brokenFolderItems.length} broken folder-URL entry(s)
          </p>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={handleRemoveBrokenFolderItems}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-900 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clean ({brokenFolderItems.length})
          </button>
        </div>
      )}

      {/* Duplicate Records Cleanup Banner */}
      {duplicateIds.size > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-amber-900">
            {duplicateIds.size} duplicate entry(s)
          </p>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={handleRemoveDuplicates}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove Duplicates ({duplicateIds.size})
          </button>
        </div>
      )}

      {/* Drive Auth / Scan Error Banner */}
      {driveScanError && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-amber-900">{driveScanError}</p>
          <button
            type="button"
            onClick={handleReconnectAndScan}
            disabled={reconnectingDrive}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
          >
            <HardDrive className="h-3.5 w-3.5" />
            Reconnect Google Drive
          </button>
        </div>
      )}

      {/* Search, Filters & Bulk Actions */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:flex-1">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${meta.heading.toLowerCase()}...`}
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'active', label: `Active (${counts.active})` },
                  { id: 'inactive', label: `Inactive (${counts.inactive})` },
                  ...(counts.deleted > 0 || statusFilter === 'deleted'
                    ? [{ id: 'deleted' as const, label: `Deleted (${counts.deleted})` }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={bulkBusy || counts.inactive === 0}
              onClick={handleActivateAll}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-45 whitespace-nowrap"
            >
              Activate All
            </button>

            {selectedIds.size > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleDeactivateSelected}
                className="min-h-[36px] rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
              >
                Deactivate Selected ({selectedIds.size})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Excel-Style Catalog Table */}
      <div className={EXCEL_TABLE_WRAPPER}>
        {loading ? (
          <div className="space-y-2.5 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">{meta.emptyDescription}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className={EXCEL_TABLE}>
              <thead>
                <tr className={EXCEL_THEAD_ROW}>
                  <th className="w-10 bg-slate-200/70 px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={toggleSelectAllVisible}
                      className="flex items-center justify-center text-slate-500 hover:text-slate-900"
                      aria-label={allVisibleSelected ? 'Deselect all' : 'Select all'}
                    >
                      {allVisibleSelected ? (
                        <CheckSquare className="h-4 w-4 text-indigo-600" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                  </th>
                  <th className={EXCEL_TH_INDEX}>#</th>
                  <th className={EXCEL_TH}>Title &amp; File</th>
                  <th className={EXCEL_TH}>Category</th>
                  <th className={EXCEL_TH}>Status</th>
                  <th className={`${EXCEL_TH} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className={EXCEL_TBODY}>
                {filteredItems.map((item, idx) => {
                  const selected = selectedIds.has(item.id);
                  const isBusy = busyId === item.id;
                  const validUrl = item.sourceUrl.trim() && isSafeHttpUrl(item.sourceUrl);

                  return (
                    <tr
                      key={item.id}
                      className={`${EXCEL_TR} ${selected ? '!bg-indigo-50/60' : ''}`}
                    >
                      <td className="bg-slate-100/60 px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSelectRow(item.id)}
                          className="flex items-center justify-center text-slate-400 hover:text-slate-800"
                          aria-label={`Select ${item.title}`}
                        >
                          {selected ? (
                            <CheckSquare className="h-4 w-4 text-indigo-600" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                      <td className={EXCEL_TD_INDEX}>{item.sortOrder || idx + 1}</td>
                      <td className={EXCEL_TD}>
                        <button
                          type="button"
                          onClick={() => setAnalyticsItem(item)}
                          className="group min-w-0 text-left"
                        >
                          <p className="truncate font-medium text-slate-900 transition-colors group-hover:text-indigo-700">
                            {item.title}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {item.subtitle || item.id}
                            {item.sheetName ? ` · ${item.sheetName}` : ''}
                          </p>
                        </button>
                      </td>
                      <td className={`${EXCEL_TD} font-medium text-slate-700 whitespace-nowrap`}>
                        {item.category || 'General'}
                      </td>
                      <td className={`${EXCEL_TD} whitespace-nowrap`}>
                        <StatusBadge
                          tone={
                            item.isDeleted
                              ? 'suspended'
                              : item.isPublished
                                ? 'published'
                                : 'archive'
                          }
                          label={
                            item.isDeleted
                              ? 'Deleted'
                              : item.isPublished
                                ? 'Active'
                                : 'Inactive'
                          }
                        />
                      </td>
                      <td className={EXCEL_TD}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAnalyticsItem(item)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
                            title="View user analytics"
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                            Analytics
                          </button>

                          {type === 'course' && item.driveFileId && !item.isDeleted && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleSheetMode(item)}
                              className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                                item.splitBySheet || item.sheetName
                                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                              title={
                                item.splitBySheet || item.sheetName
                                  ? 'Currently 1 course per sheet — click to merge as 1 whole file'
                                  : 'Currently whole file = 1 course — click to split each sheet into a separate course'
                              }
                            >
                              <Layers className="h-3.5 w-3.5" />
                              {item.splitBySheet || item.sheetName ? 'Per-Sheet' : 'Split Sheets'}
                            </button>
                          )}

                          {type !== 'article' && validUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                              title="Preview parsed spreadsheet rows in Excel table view"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5" />
                              Preview Table
                            </button>
                          )}

                          {item.isDeleted ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRestoreItem(item)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePublished(item)}
                              className={`min-h-[32px] rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                item.isPublished
                                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-800'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {item.isPublished ? 'Deactivate' : 'Activate'}
                            </button>
                          )}

                          {validUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopyLink(item)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-indigo-300 hover:text-indigo-700"
                                title="Copy Drive link"
                                aria-label={`Copy URL for ${item.title}`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                                title="Open in Drive / Source"
                                aria-label={`Open ${item.title}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Edit title, category & order"
                            aria-label={`Edit ${item.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          {!item.isDeleted && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeletingItem(item)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Soft-delete item (blocks Drive rescan)"
                              aria-label={`Delete ${item.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveModal}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingId ? `Edit ${meta.singular}` : `Add ${meta.singular}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Item ID</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingId)}
                    value={form.id}
                    onChange={(e) => setForm({ ...form, id: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Sort Order</label>
                  <input
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Display Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Category / Group
                  </label>
                  <input
                    type="text"
                    list={`cat-suggestions-${type}`}
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <datalist id={`cat-suggestions-${type}`}>
                    {meta.suggestedCategories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Subtitle / Filename
                  </label>
                  <input
                    type="text"
                    value={form.subtitle}
                    onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Drive / Sheet / Document URL
                </label>
                <input
                  type="url"
                  required
                  value={form.sourceUrl}
                  onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
                  placeholder="https://drive.google.com/..."
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {type === 'course' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Sheet Name (optional, for multi-sheet files)
                    </label>
                    <input
                      type="text"
                      value={form.sheetName || ''}
                      onChange={(e) => setForm({ ...form, sheetName: e.target.value })}
                      placeholder="Leave blank for whole file"
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Stable Course Key (Android match)
                    </label>
                    <input
                      type="text"
                      value={form.courseKey || ''}
                      onChange={(e) => setForm({ ...form, courseKey: e.target.value })}
                      placeholder="Auto-normalized from title"
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Active (published in Android app)
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingModal ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <CatalogItemAnalyticsDrawer
        item={analyticsItem}
        users={users}
        onClose={() => setAnalyticsItem(null)}
      />

      <ExcelSheetPreviewModal
        target={previewItem}
        onClose={() => setPreviewItem(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title={`Delete ${meta.singular}?`}
        description={`Soft-delete "${deletingItem?.title}" (${deletingItem?.id})? It will be marked isDeleted: true and isPublished: false so Drive rescans won't bring it back and the Android app hides it.`}
        confirmLabel="Soft Delete"
        loading={Boolean(deletingItem && busyId === deletingItem.id)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
