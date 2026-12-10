"use client";

import { useRef, useState } from "react";
import { api, type DocumentItem } from "@/lib/api";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface Props {
  documents: DocumentItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onChange: () => void;
}

export function DocumentsPanel({ documents, selected, onToggle, onChange }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const versionInput = useRef<HTMLInputElement>(null);
  const [versionTarget, setVersionTarget] = useState<DocumentItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  async function uploadFiles(files: FileList | File[]) {
    setError(null);
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        // Same name as an existing document? Ask whether this is a new version of it.
        const base = file.name.replace(/\.[^.]+$/, "").toLowerCase();
        const existing = documents.find((d) => d.name.toLowerCase() === base);
        const asVersion =
          existing &&
          window.confirm(`"${existing.name}" already exists.\n\nOK = upload as a new version (the old one stops being used)\nCancel = keep both as separate documents`);
        await api.upload(file, asVersion ? existing.id : undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      onChange();
    }
  }

  async function uploadVersion(file: File) {
    if (!versionTarget) return;
    setError(null);
    try {
      await api.upload(file, versionTarget.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setVersionTarget(null);
      onChange();
    }
  }

  async function remove(doc: DocumentItem) {
    if (!window.confirm(`Delete "${doc.name}"?\n\nThis permanently removes the document, all its versions and any answers that were based on it.`)) return;
    try {
      await api.deleteDocument(doc.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
    onChange();
  }

  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-white">
      <div className="border-b border-slate-200 p-4">
        <h2 className="text-sm font-semibold">Your documents</h2>
        <p className="text-xs text-slate-500">
          {selected.size ? `Answering from ${selected.size} selected` : "Answering from all ready documents"}
        </p>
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
          className={`w-full rounded-lg border-2 border-dashed px-3 py-5 text-center text-sm transition ${
            dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50"
          }`}
        >
          <span className="font-medium text-indigo-600">{busy ? "Uploading…" : "Upload files"}</span>
          <span className="block text-xs text-slate-500">or drop them here · PDF, DOCX, TXT, MD, CSV</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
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
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadVersion(f);
            e.target.value = "";
          }}
        />
        {error && <p className="mt-2 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
      </div>

      <ul className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
        {documents.length === 0 && <li className="text-sm text-slate-400">No documents yet.</li>}
        {documents.map((d) => {
          const usable = d.activeVersion !== null;
          return (
            <li key={d.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={!usable}
                  checked={selected.has(d.id)}
                  onChange={() => onToggle(d.id)}
                  title="Only answer from selected documents"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={d.filename}>
                    {d.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    v{d.version} · {formatSize(d.sizeBytes)}
                    {d.pageCount ? ` · ${d.pageCount} pages` : ""}
                  </p>
                  <StatusBadge doc={d} />
                  {d.warnings.map((w) => (
                    <p key={w} className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                      ⚠ {w}
                    </p>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex gap-3 text-xs">
                <button
                  className="text-indigo-600 hover:underline disabled:text-slate-300"
                  disabled={d.status === "processing"}
                  onClick={() => {
                    setVersionTarget(d);
                    versionInput.current?.click();
                  }}
                >
                  Upload new version
                </button>
                <button className="text-red-600 hover:underline" onClick={() => void remove(d)}>
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function StatusBadge({ doc }: { doc: DocumentItem }) {
  if (doc.status === "processing")
    return (
      <p className="mt-1 text-xs text-indigo-600">
        Processing v{doc.version}…{doc.activeVersion ? ` (answers still use v${doc.activeVersion})` : ""}
      </p>
    );
  if (doc.status === "failed")
    return (
      <p className="mt-1 text-xs text-red-600">
        v{doc.version} failed: {doc.error}
        {doc.activeVersion ? ` Answers still use v${doc.activeVersion}.` : ""}
      </p>
    );
  return <p className="mt-1 text-xs text-emerald-600">Ready · {doc.chunkCount} passages indexed</p>;
}
