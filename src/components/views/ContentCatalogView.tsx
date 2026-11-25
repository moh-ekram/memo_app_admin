import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteContentCatalogItem,
  saveContentCatalogItem,
  toggleContentCatalogPublished,
} from '../../services/memorizerService';
import type { ContentCatalogItem, ContentCatalogType } from '../../types/memorizer';
import { isSafeHttpUrl, sanitizeDocId } from '../../utils/firestore';
import { ConfirmDialog } from '../ConfirmDialog';
import { StatusBadge } from '../StatusBadge';

const CATALOG_TABS: { id: ContentCatalogType; label: string; singular: string }[] = [
  { id: 'course', label: 'Courses', singular: 'Course' },
  { id: 'qb', label: 'Question Bank', singular: 'Question Bank' },
  { id: 'book', label: 'Books', singular: 'Book' },
  { id: 'article', label: 'Articles', singular: 'Article' },
];

const SUGGESTED_CATEGORIES = ['BCS', 'Bank', 'GRE', 'IELTS', 'Editorial', 'General'];

interface ContentCatalogViewProps {
  loading: boolean;
  items: ContentCatalogItem[];
  catalogError: string | null;
  onItemsChange: (next: ContentCatalogItem[]) => void;
  onCatalogVersionBumped: (nextVersion: number | null) => void;
  onRetryLoad: () => void;
}

export function ContentCatalogView({
  loading,
  items,
  catalogError,
  onItemsChange,
  onCatalogVersionBumped,
  onRetryLoad,
}: ContentCatalogViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ContentCatalogType>('course');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<ContentCatalogItem | null>(null);

  const [form, setForm] = useState<Omit<ContentCatalogItem, 'updatedAt' | 'updatedBy'>>({
    id: '',
    type: 'course',
    title: '',
    subtitle: '',
    category: '',
    sourceUrl: '',
    isPublished: true,
    sortOrder: 1,
  });

  const countsByType = useMemo(() => {
    const map: Record<ContentCatalogType, number> = {
      course: 0,
      qb: 0,
      book: 0,
      article: 0,
    };
    items.forEach((item) => {
      map[item.type] += 1;
    });
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (item.type !== activeTab) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, searchQuery]);

  const currentTabMeta = CATALOG_TABS.find((t) => t.id === activeTab) ?? CATALOG_TABS[0];

  const openAddModal = () => {
    const nextOrder = countsByType[activeTab] + 1;
    setEditingId(null);
    setForm({
      id: `${activeTab}_${Date.now().toString(36)}`,
      type: activeTab,
      title: '',
      subtitle: '',
      category: '',
      sourceUrl: '',
      isPublished: true,
      sortOrder: nextOrder,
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
      sortOrder: item.sortOrder,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !user?.uid) return;

    const sanitized = sanitizeDocId(form.id);
    if (!sanitized) {
      showToast('Item ID is required', 'error');
      return;
    }
    if (!form.title.trim()) {
      showToast('Title is required', 'error');
      return;
    }
    if (form.sourceUrl.trim() && !isSafeHttpUrl(form.sourceUrl)) {
      showToast('Invalid URL', 'error', 'Source URL must begin with https:// or http://');
      return;
    }

    setSaving(true);
    try {
      const { id, nextVersion } = await saveContentCatalogItem(form, user.email, user.uid);
      const nextItem: ContentCatalogItem = {
        ...form,
        id,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        category: form.category.trim(),
        sourceUrl: form.sourceUrl.trim(),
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
      setActiveTab(form.type);
      showToast(
        exists ? 'Catalog item updated' : 'Catalog item published',
        'success',
        nextVersion ? `Catalog synced to v${nextVersion}` : undefined
      );
      setModalOpen(false);
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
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
        nextPublished ? 'Item published to app' : 'Item hidden from app',
        'success',
        nextVersion ? `${item.title} · v${nextVersion}` : item.title
      );
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || !user?.uid) return;
    setBusyId(deletingItem.id);
    try {
      const nextVersion = await deleteContentCatalogItem(deletingItem.id, user.uid);
      onItemsChange(items.filter((it) => it.id !== deletingItem.id));
      onCatalogVersionBumped(nextVersion);
      showToast('Catalog item deleted', 'success', deletingItem.title);
      setDeletingItem(null);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Inline Firestore Rule Guidance if contentCatalog fails */}
      {catalogError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="font-display text-sm font-semibold">
                Firestore Rules Setup Needed for <span className="font-mono">contentCatalog</span>
              </h3>
              <p className="text-xs leading-relaxed text-amber-900">
                {catalogError} Ensure your Firestore rules include:
              </p>
              <pre className="overflow-x-auto rounded-lg border border-amber-200 bg-white p-3 font-mono text-[11px] text-slate-800">
{`match /contentCatalog/{itemId} {
  allow read: if request.auth != null;
  allow write: if isAdmin();
}`}
              </pre>
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-[34px] rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Retry Loading Catalog
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs + Search + Add CTA */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {CATALOG_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label} ({countsByType[tab.id]})
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${currentTabMeta.label.toLowerCase()}...`}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Add {currentTabMeta.singular}
            </button>
          </div>
        </div>
      </div>

      {/* Catalog Items Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-sm font-medium text-slate-800">
            No {currentTabMeta.label.toLowerCase()} in catalog yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Publish Google Sheets, Drive files, Docs, or article links here so learners see them
            automatically in the Android app.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add First {currentTabMeta.singular}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredItems.map((item) => {
            const isBusy = busyId === item.id;
            const validUrl = item.sourceUrl.trim() && isSafeHttpUrl(item.sourceUrl);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-semibold text-slate-900">
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="mt-0.5 truncate text-xs text-slate-500">{item.subtitle}</p>
                      )}
                    </div>
                    <StatusBadge
                      tone={item.isPublished ? 'published' : 'archive'}
                      label={item.isPublished ? 'Published' : 'Hidden'}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    {item.category && (
                      <>
                        <span className="font-medium text-slate-700">{item.category}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono text-[11px] text-slate-500">ID: {item.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Order #{item.sortOrder}</span>
                  </div>

                  {item.sourceUrl && (
                    <p className="mt-2 truncate font-mono text-[11px] text-slate-400">
                      {item.sourceUrl}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  <div>
                    {validUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        Open Source
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">No source URL</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTogglePublished(item)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {item.isPublished ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide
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
                      onClick={() => openEditModal(item)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      aria-label={`Edit ${item.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeletingItem(item)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${item.title}`}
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

      {/* Add/Edit Catalog Item Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingId ? 'Edit Content Item' : `Add ${currentTabMeta.singular}`}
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
                <div>
                  <label className="block text-xs font-medium text-slate-700">Type</label>
                  <select
                    value={form.type}
                    onChange={(e) =>
                      setForm({ ...form, type: e.target.value as ContentCatalogType })
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {CATALOG_TABS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.singular}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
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
                <label className="block text-xs font-medium text-slate-700">Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. High-Frequency GRE Vocabulary 800"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Subtitle</label>
                  <input
                    type="text"
                    value={form.subtitle}
                    onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                    placeholder="25 Units · Bangla Meanings"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Category</label>
                  <input
                    type="text"
                    list="catalog-categories-list"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="BCS, Bank, GRE, IELTS, Editorial..."
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <datalist id="catalog-categories-list">
                    {SUGGESTED_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Source URL (Google Sheet / Drive File / Doc / Article)
                </label>
                <input
                  type="url"
                  required
                  value={form.sourceUrl}
                  onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Published (visible in Android app)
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
                disabled={saving}
                className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save & Publish'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingItem)}
        title="Delete catalog item?"
        description={`Remove "${deletingItem?.title}" (${deletingItem?.id}) from contentCatalog?`}
        confirmLabel="Delete Item"
        loading={Boolean(deletingItem && busyId === deletingItem.id)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
