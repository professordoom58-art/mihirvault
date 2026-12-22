"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
  Upload,
  FolderPlus,
  Search,
  ChevronLeft,
  Download,
  Table2,
  Star,
  Lock,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import type {
  BlobAccessMode,
  SidebarSection,
  VaultApiResponse,
  VaultFile,
  VaultFolder,
  VaultManifest,
  ViewMode,
} from "@/lib/types";
import {
  getFileExtension,
  inspectSpreadsheetFile,
  isSupportedSpreadsheet,
  loadWorkbookFromUrl,
  triggerCsvDownloadFromWorkbook,
} from "@/lib/excel-inspector";
import {
  FinderGridIcon,
  FinderListIcon,
  MacFolderIcon,
  MacSheetFileIcon,
} from "./FinderIcons";
import { FileInspectorModal } from "./FileInspectorModal";
import { NewFolderModal } from "./NewFolderModal";
import { LockScreen } from "./LockScreen";

const SIDEBAR_ITEMS: { id: SidebarSection; label: string }[] = [
  { id: "recent", label: "Recent" },
  { id: "workbooks", label: "Workbooks" },
  { id: "pivots", label: "Pivot Tables" },
  { id: "queries", label: "Power Queries" },
  { id: "csv", label: "CSV Files" },
  { id: "folders", label: "Folders" },
  { id: "starred", label: "Starred" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface UploadTask {
  id: string;
  filename: string;
  progress: number;
  status: "inspecting" | "uploading" | "done" | "error";
  message?: string;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return data.error || fallback;
}

export function FinderShell() {
  const [locked, setLocked] = useState(false);
  const [passcodeEnabled, setPasscodeEnabled] = useState(false);
  const [storageMode, setStorageMode] = useState<"vercel-blob" | "local">("local");
  const [blobAccess, setBlobAccess] = useState<BlobAccessMode>("public");
  const [manifest, setManifest] = useState<VaultManifest | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeSection, setActiveSection] = useState<SidebarSection>("recent");
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [expandedWindow, setExpandedWindow] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [dragTargetFolderId, setDragTargetFolderId] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<VaultFile | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState(false);
  const [ownerDraft, setOwnerDraft] = useState("");
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [toast, setToast] = useState<{ text: string; type: "ok" | "err" } | null>(null);
  const [quickCsvId, setQuickCsvId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const showToast = useCallback((text: string, type: "ok" | "err" = "ok") => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  const fetchVault = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/vault", { cache: "no-store" });
      if (res.status === 401) {
        setLocked(true);
        setLoading(false);
        return;
      }
      if (!res.ok) {
        const msg = await readErrorMessage(res, "Failed to load vault");
        throw new Error(msg);
      }
      const data = (await res.json()) as VaultApiResponse;
      setLocked(false);
      setManifest(data.manifest);
      setStorageMode(data.storageMode);
      setBlobAccess(data.blobAccess);
      setPasscodeEnabled(data.passcodeEnabled);
      setOwnerDraft(data.manifest.ownerName);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not connect to storage API",
        "err"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchVault();
  }, [fetchVault]);

  const activeFolder: VaultFolder | null = useMemo(() => {
    if (!manifest || !activeFolderId) return null;
    return manifest.folders.find((f) => f.id === activeFolderId) || null;
  }, [manifest, activeFolderId]);

  const pageTitle = useMemo(() => {
    if (activeFolder) return activeFolder.name;
    return SIDEBAR_ITEMS.find((i) => i.id === activeSection)?.label || "Recent";
  }, [activeFolder, activeSection]);

  const visibleFolders = useMemo(() => {
    if (!manifest) return [];
    if (activeFolderId) return [];
    const q = searchQuery.trim().toLowerCase();
    if (activeSection === "recent" || activeSection === "folders") {
      return manifest.folders.filter((f) =>
        q ? f.name.toLowerCase().includes(q) : true
      );
    }
    return [];
  }, [manifest, activeSection, activeFolderId, searchQuery]);

  const visibleFiles = useMemo(() => {
    if (!manifest) return [];
    const q = searchQuery.trim().toLowerCase();

    let list = [...manifest.files];

    if (activeFolderId) {
      list = list.filter((f) => f.folderId === activeFolderId);
    } else {
      switch (activeSection) {
        case "workbooks":
          list = list.filter((f) => !f.features.isCsv);
          break;
        case "pivots":
          list = list.filter((f) => f.features.pivotTableCount > 0);
          break;
        case "queries":
          list = list.filter(
            (f) => f.features.hasPowerQuery || f.features.hasDataModel
          );
          break;
        case "csv":
          list = list.filter((f) => f.features.isCsv);
          break;
        case "starred":
          list = list.filter((f) => f.starred);
          break;
        case "folders":
          list = list.filter((f) => f.folderId === null);
          break;
        case "recent":
        default:
          break;
      }
    }

    if (q) {
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.features.sheets.some((s) => s.toLowerCase().includes(q))
      );
    }

    return list;
  }, [manifest, activeSection, activeFolderId, searchQuery]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], targetFolderOverride?: string | null) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const folderDestination =
        targetFolderOverride !== undefined ? targetFolderOverride : activeFolderId;

      for (const file of files) {
        const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        if (!isSupportedSpreadsheet(file.name)) {
          showToast(
            `Skipped ${file.name} — drop .xlsx, .xlsm, .xlsb, .xls, .ods, or .csv`,
            "err"
          );
          continue;
        }

        setUploads((prev) => [
          ...prev,
          { id: taskId, filename: file.name, progress: 8, status: "inspecting" },
        ]);

        try {
          // Step 1: Read-only workbook inspection (zero binary modification)
          const features = await inspectSpreadsheetFile(file);

          setUploads((prev) =>
            prev.map((u) =>
              u.id === taskId ? { ...u, status: "uploading", progress: 20 } : u
            )
          );

          let blobUrl: string | undefined;
          let blobPathname: string | undefined;

          if (storageMode === "vercel-blob") {
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
            const pathname = `workbooks/${Date.now()}_${safeName}`;
            const blob = await upload(pathname, file, {
              access: blobAccess,
              handleUploadUrl: "/api/blob/upload",
              multipart: file.size > 4 * 1024 * 1024,
              onUploadProgress: (evt) => {
                const pct = Math.max(20, Math.min(95, Math.round(evt.percentage)));
                setUploads((prev) =>
                  prev.map((u) => (u.id === taskId ? { ...u, progress: pct } : u))
                );
              },
            });
            blobUrl = blob.url;
            blobPathname = blob.pathname;
          } else {
            const form = new FormData();
            form.append("file", file);
            const res = await fetch("/api/local-upload", {
              method: "POST",
              body: form,
            });
            if (!res.ok) {
              throw new Error(await readErrorMessage(res, "Local upload failed"));
            }
            const saved = (await res.json()) as { blobPathname: string };
            blobPathname = saved.blobPathname;
          }

          // Step 2: Register metadata in manifest (server verifies blob & assigns ID)
          const regRes = await fetch("/api/vault", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "register-file",
              file: {
                name: file.name,
                originalExtension: getFileExtension(file.name) || ".xlsx",
                folderId: folderDestination,
                blobUrl,
                blobPathname,
                starred: false,
                features,
              },
            }),
          });

          if (!regRes.ok) {
            throw new Error(
              await readErrorMessage(
                regRes,
                "Uploaded file but failed to update vault manifest"
              )
            );
          }

          const regData = (await regRes.json()) as { manifest: VaultManifest };
          setManifest(regData.manifest);

          setUploads((prev) =>
            prev.map((u) =>
              u.id === taskId ? { ...u, status: "done", progress: 100 } : u
            )
          );

          const pivotNote =
            features.pivotTableCount > 0
              ? ` · ${features.pivotTableCount} Pivot${
                  features.pivotTableCount > 1 ? "s" : ""
                } preserved`
              : "";
          const pqNote = features.hasPowerQuery ? " · Power Query intact" : "";
          showToast(`Saved ${file.name}${pivotNote}${pqNote}`, "ok");

          setTimeout(() => {
            setUploads((prev) => prev.filter((u) => u.id !== taskId));
          }, 2600);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Upload failed";
          setUploads((prev) =>
            prev.map((u) =>
              u.id === taskId ? { ...u, status: "error", message: msg } : u
            )
          );
          showToast(msg, "err");
        }
      }
    },
    [activeFolderId, storageMode, blobAccess, showToast]
  );

  const handleCreateFolder = async (name: string) => {
    const res = await fetch("/api/vault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create-folder", name }),
    });
    if (!res.ok) {
      showToast(await readErrorMessage(res, "Failed to create folder"), "err");
      return;
    }
    const data = (await res.json()) as { manifest: VaultManifest };
    setManifest(data.manifest);
    showToast(`Created folder "${name}"`, "ok");
  };

  const handleDeleteFolder = async (folder: VaultFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      !window.confirm(
        `Remove folder "${folder.name}"? Files inside will stay in Recent.`
      )
    ) {
      return;
    }
    const res = await fetch(
      `/api/vault?type=folder&id=${encodeURIComponent(folder.id)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      showToast(await readErrorMessage(res, "Failed to remove folder"), "err");
      return;
    }
    const data = (await res.json()) as { manifest: VaultManifest };
    setManifest(data.manifest);
    if (activeFolderId === folder.id) setActiveFolderId(null);
    showToast(`Removed folder "${folder.name}"`, "ok");
  };

  const handleUpdateFile = async (
    id: string,
    patch: { name?: string; folderId?: string | null; starred?: boolean }
  ) => {
    const res = await fetch("/api/vault", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update-file", id, ...patch }),
    });
    if (!res.ok) {
      showToast(await readErrorMessage(res, "Failed to update file"), "err");
      return;
    }
    const data = (await res.json()) as {
      file: VaultFile;
      manifest: VaultManifest;
    };
    setManifest(data.manifest);
    if (selectedFile?.id === id) setSelectedFile(data.file);
  };

  const handleDeleteFile = async (id: string) => {
    const res = await fetch(`/api/vault?type=file&id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      showToast(await readErrorMessage(res, "Failed to delete file"), "err");
      return;
    }
    const data = (await res.json()) as { manifest: VaultManifest };
    setManifest(data.manifest);
    showToast("Deleted file", "ok");
  };

  const handleQuickCsvExport = async (file: VaultFile, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `/api/download?id=${encodeURIComponent(file.id)}`;
    if (file.features.isCsv) {
      window.location.href = url;
      return;
    }
    setQuickCsvId(file.id);
    try {
      const wb = await loadWorkbookFromUrl(`${url}&inline=1`, {
        expectedSize: file.size,
      });
      triggerCsvDownloadFromWorkbook(wb, wb.SheetNames[0], file.name);
      showToast(`Exported ${file.name} (${wb.SheetNames[0]}) as CSV`, "ok");
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "CSV export failed — open Quick Look to inspect",
        "err"
      );
    } finally {
      setQuickCsvId(null);
    }
  };

  const handleSaveOwner = async () => {
    setEditingOwner(false);
    if (
      !manifest ||
      !ownerDraft.trim() ||
      ownerDraft.trim() === manifest.ownerName
    ) {
      return;
    }
    const res = await fetch("/api/vault", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rename-owner",
        ownerName: ownerDraft.trim(),
      }),
    });
    if (!res.ok) {
      setOwnerDraft(manifest.ownerName);
      showToast(await readErrorMessage(res, "Failed to rename workspace"), "err");
      return;
    }
    const data = (await res.json()) as { manifest: VaultManifest };
    setManifest(data.manifest);
  };

  const handleLock = async () => {
    if (!passcodeEnabled) return;
    await fetch("/api/auth", { method: "DELETE" });
    setLocked(true);
  };

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes("Files")) {
      setDragActive(true);
    }
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setDragActive(false);
      setDragTargetFolderId(null);
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const targetFld = dragTargetFolderId;
    setDragTargetFolderId(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files, targetFld ?? undefined);
    }
  };

  if (locked) {
    return <LockScreen onUnlocked={fetchVault} />;
  }

  return (
    <main className="min-h-screen w-full bg-finder-backdrop flex items-center justify-center p-2 sm:p-6 md:p-10 select-none">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".xlsx,.xlsm,.xlsb,.xls,.csv,.ods"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleUploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={`relative flex flex-col md:flex-row overflow-hidden bg-finder-canvas shadow-finder transition-all duration-300 ${
          expandedWindow
            ? "w-full h-[calc(100vh-1rem)] sm:h-[calc(100vh-2rem)] rounded-[18px]"
            : "w-full max-w-[1060px] h-[86vh] min-h-[580px] max-h-[760px] rounded-[24px]"
        }`}
      >
        {/* LEFT SIDEBAR */}
        <aside className="w-full md:w-[235px] shrink-0 bg-finder-sidebar shadow-sidebarEdge flex flex-col justify-between px-6 py-6 z-10">
          <div>
            <div className="flex items-center gap-2.5 mb-8">
              <button
                type="button"
                onClick={passcodeEnabled ? handleLock : undefined}
                title={passcodeEnabled ? "Lock Vault" : "Close"}
                className="h-[13.5px] w-[13.5px] rounded-full bg-[#FF5F56] hover:brightness-95 transition"
              />
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                title="Back to Root"
                className="h-[13.5px] w-[13.5px] rounded-full bg-[#FFBD2E] hover:brightness-95 transition"
              />
              <button
                type="button"
                onClick={() => setExpandedWindow((v) => !v)}
                title={expandedWindow ? "Restore Window Size" : "Expand Window"}
                className="h-[13.5px] w-[13.5px] rounded-full bg-[#27C93F] hover:brightness-95 transition"
              />
            </div>

            <nav className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible pb-2 md:pb-0">
              {SIDEBAR_ITEMS.map((item) => {
                const isActive = activeSection === item.id && !activeFolderId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setActiveFolderId(null);
                    }}
                    className={`text-left whitespace-nowrap rounded-lg py-1.5 px-1 text-[16px] font-medium tracking-[-0.01em] transition-colors ${
                      isActive
                        ? "text-[#47B8FF]"
                        : "text-[#161618] hover:text-[#47B8FF]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex flex-col gap-2 pt-4 border-t border-black/[0.06]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#47B8FF] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#33A8F2] transition"
            >
              <Upload className="h-3.5 w-3.5" />
              Drop / Upload Sheet
            </button>
            <div className="flex items-center justify-between text-[11px] text-neutral-400 px-0.5 pt-1">
              <span>
                {storageMode === "vercel-blob"
                  ? blobAccess === "private"
                    ? "Private Cloud Sync"
                    : "Cloud Sync Active"
                  : "Local Dev Mode"}
              </span>
              {passcodeEnabled && (
                <button
                  onClick={handleLock}
                  title="Lock Vault"
                  className="inline-flex items-center gap-1 hover:text-neutral-700"
                >
                  <Lock className="h-3 w-3" />
                  Lock
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT MAIN CONTENT CANVAS */}
        <section className="flex-1 flex flex-col min-w-0 bg-finder-canvas relative">
          <header className="flex items-start justify-between px-7 sm:px-10 pt-7 pb-5 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-medium text-[#96969F] mb-0.5">
                {activeFolder ? (
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(null)}
                    className="inline-flex items-center gap-1 hover:text-[#47B8FF] transition"
                  >
                    <ChevronLeft className="h-4 w-4 -ml-1" />
                    <span>{manifest?.ownerName || "MihirVault"}</span>
                  </button>
                ) : editingOwner ? (
                  <input
                    value={ownerDraft}
                    onChange={(e) => setOwnerDraft(e.target.value)}
                    onBlur={handleSaveOwner}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveOwner();
                      if (e.key === "Escape") setEditingOwner(false);
                    }}
                    autoFocus
                    className="bg-white/80 rounded-md px-2 py-0.5 text-[14px] text-finder-ink border border-[#47B8FF] focus:outline-none"
                  />
                ) : (
                  <span
                    onDoubleClick={() => setEditingOwner(true)}
                    title="Double-click to rename workspace"
                    className="cursor-text hover:text-neutral-600 transition"
                  >
                    {manifest?.ownerName || "MihirVault"}
                  </span>
                )}
              </div>

              <h1 className="text-[34px] sm:text-[38px] leading-[1.1] font-bold tracking-[-0.03em] text-[#0D0D10] truncate">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 pt-2 shrink-0">
              {searchOpen ? (
                <div className="flex items-center rounded-xl bg-white/90 px-2.5 py-1.5 border border-black/10 shadow-sm">
                  <Search className="h-3.5 w-3.5 text-neutral-400 mr-1.5" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search sheets..."
                    autoFocus
                    className="w-28 sm:w-40 bg-transparent text-[13px] text-finder-ink focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setSearchOpen(false);
                    }}
                    className="text-neutral-400 hover:text-neutral-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  title="Search workbooks & sheet names"
                  className="p-1.5 rounded-lg text-[#7E7E86] hover:text-[#18181B] hover:bg-black/[0.04] transition"
                >
                  <Search className="h-[18px] w-[18px]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setNewFolderOpen(true)}
                title="New Folder"
                className="p-1.5 rounded-lg text-[#7E7E86] hover:text-[#18181B] hover:bg-black/[0.04] transition"
              >
                <FolderPlus className="h-[19px] w-[19px]" />
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload Excel / CSV"
                className="md:hidden p-1.5 rounded-lg text-[#47B8FF] hover:bg-black/[0.04] transition"
              >
                <Upload className="h-[19px] w-[19px]" />
              </button>

              <div className="h-4 w-[1px] bg-black/10 mx-0.5" />

              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Icon Grid View"
                className="p-1.5 rounded-lg hover:bg-black/[0.04] transition"
              >
                <FinderGridIcon active={viewMode === "grid"} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                title="List View"
                className="p-1.5 rounded-lg hover:bg-black/[0.04] transition"
              >
                <FinderListIcon active={viewMode === "list"} />
              </button>
            </div>
          </header>

          {/* Main Scrollable File & Folder Area */}
          <div className="flex-1 overflow-y-auto px-7 sm:px-10 pb-10">
            {loading ? (
              <div className="h-full flex items-center justify-center text-neutral-400 gap-2 text-[14px]">
                <Loader2 className="h-4 w-4 animate-spin text-[#47B8FF]" />
                Loading Finder...
              </div>
            ) : viewMode === "grid" ? (
              <div className="space-y-8">
                {visibleFolders.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-7 pt-2">
                    {visibleFolders.map((folder) => {
                      const count =
                        manifest?.files.filter((f) => f.folderId === folder.id)
                          .length || 0;
                      const isDropHover = dragTargetFolderId === folder.id;

                      return (
                        <div
                          key={folder.id}
                          onClick={() => setActiveFolderId(folder.id)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragTargetFolderId(folder.id);
                          }}
                          onDragLeave={() => {
                            if (dragTargetFolderId === folder.id) {
                              setDragTargetFolderId(null);
                            }
                          }}
                          className={`group relative flex flex-col items-center cursor-pointer rounded-2xl p-3 transition ${
                            isDropHover
                              ? "bg-[#47B8FF]/15 ring-2 ring-[#47B8FF]"
                              : "hover:bg-black/[0.04]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => handleDeleteFolder(folder, e)}
                            title="Delete Folder"
                            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1 rounded-md text-neutral-400 hover:text-red-500 hover:bg-white/80 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <MacFolderIcon
                            className="w-[96px] h-[78px]"
                            highlighted={isDropHover}
                          />
                          <span className="mt-2 text-[14px] font-medium text-[#161618] text-center leading-tight max-w-[130px] truncate">
                            {folder.name}
                          </span>
                          {count > 0 && (
                            <span className="text-[11px] text-neutral-400 mt-0.5">
                              {count} {count === 1 ? "file" : "files"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {visibleFiles.length > 0 && (
                  <div>
                    {visibleFolders.length > 0 && (
                      <div className="flex items-center justify-between mb-3 pt-1">
                        <span className="text-[12px] font-semibold uppercase tracking-wider text-neutral-400">
                          Workbooks &amp; CSVs
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-6">
                      {visibleFiles.map((file) => (
                        <div
                          key={file.id}
                          onClick={() => setSelectedFile(file)}
                          className="group relative flex flex-col items-center cursor-pointer rounded-2xl p-3 hover:bg-black/[0.04] transition"
                        >
                          <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                            <a
                              href={`/api/download?id=${encodeURIComponent(file.id)}`}
                              download={file.name}
                              onClick={(e) => e.stopPropagation()}
                              title={`Download Original ${file.originalExtension}`}
                              className="p-1.5 rounded-lg bg-white/95 text-[#2298E8] shadow-sm hover:bg-[#39AEFA] hover:text-white transition"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={(e) => handleQuickCsvExport(file, e)}
                              title="Quick Export as CSV"
                              className="p-1.5 rounded-lg bg-white/95 text-emerald-600 shadow-sm hover:bg-emerald-600 hover:text-white transition"
                            >
                              {quickCsvId === file.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Table2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>

                          <MacSheetFileIcon
                            extension={file.originalExtension}
                            hasPivot={file.features.pivotTableCount > 0}
                            hasQuery={file.features.hasPowerQuery}
                            className="w-[78px] h-[78px]"
                          />

                          <span
                            className="mt-2 text-[13.5px] font-medium text-[#161618] text-center leading-snug max-w-[145px] truncate"
                            title={file.name}
                          >
                            {file.name}
                          </span>

                          <div className="flex items-center gap-1.5 mt-1 flex-wrap justify-center">
                            <span className="text-[11px] text-neutral-400">
                              {formatBytes(file.size)}
                            </span>
                            {file.features.pivotTableCount > 0 && (
                              <span className="rounded-md bg-[#48BCFF]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#1286D4]">
                                Pivot
                              </span>
                            )}
                            {file.features.hasPowerQuery && (
                              <span className="rounded-md bg-violet-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                                PQ
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {visibleFolders.length === 0 && visibleFiles.length === 0 && (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-8 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-black/10 bg-white/40 py-16 px-6 text-center cursor-pointer hover:border-[#47B8FF] hover:bg-white/65 transition"
                  >
                    <Upload className="h-8 w-8 text-[#47B8FF] mb-3" />
                    <p className="text-[15px] font-semibold text-finder-ink">
                      Drop your .xlsx or .csv files here
                    </p>
                    <p className="text-[13px] text-finder-muted mt-1 max-w-[360px]">
                      Pivot tables, Power Query pipelines, slicers, and macros are
                      stored byte-for-byte intact and ready to pull from any PC.
                    </p>
                  </div>
                )}

                {visibleFolders.length > 0 && visibleFiles.length === 0 && (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-6 flex items-center justify-between rounded-2xl border border-dashed border-black/10 bg-white/45 px-5 py-3.5 cursor-pointer hover:border-[#47B8FF] hover:bg-white/75 transition"
                  >
                    <div className="flex items-center gap-3">
                      <Upload className="h-4 w-4 text-[#47B8FF] shrink-0" />
                      <span className="text-[13px] text-neutral-600">
                        Drag &amp; drop{" "}
                        <strong className="text-finder-ink">
                          .xlsx / .xlsm / .csv
                        </strong>{" "}
                        anywhere (or onto a blue folder) — Pivot Tables &amp; Power
                        Queries stay 100% intact.
                      </span>
                    </div>
                    <span className="hidden sm:inline text-[12px] font-semibold text-[#2298E8] shrink-0 ml-3">
                      Browse PC
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/75 border border-black/[0.06] overflow-hidden">
                <table className="w-full text-left text-[13px] border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-[11.5px] font-semibold text-neutral-400 uppercase tracking-wider">
                      <th className="py-2.5 pl-4 pr-3">Name</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">
                        Excel Features
                      </th>
                      <th className="py-2.5 px-3 hidden md:table-cell">Size</th>
                      <th className="py-2.5 px-3 hidden md:table-cell">Date</th>
                      <th className="py-2.5 pl-3 pr-4 text-right">Download</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFolders.map((folder) => (
                      <tr
                        key={folder.id}
                        onClick={() => setActiveFolderId(folder.id)}
                        className="border-b border-black/[0.04] hover:bg-[#47B8FF]/[0.08] cursor-pointer transition"
                      >
                        <td className="py-2.5 pl-4 pr-3 font-medium text-finder-ink flex items-center gap-2.5">
                          <MacFolderIcon className="w-6 h-5 shrink-0" />
                          <span>{folder.name}</span>
                        </td>
                        <td className="py-2.5 px-3 text-neutral-400 hidden sm:table-cell">
                          Folder
                        </td>
                        <td className="py-2.5 px-3 text-neutral-400 hidden md:table-cell">
                          —
                        </td>
                        <td className="py-2.5 px-3 text-neutral-400 hidden md:table-cell">
                          {formatShortDate(folder.createdAt)}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right text-neutral-400 text-[12px]">
                          Open
                        </td>
                      </tr>
                    ))}

                    {visibleFiles.map((file) => (
                      <tr
                        key={file.id}
                        onClick={() => setSelectedFile(file)}
                        className="border-b border-black/[0.04] hover:bg-[#47B8FF]/[0.08] cursor-pointer transition"
                      >
                        <td className="py-2.5 pl-4 pr-3 font-medium text-finder-ink">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MacSheetFileIcon
                              extension={file.originalExtension}
                              hasPivot={file.features.pivotTableCount > 0}
                              hasQuery={file.features.hasPowerQuery}
                              className="w-7 h-7 shrink-0"
                            />
                            <span className="truncate max-w-[200px] sm:max-w-[260px]">
                              {file.name}
                            </span>
                            {file.starred && (
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 hidden sm:table-cell">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[11px] text-neutral-600">
                              {file.features.sheets.length}{" "}
                              {file.features.sheets.length === 1
                                ? "sheet"
                                : "sheets"}
                            </span>
                            {file.features.pivotTableCount > 0 && (
                              <span className="rounded bg-[#48BCFF]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#1286D4]">
                                {file.features.pivotTableCount} Pivot
                              </span>
                            )}
                            {file.features.hasPowerQuery && (
                              <span className="rounded bg-violet-500/12 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">
                                Power Query
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-neutral-500 tabular-nums hidden md:table-cell">
                          {formatBytes(file.size)}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-500 hidden md:table-cell">
                          {formatShortDate(file.uploadedAt)}
                        </td>
                        <td
                          className="py-2.5 pl-3 pr-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={`/api/download?id=${encodeURIComponent(file.id)}`}
                              download={file.name}
                              className="rounded-lg bg-[#39AEFA] px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-[#239BE8] transition"
                            >
                              {file.originalExtension
                                .replace(".", "")
                                .toUpperCase()}
                            </a>
                            {!file.features.isCsv && (
                              <button
                                type="button"
                                onClick={(e) => handleQuickCsvExport(file, e)}
                                className="rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-semibold text-neutral-700 border border-black/10 hover:bg-neutral-50 transition"
                              >
                                {quickCsvId === file.id ? "..." : "CSV"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}

                    {visibleFolders.length === 0 && visibleFiles.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-14 text-center text-neutral-400 text-[13.5px]"
                        >
                          No files here yet. Drop an .xlsx or .csv file to upload.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Active Upload Progress Floating Pill */}
          {uploads.length > 0 && (
            <div className="absolute bottom-5 right-5 z-30 w-[300px] space-y-2">
              {uploads.map((u) => (
                <div
                  key={u.id}
                  className="rounded-2xl bg-white/95 backdrop-blur-md p-3.5 shadow-sheet border border-black/10"
                >
                  <div className="flex items-center justify-between text-[12.5px] font-medium text-finder-ink mb-1.5">
                    <span className="truncate max-w-[200px]">{u.filename}</span>
                    <span className="text-neutral-400 tabular-nums">
                      {u.status === "inspecting"
                        ? "Scanning..."
                        : u.status === "error"
                        ? "Error"
                        : `${u.progress}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        u.status === "error"
                          ? "bg-red-500"
                          : u.status === "done"
                          ? "bg-emerald-500"
                          : "bg-[#47B8FF]"
                      }`}
                      style={{ width: `${u.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Toast Notification */}
          {toast && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full bg-[#18181B]/95 px-4 py-2 text-[12.5px] font-medium text-white shadow-lg">
              {toast.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-[#48BCFF] shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {/* Full-Window Drag-and-Drop Overlay */}
          {dragActive && (
            <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-[18px] border-2 border-dashed border-[#47B8FF] bg-[#EAEAEF]/90 backdrop-blur-[4px]">
              <MacFolderIcon className="w-[104px] h-[84px] mb-3" highlighted />
              <p className="text-[20px] font-bold text-finder-ink tracking-tight">
                Drop into{" "}
                {dragTargetFolderId
                  ? manifest?.folders.find((f) => f.id === dragTargetFolderId)
                      ?.name
                  : activeFolder
                  ? activeFolder.name
                  : "MihirVault"}
              </p>
              <p className="text-[13.5px] text-neutral-500 mt-1">
                Original .xlsx binary preserved — Pivot Tables &amp; Power Queries
                stay untouched
              </p>
            </div>
          )}
        </section>
      </div>

      <FileInspectorModal
        file={selectedFile}
        folders={manifest?.folders || []}
        onClose={() => setSelectedFile(null)}
        onUpdateFile={handleUpdateFile}
        onDeleteFile={handleDeleteFile}
      />

      <NewFolderModal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        onCreate={handleCreateFolder}
      />
    </main>
  );
}
