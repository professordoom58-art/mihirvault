"use client";

import React, { useState, useEffect, useRef } from "react";
import { MacFolderIcon } from "./FinderIcons";

interface NewFolderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export function NewFolderModal({ open, onClose, onCreate }: NewFolderModalProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onCreate(name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[3px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-[20px] bg-[#F6F6F8] p-6 shadow-sheet border border-black/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center text-center mb-4">
          <MacFolderIcon className="w-[72px] h-[58px] mb-2" />
          <h3 className="text-[17px] font-semibold text-finder-ink tracking-tight">
            New Folder
          </h3>
          <p className="text-[12.5px] text-finder-muted mt-0.5">
            Organize pivot workbooks, Power Queries, and exports
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Monthly Stock Reconciliation"
            maxLength={60}
            className="w-full rounded-xl bg-white px-3.5 py-2.5 text-[14px] text-finder-ink placeholder:text-neutral-400 border border-black/10 focus:border-[#48BCFF] focus:outline-none focus:ring-2 focus:ring-[#48BCFF]/25"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-[13px] font-medium text-neutral-600 hover:bg-black/5 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="rounded-xl bg-[#39AEFA] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#2A9BE8] disabled:opacity-50 transition"
            >
              {saving ? "Creating..." : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
