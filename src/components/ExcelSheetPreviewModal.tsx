import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { downloadDriveWorkbookBuffer, DriveAuthError } from '../services/driveService';
import type { ContentCatalogItem, ExamCourseCatalogItem } from '../types/memorizer';
import { isSafeHttpUrl } from '../utils/firestore';

interface ExcelSheetPreviewModalProps {
  target: ContentCatalogItem | ExamCourseCatalogItem | null;
  onClose: () => void;
}

export function ExcelSheetPreviewModal({ target, onClose }: ExcelSheetPreviewModalProps) {
  const { driveAccessToken, clearDriveToken } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState<string>('');
  const [sheetData, setSheetData] = useState<Record<string, unknown>[]>([]);
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [workbookBuffer, setWorkbookBuffer] = useState<ArrayBuffer | null>(null);

  const title = target ? ((target as any).title || (target as any).courseId || '') : '';
  const sourceUrl = target ? target.sourceUrl : '';
  const driveFileId = target ? (target as any).driveFileId : undefined;

  useEffect(() => {
    if (!target || !sourceUrl.trim()) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      setSheetNames([]);
      setSheetData([]);
      setActiveSheet('');
      setFilterQuery('');

      try {
        const buffer = await downloadDriveWorkbookBuffer(
          driveFileId || sourceUrl,
          undefined,
          driveAccessToken
        );
        if (cancelled) return;
        setWorkbookBuffer(buffer);

        const workbook = XLSX.read(buffer, { type: 'array' });
        const names = workbook.SheetNames || [];
        if (names.length === 0) {
          throw new Error('Workbook contains no sheets.');
        }
        setSheetNames(names);
        const firstSheet = names[0];
        setActiveSheet(firstSheet);

        const ws = workbook.Sheets[firstSheet];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        setSheetData(rows);
      } catch (err) {
        if (!cancelled) {
          if (err instanceof DriveAuthError) {
            clearDriveToken();
          }
          setError(err instanceof Error ? err.message : 'Failed to parse workbook.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [target, sourceUrl, driveFileId, driveAccessToken, clearDriveToken]);

  const handleSelectSheet = (sheetName: string) => {
    if (!workbookBuffer) return;
    setActiveSheet(sheetName);
    setFilterQuery('');
    try {
      const workbook = XLSX.read(workbookBuffer, { type: 'array' });
      const ws = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
      setSheetData(rows);
    } catch (err) {
      showToast('Error switching sheet', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDownloadCopyXlsx = () => {
    if (!workbookBuffer) return;
    try {
      const blob = new Blob([workbookBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'exported_data'}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Excel workbook downloaded', 'success');
    } catch {
      showToast('Download failed', 'error');
    }
  };

  if (!target) return null;

  const columns = sheetData.length > 0 ? Object.keys(sheetData[0]) : [];
  const filteredRows = sheetData.filter((row) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return Object.values(row).some((val) =>
      String(val ?? '')
        .toLowerCase()
        .includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600">
              <FileSpreadsheet className="h-4 w-4" />
              <span>Excel Spreadsheet Preview</span>
            </div>
            <h3 className="mt-1 truncate font-display text-base font-semibold text-slate-900">
              {title}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
              {sourceUrl || 'Local or Drive source'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {sourceUrl.trim() && isSafeHttpUrl(sourceUrl) && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
              >
                Open in Drive
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {workbookBuffer && (
              <button
                type="button"
                onClick={handleDownloadCopyXlsx}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .xlsx
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Sheet Tabs & Search Bar */}
        {!loading && !error && sheetNames.length > 0 && (
          <div className="flex flex-col gap-3 border-b border-slate-200 bg-white px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto">
              <span className="mr-1 text-xs font-medium text-slate-500">Sheets:</span>
              {sheetNames.map((name) => {
                const active = activeSheet === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleSelectSheet(name)}
                    className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>

            <div className="relative sm:max-w-xs w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Search table rows..."
                className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Main Content Area: Excel Grid Table */}
        <div className="flex-1 overflow-auto bg-slate-50/50 p-6">
          {error && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold text-amber-950">Unable to preview spreadsheet</p>
                  <p className="mt-1">{error}</p>
                  <p className="mt-1.5 text-amber-800">
                    Ensure the file is shared as <strong>Anyone with the link can view</strong> in Google Drive or reconnect Google Drive.
                  </p>
                </div>
              </div>
            </div>
          )}

          {loading && (
            <div className="space-y-3 py-12 text-center">
              <RefreshCw className="mx-auto h-8 w-8 animate-spin text-indigo-600" />
              <p className="text-xs font-medium text-slate-600">Downloading &amp; parsing workbook...</p>
            </div>
          )}

          {!loading && !error && sheetData.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
              This sheet is empty or contains no tabular rows.
            </div>
          )}

          {!loading && !error && sheetData.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-sans text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 text-slate-700 font-semibold">
                      <th className="w-12 border-r border-slate-300 px-3 py-2.5 text-center font-mono text-[11px] text-slate-400 bg-slate-200/70">
                        #
                      </th>
                      {columns.map((col) => (
                        <th
                          key={col}
                          className="border-r border-slate-200 px-4 py-2.5 font-mono text-[11px] text-slate-800 whitespace-nowrap bg-slate-100"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRows.map((row, idx) => (
                      <tr
                        key={idx}
                        className={`transition-colors hover:bg-indigo-50/40 ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'
                        }`}
                      >
                        <td className="border-r border-slate-200 px-3 py-2 text-center font-mono text-[11px] text-slate-400 bg-slate-100/60 tabular-nums">
                          {idx + 1}
                        </td>
                        {columns.map((col) => {
                          const val = row[col];
                          const strVal = val !== undefined && val !== null ? String(val) : '';
                          return (
                            <td
                              key={col}
                              className="border-r border-slate-200 px-4 py-2 text-slate-800 max-w-xs truncate"
                              title={strVal}
                            >
                              {strVal}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-6 py-3 text-xs text-slate-500">
          <p className="font-mono tabular-nums">
            Showing {filteredRows.length} of {sheetData.length} row(s) {activeSheet ? `(${activeSheet})` : ''}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-4 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
