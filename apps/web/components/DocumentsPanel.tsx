"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type DocumentItem } from "@/lib/api";
import {
  IconAlert,
  IconButton,
  IconFile,
  IconLayers,
  IconMore,
  IconTrash,
  IconUpload,
  IconX,
  Progress,
  useConfirm,
} from "./ui";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
const ACCEPT_EXT = ACCEPT.split(",");

function isAccepted(file: File) {
  const name = file.name.toLowerCase();
  return ACCEPT_EXT.some((ext) => name.endsWith(ext));
}

function filesFrom(dt: DataTransfer | null) {
  return Array.from(dt?.files ?? []).filter(isAccepted);
}

function hasFiles(e: DragEvent | React.DragEvent) {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const STAGE_TEXT: Record<string, string> = {
  reading: "Reading",
  indexing: "Indexing",
  finishing: "Finishing",
};

interface Pending {
  key: string;
  name: string;
  progress: number;
}

interface Props {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  documents: DocumentItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onChange: () => void;
}

export function DocumentsPanel({ open, onOpen, onClose, documents, selected, onToggle, onChange }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const versionInput = useRef<HTMLInputElement>(null);
  const [versionTarget, setVersionTarget] = useState<DocumentItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [windowDrag, setWindowDrag] = useState(false);
  const [zoneDrag, setZoneDrag] = useState(false);
  const [rowDragId, setRowDragId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [dialog, confirm] = useConfirm();
  const dragCount = useRef(0);
  const uploadFilesRef = useRef<(files: FileList | File[]) => Promise<void>>(async () => undefined);

  async function send(file: File, documentId?: string) {
    const key = `${file.name}-${Date.now()}-${Math.random()}`;
    setPending((p) => [...p, { key, name: file.name, progress: 0 }]);
    try {
      await api.upload(file, documentId, (progress) => setPending((p) => p.map((x) => (x.key === key ? { ...x, progress } : x))));
    } finally {
      setPending((p) => p.filter((x) => x.key !== key));
      onChange();
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files).filter(isAccepted);
    if (!list.length) {
      setError("Use PDF, DOCX, TXT, MD or CSV files.");
      return;
    }
    setError(null);
    onOpen();
    try {
      for (const file of list) {
        const base = file.name.replace(/\.[^.]+$/, "").toLowerCase();
        const existing = documents.find((d) => d.name.toLowerCase() === base);
        const asVersion =
          existing &&
          (await confirm({
            title: `"${existing.name}" already exists`,
            body: (
              <>
                Dropped onto the library. Upload as a <b className="text-ink">new version</b> of this document, or keep both.
              </>
            ),
            confirm: "Upload as new version",
            cancel: "Keep both",
          }));
        await send(file, asVersion ? existing.id : undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    }
  }
  uploadFilesRef.current = uploadFiles;

  async function uploadVersion(file: File, target: DocumentItem) {
    setError(null);
    onOpen();
    try {
      await send(file, target.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    }
  }

  async function onVersionPicked(file: File) {
    if (!versionTarget) return;
    await uploadVersion(file, versionTarget);
    setVersionTarget(null);
  }

  async function remove(doc: DocumentItem) {
    const ok = await confirm({
      title: `Delete "${doc.name}"?`,
      body: "This permanently removes the document, all its versions, and any answers that were based on it. This can't be undone.",
      confirm: "Delete document",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteDocument(doc.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
    onChange();
  }

  useEffect(() => {
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCount.current += 1;
      setWindowDrag(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragCount.current = Math.max(0, dragCount.current - 1);
      if (dragCount.current === 0) setWindowDrag(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCount.current = 0;
      setWindowDrag(false);
      setZoneDrag(false);
      setRowDragId(null);
      const files = filesFrom(e.dataTransfer);
      if (files.length) void uploadFilesRef.current(files);
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setMenuId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const ready = documents.filter((d) => d.activeVersion !== null).length;
  const showDropHint = windowDrag && !open;

  return (
    <>
      {dialog}
      {showDropHint && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-6">
          <div className="flex w-full max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-brand bg-surface px-8 py-14 text-center">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-active text-brand">
              <IconUpload className="h-6 w-6" />
            </span>
            <p className="text-lg font-medium text-ink">Drop files to add documents</p>
            <p className="mt-1 text-sm text-muted">PDF, DOCX, TXT, MD, CSV</p>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div className="absolute inset-0 animate-fade-in bg-ink/30" onClick={onClose} />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="docs-title"
            className="panel relative flex max-h-[min(80vh,720px)] w-full max-w-lg animate-pop flex-col overflow-hidden rounded-3xl"
            onDragOver={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              if (rowDragId) return;
              setZoneDrag(false);
              const files = filesFrom(e.dataTransfer);
              if (files.length) void uploadFiles(files);
            }}
          >
            <header className="flex items-start justify-between gap-3 px-5 pt-5">
              <div>
                <h2 id="docs-title" className="text-lg font-medium tracking-tight text-ink">
                  Documents
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  {selected.size ? (
                    <>
                      Answering from <span className="font-medium text-brand">{selected.size} selected</span>
                    </>
                  ) : ready ? (
                    `Answering from all ${ready} ready document${ready === 1 ? "" : "s"}`
                  ) : (
                    "Drop a file here or browse"
                  )}
                </p>
              </div>
              <IconButton label="Close documents" onClick={onClose}>
                <IconX />
              </IconButton>
            </header>

            <div className="px-5 pt-4">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  if (!hasFiles(e)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setZoneDrag(true);
                }}
                onDragLeave={() => setZoneDrag(false)}
                onDrop={(e) => {
                  if (!hasFiles(e)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setZoneDrag(false);
                  const files = filesFrom(e.dataTransfer);
                  if (files.length) void uploadFiles(files);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl border border-dashed px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                  zoneDrag || windowDrag ? "border-brand bg-active" : "border-line hover:bg-hover"
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hover text-ink">
                  <IconUpload className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{zoneDrag || windowDrag ? "Drop to upload" : "Upload or drop files"}</span>
                  <span className="block text-xs text-muted">PDF, DOCX, TXT, MD, CSV</span>
                </span>
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPT}
                className="hidden"
                data-testid="file-input"
                onChange={(e) => {
                  if (e.target.files?.length) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={versionInput}
                type="file"
                accept={ACCEPT}
                className="hidden"
                data-testid="version-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onVersionPicked(f);
                  e.target.value = "";
                }}
              />
              {error && (
                <p role="alert" className="mt-3 flex animate-fade-in items-start gap-2 text-xs text-danger">
                  <IconAlert className="mt-px h-3.5 w-3.5 shrink-0" />
                  {error}
                </p>
              )}
            </div>

            <ul className="flex-1 overflow-y-auto px-3 py-3">
              {pending.map((p) => (
                <li key={p.key} className="flex h-12 items-center gap-3 px-2">
                  <IconFile className="h-5 w-5 shrink-0 text-subtle" />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{p.name}</span>
                  <span className="w-12 text-right text-xs tabular-nums text-muted">{Math.round(p.progress * 100)}%</span>
                  <div className="w-20">
                    <Progress value={p.progress} />
                  </div>
                </li>
              ))}
              {documents.length === 0 && pending.length === 0 && (
                <li className="px-2 py-8 text-center text-sm text-muted">No documents yet. Drop a file to add one.</li>
              )}
              {documents.map((d) => (
                <DocumentRow
                  key={d.id}
                  doc={d}
                  selected={selected.has(d.id)}
                  dropHover={rowDragId === d.id}
                  menuOpen={menuId === d.id}
                  onToggle={() => onToggle(d.id)}
                  onMenu={() => setMenuId(d.id)}
                  onCloseMenu={() => setMenuId(null)}
                  onNewVersion={() => {
                    setMenuId(null);
                    setVersionTarget(d);
                    versionInput.current?.click();
                  }}
                  onDelete={() => {
                    setMenuId(null);
                    void remove(d);
                  }}
                  onDragOver={() => setRowDragId(d.id)}
                  onDragLeave={() => setRowDragId((id) => (id === d.id ? null : id))}
                  onDropFiles={(files) => {
                    setRowDragId(null);
                    const file = files[0];
                    if (file) void uploadVersion(file, d);
                  }}
                />
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}

function fileTone(filename: string) {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  if (ext === "pdf") return "text-danger";
  if (ext === "docx") return "text-brand";
  return "text-ok";
}

function DocumentRow({
  doc: d,
  selected,
  dropHover,
  menuOpen,
  onToggle,
  onMenu,
  onCloseMenu,
  onNewVersion,
  onDelete,
  onDragOver,
  onDragLeave,
  onDropFiles,
}: {
  doc: DocumentItem;
  selected: boolean;
  dropHover: boolean;
  menuOpen: boolean;
  onToggle: () => void;
  onMenu: () => void;
  onCloseMenu: () => void;
  onNewVersion: () => void;
  onDelete: () => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDropFiles: (files: File[]) => void;
}) {
  const usable = d.activeVersion !== null;
  const processing = d.status === "processing";
  const btnWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnWrapRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      onCloseMenu();
    };
    const id = window.setTimeout(() => document.addEventListener("mousedown", onDoc), 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("mousedown", onDoc);
    };
  }, [menuOpen, onCloseMenu]);

  const status = processing
    ? `${STAGE_TEXT[d.stage ?? ""] ?? "Reading"} ${Math.round((d.progress ?? 0) * 100)}%`
    : d.status === "failed"
      ? "Failed"
      : dropHover
        ? "Drop to update"
        : null;

  return (
    <li
      className={`group flex h-12 items-center gap-3 rounded-xl px-2 ${
        dropHover ? "bg-active ring-1 ring-brand/40" : selected ? "bg-active" : "hover:bg-hover"
      }`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        onDragOver();
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        onDropFiles(filesFrom(e.dataTransfer));
      }}
    >
      <button
        type="button"
        disabled={!usable}
        onClick={onToggle}
        title={usable ? (selected ? "Stop using only this document" : "Answer only from this document") : "Not ready yet"}
        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-not-allowed"
      >
        <IconFile className={`h-5 w-5 shrink-0 ${fileTone(d.filename)}`} />
        <span
          className="min-w-0 flex-1 truncate text-sm text-ink"
          title={`${d.filename} · ${formatSize(d.sizeBytes)}${d.pageCount ? ` · ${d.pageCount} pages` : ""} · v${d.version}`}
        >
          {d.name}
        </span>
      </button>
      {d.warnings.length > 0 && !dropHover && (
        <span title={d.warnings.join("\n")} className="text-warn">
          <IconAlert className="h-3.5 w-3.5" />
        </span>
      )}
      {status && (
        <span className={`hidden shrink-0 text-xs sm:block ${d.status === "failed" ? "text-danger" : "text-subtle"}`}>{status}</span>
      )}
      <label className="relative inline-flex cursor-pointer items-center" title={usable ? "Only answer from selected documents" : "Not ready yet"}>
        <input
          type="checkbox"
          className="peer sr-only"
          disabled={!usable}
          checked={selected}
          onChange={onToggle}
          aria-label={`Use only ${d.name}`}
        />
        <span className="h-5 w-9 rounded-full bg-line transition peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/50 peer-disabled:opacity-40" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition peer-checked:translate-x-4" />
      </label>
      <div className="relative" ref={btnWrapRef}>
        <IconButton
          label="Document actions"
          className="h-8 w-8"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (menuOpen) {
              onCloseMenu();
              return;
            }
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const menuH = 96;
            const top = r.bottom + 6 + menuH > window.innerHeight ? r.top - menuH - 6 : r.bottom + 6;
            setMenuPos({ top, right: Math.max(8, window.innerWidth - r.right) });
            onMenu();
          }}
        >
          <IconMore />
        </IconButton>
        {menuOpen &&
          menuPos &&
          createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="panel fixed z-[80] w-48 rounded-xl py-1 shadow-lg"
              style={{ top: menuPos.top, right: menuPos.right }}
            >
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-hover disabled:opacity-40"
                disabled={processing}
                onClick={onNewVersion}
              >
                <IconLayers className="h-3.5 w-3.5" /> New version
              </button>
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger hover:bg-red-50"
                onClick={onDelete}
              >
                <IconTrash className="h-3.5 w-3.5" /> Delete
              </button>
            </div>,
            document.body,
          )}
      </div>
    </li>
  );
}
