"use client";

/**
 * Asks for a fresh authenticator code, then saves a file. For files that name
 * patients: each download needs its own code, which the server checks.
 */

import React, { useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { useRequired } from "@/lib/useRequired";
import { Modal } from "@/components/ui";
import OtpInput from "@/components/OtpInput";

const EMPTY = () => Array<string>(6).fill("");

/** Saves a file the browser holds. */
export function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function CodeDownloadDialog({ open, children, fetchFile, onClose, onDone, onFailed }: {
  open: boolean;
  /** What is about to be downloaded. */
  children: React.ReactNode;
  fetchFile: (code: string) => Promise<{ blob: Blob; filename: string }>;
  onClose: () => void;
  onDone: (filename: string) => void;
  onFailed?: (error: unknown) => void;
}) {
  const [code, setCode] = useState<string[]>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);
  const { tried, check, reset } = useRequired();

  useEffect(() => { if (open) { setCode(EMPTY()); setError(null); sent.current = false; reset(); } }, [open, reset]);

  async function go(digits: string[], from?: Element) {
    if (busy || sent.current || !check(digits.every((d) => d !== ""), from)) return;
    sent.current = true;
    setBusy(true);
    setError(null);
    try {
      const { blob, filename } = await fetchFile(digits.join(""));
      saveFile(blob, filename);
      onDone(filename);
    } catch (e) {
      setError(errorText(e));
      setCode(EMPTY());
      sent.current = false;
      onFailed?.(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={() => { if (!busy) onClose(); }} title="Confirm with your authenticator">
      <p className="text-sm leading-relaxed text-soot">{children}</p>
      <div className="mt-4">
        <OtpInput code={code} onCode={setCode} disabled={busy} invalid={tried} onComplete={(d) => go(d)} />
      </div>
      {error && <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700" role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary" disabled={busy}>Cancel</button>
        <button type="button" onClick={(e) => go(code, e.currentTarget)} className="btn-primary" disabled={busy} aria-disabled={code.some((d) => d === "") || undefined}>
          {busy ? "Preparing…" : "Download"}
        </button>
      </div>
    </Modal>
  );
}
