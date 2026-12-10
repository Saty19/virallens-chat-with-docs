"use client";

import { useRef, useState } from "react";
import { api, type DocumentItem } from "@/lib/api";
import { Chip, Dot, IconAlert, IconButton, IconLayers, IconTrash, IconUpload, IconX, Progress, useConfirm } from "./ui";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const STAGE_TEXT: Record<string, string> = {
  reading: "Reading the file",
  indexing: "Indexing passages",
  finishing: "Almost done",
};

interface Pending {
  key: string;
  name: string;
  progress: number;
}

interface Props {
  documents: DocumentItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onChange: () => void;
  onClose?: () => void;
  /** Opaque glass, for when the panel floats over the chat on small screens. */
  solid?: boolean;
}

export function DocumentsPanel({ documents, selected, onToggle, onChange, onClose, solid }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const versionInput = useRef<HTMLInputElement>(null);
  const [versionTarget, setVersionTarget] = useState<DocumentItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [dialog, confirm] = useConfirm();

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
    setError(null);
    try {
      for (const file of Array.from(files)) {
        // Same name as an existing document? Ask whether this is a new version of it.
        const base = file.name.replace(/\.[^.]+$/, "").toLowerCase();
        const existing = documents.find((d) => d.name.toLowerCase() === base);
        const asVersion =
          existing &&
          (await confirm({
            title: `"${existing.name}" already exists`,
            body: (
              <>
                Is this a <b className="text-white">new version</b> of it? New answers will use the new version, and older answers that cite
                v{existing.version} get flagged. Or keep both as separate documents.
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

  async function uploadVersion(file: File) {
    if (!versionTarget) return;
    setError(null);
    try {
      await send(file, versionTarget.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setVersionTarget(null);
    }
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

  const ready = documents.filter((d) => d.activeVersion !== null).length;

  return (
    <aside className={`${solid ? "glass-strong" : "glass"} flex h-full flex-col overflow-hidden rounded-2xl`}>
      {dialog}
      <div className="flex items-start justify-between gap-2 px-5 pt-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Your documents</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {selected.size ? (
              <>
                Answering from <span className="text-aqua-300">{selected.size} selected</span>
              </>
            ) : ready ? (
              `Answering from all ${ready} ready document${ready === 1 ? "" : "s"}`
            ) : (
              "Nothing uploaded yet"
            )}
          </p>
        </div>
        {onClose && (
          <IconButton label="Close documents" onClick={onClose} className="lg:hidden">
            <IconX />
          </IconButton>
        )}
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void uploadFiles(e.dataTransfer.files);
          }}
          className={`group w-full rounded-xl border border-dashed px-4 py-5 text-center transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-300/70 ${
            dragging
              ? "scale-[1.02] border-aqua-300 bg-aqua-400/10"
              : "border-white/20 bg-white/[0.02] hover:border-indigo-300/60 hover:bg-white/[0.05]"
          }`}
        >
          <span className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/30 to-cyan-400/30 text-white transition group-hover:-translate-y-0.5">
            <IconUpload />
          </span>
          <span className="block text-sm font-medium text-white">Upload files</span>
          <span className="mt-0.5 block text-xs text-slate-400">or drop them here · PDF, DOCX, TXT, MD, CSV</span>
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
            if (f) void uploadVersion(f);
            e.target.value = "";
          }}
        />
        {error && (
          <p
            role="alert"
            className="mt-3 flex animate-fade-in items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <IconAlert className="mt-px h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}
      </div>

      <ul className="flex-1 space-y-2.5 overflow-y-auto px-4 pb-4">
        {pending.map((p) => (
          <li key={p.key} className="animate-fade-up rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-medium text-white">{p.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">{Math.round(p.progress * 100)}%</span>
            </div>
            <p className="mb-2 mt-0.5 text-xs text-slate-400">{p.progress < 1 ? "Uploading…" : "Uploaded, starting to read…"}</p>
            <Progress value={p.progress} />
          </li>
        ))}
        {documents.length === 0 && pending.length === 0 && (
          <li className="px-2 py-8 text-center text-sm text-slate-400">
            No documents yet.
            <br />
            <span className="text-xs text-slate-500">Upload one to start asking questions.</span>
          </li>
        )}
        {documents.map((d) => (
          <DocumentCard
            key={d.id}
            doc={d}
            selected={selected.has(d.id)}
            onToggle={() => onToggle(d.id)}
            onNewVersion={() => {
              setVersionTarget(d);
              versionInput.current?.click();
            }}
            onDelete={() => void remove(d)}
          />
        ))}
      </ul>
    </aside>
  );
}

function FileBadge({ filename }: { filename: string }) {
  const ext = (filename.split(".").pop() ?? "").toUpperCase();
  const color =
    ext === "PDF"
      ? "from-rose-500/40 to-orange-400/30"
      : ext === "DOCX"
        ? "from-sky-500/40 to-indigo-400/30"
        : "from-emerald-500/35 to-teal-400/25";
  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${color} text-[9px] font-bold tracking-wide text-white`}
    >
      {ext.slice(0, 4)}
    </span>
  );
}

function DocumentCard({
  doc: d,
  selected,
  onToggle,
  onNewVersion,
  onDelete,
}: {
  doc: DocumentItem;
  selected: boolean;
  onToggle: () => void;
  onNewVersion: () => void;
  onDelete: () => void;
}) {
  const usable = d.activeVersion !== null;
  const processing = d.status === "processing";
  return (
    <li
      className={`group animate-fade-up rounded-xl border p-3.5 transition duration-200 ${
        selected ? "border-aqua-300/50 bg-aqua-400/[0.07]" : "border-white/10 bg-white/[0.035] hover:border-white/20 hover:bg-white/[0.06]"
      }`}
    >
      <div className="flex items-start gap-3">
        <FileBadge filename={d.filename} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white" title={d.filename}>
            {d.name}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            v{d.version} · {formatSize(d.sizeBytes)}
            {d.pageCount ? ` · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        <label
          className="relative mt-0.5 inline-flex cursor-pointer items-center"
          title={usable ? "Only answer from selected documents" : "Not ready yet"}
        >
          <input
            type="checkbox"
            className="peer sr-only"
            disabled={!usable}
            checked={selected}
            onChange={onToggle}
            aria-label={`Use only ${d.name}`}
          />
          <span className="h-5 w-9 rounded-full border border-white/15 bg-white/10 transition peer-checked:border-aqua-300/60 peer-checked:bg-aqua-400/40 peer-focus-visible:ring-2 peer-focus-visible:ring-aqua-300/70 peer-disabled:opacity-40" />
          <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {processing ? (
          <Chip tone="indigo">
            <Dot tone="indigo" pulse /> Processing v{d.version}
          </Chip>
        ) : d.status === "failed" ? (
          <Chip tone="rose">
            <Dot tone="rose" /> v{d.version} failed
          </Chip>
        ) : (
          <Chip tone="green">
            <Dot tone="green" /> Ready · {d.chunkCount} passage{d.chunkCount === 1 ? "" : "s"}
          </Chip>
        )}
        {(processing || d.status === "failed") && d.activeVersion !== null && (
          <Chip tone="amber" title="New questions are answered from the last good version until this one is ready.">
            Using v{d.activeVersion} for now
          </Chip>
        )}
        {d.warnings.length > 0 && (
          <Chip tone="amber" title={d.warnings.join("\n")}>
            <IconAlert className="h-3 w-3" /> Suspicious text
          </Chip>
        )}
      </div>

      {processing && (
        <div className="mt-3 animate-fade-in">
          <div className="mb-1.5 flex justify-between text-[11px] text-slate-400">
            <span>{STAGE_TEXT[d.stage ?? ""] ?? "Getting started"}…</span>
            <span className="tabular-nums">{Math.round((d.progress ?? 0) * 100)}%</span>
          </div>
          <Progress value={d.progress ?? 0} />
        </div>
      )}
      {d.status === "failed" && d.error && <p className="mt-2 text-xs text-rose-200/90">{d.error}</p>}
      {d.warnings.map((w) => (
        <p
          key={w}
          className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.07] px-2.5 py-1.5 text-[11px] leading-snug text-amber-100/90"
        >
          {w}
        </p>
      ))}

      <div className="mt-3 flex items-center gap-1 border-t border-white/[0.07] pt-2.5">
        <button
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-300 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent"
          disabled={processing}
          onClick={onNewVersion}
        >
          <IconLayers className="h-3.5 w-3.5" /> Upload new version
        </button>
        <button
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-rose-300/90 transition hover:bg-rose-500/10 hover:text-rose-200"
          onClick={onDelete}
        >
          <IconTrash className="h-3.5 w-3.5" /> Delete
        </button>
      </div>
    </li>
  );
}
