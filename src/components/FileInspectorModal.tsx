"use client";

import React, { useEffect, useState } from "react";
import type * as XLSX from "xlsx";
import {
  Download,
  FileSpreadsheet,
  Table2,
  X,
  Star,
  Trash2,
  FolderInput,
  Check,
  Copy,
  ShieldCheck,
  Database,
  Layers,
  Loader2,
  Pencil,
} from "lucide-react";
import type { VaultFile, VaultFolder } from "@/lib/types";
import {
  extractSheetPreview,
  loadWorkbookFromUrl,
  MAX_BROWSER_PARSE_BYTES,
  triggerCsvDownloadFromWorkbook,
  type SheetPreviewData,
} from "@/lib/excel-inspector";

interface FileInspectorModalProps {
  file: VaultFile | null;
  folders: VaultFolder[];
  onClose: () => void;
  onUpdateFile: (
    id: string,
    patch: { name?: string; folderId?: string | null; starred?: boolean }
  ) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileInspectorModal({
  file,
  folders,
  onClose,
  onUpdateFile,
  onDeleteFile,
}: FileInspectorModalProps) {
  const [previewWb, setPreviewWb] = useState<XLSX.WorkBook | null>(null);
  const [fullWb, setFullWb] = useState<XLSX.WorkBook | null>(null);
  const [preview, setPreview] = useState<SheetPreviewData | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setPreviewWb(null);
    setFullWb(null);
    setPreview(null);
    setPreviewError("");
    setConfirmDelete(false);
    setRenaming(false);
    if (file) {
      setDraftName(file.name);
      setSelectedSheet(file.features.sheets[0] || "");
    }
  }, [file]);

  if (!file) return null;

  const downloadUrl = `/api/download?id=${encodeURIComponent(file.id)}`;
  const tooLargeForBrowserParse =
    !file.features.isCsv && file.size > MAX_BROWSER_PARSE_BYTES;

  const handleLoadPreview = async (sheetOverride?: string) => {
    setLoadingPreview(true);
    setPreviewError("");
    try {
      const loaded =
        previewWb ||
        (await loadWorkbookFromUrl(`${downloadUrl}&inline=1`, {
          expectedSize: file.size,
          previewRowLimit: 102,
        }));
      if (!previewWb) setPreviewWb(loaded);
      const targetSheet = sheetOverride || selectedSheet || loaded.SheetNames[0];
      setSelectedSheet(targetSheet);
      const data = extractSheetPreview(loaded, targetSheet, 100);
      setPreview(data);
    } catch (err) {
      setPreviewError(
        err instanceof Error
          ? err.message
          : "Could not render preview. You can still download the original intact file."
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleExportCsv = async () => {
    if (file.features.isCsv) {
      window.location.href = downloadUrl;
      return;
    }
    setExportingCsv(true);
    setPreviewError("");
    try {
      const loaded =
        fullWb ||
        (await loadWorkbookFromUrl(`${downloadUrl}&inline=1`, {
          expectedSize: file.size,
        }));
      if (!fullWb) setFullWb(loaded);
      const targetSheet =
        selectedSheet && loaded.SheetNames.includes(selectedSheet)
          ? selectedSheet
          : loaded.SheetNames[0];
      triggerCsvDownloadFromWorkbook(loaded, targetSheet, file.name);
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "CSV export failed for this file."
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleCopyLink = async () => {
    const fullUrl = `${window.location.origin}${downloadUrl}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setPreviewError(
        "Clipboard copy is blocked in this browser context. Right-click the Download button to copy the link."
      );
    }
  };

  const handleSaveRename = async () => {
    if (!draftName.trim() || draftName.trim() === file.name) {
      setRenaming(false);
      return;
    }
    await onUpdateFile(file.id, { name: draftName.trim() });
    setRenaming(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[3px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[820px] max-h-[88vh] flex flex-col rounded-[22px] bg-[#F5F5F7] shadow-sheet border border-black/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top macOS Quick Look Titlebar */}
        <div className="flex items-center justify-between px-6 py-4 bg-white/80 border-b border-black/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#48BCFF]/15 text-[#2298E8] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              {renaming ? (
                <div className="flex items-center gap-2">
                  <input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveRename();
                      if (e.key === "Escape") setRenaming(false);
                    }}
                    autoFocus
                    className="rounded-lg bg-white px-2.5 py-1 text-[15px] font-semibold text-finder-ink border border-[#48BCFF] focus:outline-none"
                  />
                  <button
                    onClick={handleSaveRename}
                    className="rounded-lg bg-[#39AEFA] px-2.5 py-1 text-[12px] font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-bold text-finder-ink truncate">
                    {file.name}
                  </h2>
                  <button
                    onClick={() => setRenaming(true)}
                    title="Rename file"
                    className="text-neutral-400 hover:text-neutral-700 transition"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <p className="text-[12px] text-finder-muted">
                {formatBytes(file.size)} · Uploaded{" "}
                {new Date(file.uploadedAt).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onUpdateFile(file.id, { starred: !file.starred })}
              title={file.starred ? "Remove Star" : "Star Workbook"}
              className={`p-2 rounded-lg transition ${
                file.starred
                  ? "text-amber-500 bg-amber-500/10"
                  : "text-neutral-400 hover:bg-black/5 hover:text-neutral-700"
              }`}
            >
              <Star className={`h-4 w-4 ${file.starred ? "fill-amber-400" : ""}`} />
            </button>
            <button
              onClick={handleCopyLink}
              title="Copy direct download URL"
              className="p-2 rounded-lg text-neutral-500 hover:bg-black/5 hover:text-neutral-800 transition"
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-neutral-500 hover:bg-black/5 hover:text-neutral-800 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Integrity & Excel Automation Badges */}
          <div className="rounded-2xl bg-white p-4 border border-black/[0.06] space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 px-3 py-1 text-[12px] font-semibold">
                <ShieldCheck className="h-3.5 w-3.5" />
                100% Bit-for-Bit Original Preserved
              </span>
              {file.features.pivotTableCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#48BCFF]/15 text-[#1486D4] px-3 py-1 text-[12px] font-semibold">
                  <Layers className="h-3.5 w-3.5" />
                  {file.features.pivotTableCount} Pivot{" "}
                  {file.features.pivotTableCount === 1 ? "Table" : "Tables"} Intact
                </span>
              )}
              {file.features.hasPowerQuery && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 text-violet-700 px-3 py-1 text-[12px] font-semibold">
                  <Database className="h-3.5 w-3.5" />
                  Power Query / External Data Detected
                </span>
              )}
              {file.features.hasDataModel && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 text-indigo-700 px-3 py-1 text-[12px] font-semibold">
                  Power Pivot Data Model
                </span>
              )}
              {file.features.hasMacros && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 text-amber-800 px-3 py-1 text-[12px] font-semibold">
                  VBA Macros Preserved
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-neutral-500 leading-relaxed">
              Stored as raw unmodified binary. Downloading the original{" "}
              <span className="font-semibold text-neutral-700">
                {file.originalExtension}
              </span>{" "}
              on another PC keeps all Pivot Tables, Slicers, Power Query M-scripts,
              and formatting completely untouched.
            </p>
          </div>

          {/* Primary Download & CSV Export Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={downloadUrl}
              download={file.name}
              className="flex items-center justify-center gap-2.5 rounded-2xl bg-[#39AEFA] px-5 py-3.5 text-[14px] font-semibold text-white shadow-sm hover:bg-[#239BE8] transition"
            >
              <Download className="h-4 w-4" />
              Download Original ({file.originalExtension.toUpperCase()})
            </a>

            <button
              onClick={handleExportCsv}
              disabled={exportingCsv || tooLargeForBrowserParse}
              title={
                tooLargeForBrowserParse
                  ? "Files over 25 MB are downloaded in original format to avoid freezing the browser"
                  : "Export selected sheet to UTF-8 CSV"
              }
              className="flex items-center justify-center gap-2.5 rounded-2xl bg-white px-5 py-3.5 text-[14px] font-semibold text-finder-ink border border-black/10 hover:bg-neutral-50 disabled:opacity-50 transition"
            >
              {exportingCsv ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#39AEFA]" />
              ) : (
                <Table2 className="h-4 w-4 text-emerald-600" />
              )}
              {file.features.isCsv
                ? "Download CSV"
                : tooLargeForBrowserParse
                ? "CSV Disabled (>25 MB)"
                : `Export "${selectedSheet || "Sheet"}" as .CSV`}
            </button>
          </div>

          {/* Sheet Selector + Move Folder Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 border border-black/[0.06]">
            <div className="flex items-center gap-2.5">
              <span className="text-[12.5px] font-medium text-neutral-500">
                Worksheet:
              </span>
              <select
                value={selectedSheet}
                onChange={(e) => {
                  setSelectedSheet(e.target.value);
                  if (previewWb) {
                    setPreview(extractSheetPreview(previewWb, e.target.value, 100));
                  }
                }}
                className="rounded-lg bg-[#F4F4F6] px-3 py-1.5 text-[13px] font-medium text-finder-ink border border-black/10 focus:outline-none focus:border-[#48BCFF]"
              >
                {file.features.sheets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <button
                onClick={() => handleLoadPreview(selectedSheet)}
                disabled={loadingPreview || tooLargeForBrowserParse}
                className="rounded-lg bg-[#48BCFF]/15 px-3 py-1.5 text-[12.5px] font-semibold text-[#1286D4] hover:bg-[#48BCFF]/25 transition disabled:opacity-50"
              >
                {loadingPreview
                  ? "Reading..."
                  : tooLargeForBrowserParse
                  ? "Preview >25 MB Off"
                  : preview
                  ? "Refresh Preview"
                  : "Quick Look Data"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <FolderInput className="h-4 w-4 text-neutral-400" />
              <select
                value={file.folderId || ""}
                onChange={(e) =>
                  onUpdateFile(file.id, {
                    folderId: e.target.value === "" ? null : e.target.value,
                  })
                }
                className="rounded-lg bg-[#F4F4F6] px-2.5 py-1.5 text-[12.5px] font-medium text-finder-ink border border-black/10 focus:outline-none"
              >
                <option value="">No Folder (Root)</option>
                {folders.map((fld) => (
                  <option key={fld.id} value={fld.id}>
                    {fld.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {tooLargeForBrowserParse && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-[12.5px] text-amber-800">
              This workbook is {formatBytes(file.size)} (over 25 MB). Browser
              preview and client-side CSV conversion are disabled to keep your
              tab fast — use <strong>Download Original</strong> to stream the
              complete file directly.
            </div>
          )}

          {previewError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-700">
              {previewError}
            </div>
          )}

          {/* Read-Only Table Preview */}
          {preview && (
            <div className="rounded-2xl bg-white border border-black/[0.08] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-[#FAFAFC] border-b border-black/[0.06] text-[12px] text-neutral-500">
                <span>
                  Previewing{" "}
                  <strong className="text-finder-ink">{preview.activeSheet}</strong>{" "}
                  ({preview.truncated ? "showing first 100 rows" : `${preview.totalRows.toLocaleString()} rows`})
                </span>
                <span>Read-only snapshot</span>
              </div>
              <div className="max-h-[300px] overflow-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead className="sticky top-0 bg-[#F4F4F7] text-neutral-700">
                    <tr>
                      <th className="px-2.5 py-2 border-b border-r border-black/[0.06] text-neutral-400 font-medium w-10 text-center">
                        #
                      </th>
                      {preview.headers.map((h, idx) => (
                        <th
                          key={idx}
                          className="px-3 py-2 border-b border-r border-black/[0.06] font-semibold whitespace-nowrap"
                        >
                          {h || `Col ${idx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="even:bg-[#FAFAFC] hover:bg-[#48BCFF]/[0.07]">
                        <td className="px-2.5 py-1.5 border-b border-r border-black/[0.04] text-neutral-400 text-center tabular-nums">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3 py-1.5 border-b border-r border-black/[0.04] text-neutral-700 whitespace-nowrap max-w-[260px] truncate"
                            title={cell}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Delete Bar */}
        <div className="flex items-center justify-between px-6 py-3 bg-white/75 border-t border-black/[0.06]">
          <span className="text-[11.5px] text-neutral-400">
            Stored via{" "}
            {file.storageType === "vercel-blob"
              ? "Vercel Blob Cloud"
              : "Local Dev Vault"}
          </span>

          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-red-600 font-medium">
                Delete permanently?
              </span>
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-2.5 py-1 text-[12px] text-neutral-600 hover:bg-black/5"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await onDeleteFile(file.id);
                  onClose();
                }}
                className="rounded-lg bg-red-500 px-3 py-1 text-[12px] font-semibold text-white hover:bg-red-600"
              >
                Delete
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-neutral-500 hover:text-red-600 hover:bg-red-50 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete File
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
