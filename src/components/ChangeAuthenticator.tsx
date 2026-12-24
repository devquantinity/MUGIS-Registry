"use client";

import { useRef, useState } from "react";
import { api, ApiError, errorText, type TwoFactorRebind } from "@/lib/api";
import { useRequired } from "@/lib/useRequired";
import { Modal } from "@/components/ui";
import { FormError, Spinner } from "@/components/AuthFrame";
import OtpInput from "@/components/OtpInput";
import ScanAuthenticator from "@/components/ScanAuthenticator";
import AuthenticatorAppsDialog from "@/components/AuthenticatorAppsDialog";

const emptyCode = () => Array.from({ length: 6 }, () => "");

/**
 * Move two-factor authentication to a new authenticator app or phone.
 * Step 1 proves the current authenticator; step 2 scans the new one and
 * proves it with a code. The current authenticator keeps working until
 * step 2 succeeds, so closing half-way changes nothing.
 */
export default function ChangeAuthenticator({ open, onClose, onDone }: {
  open: boolean; onClose: () => void; onDone: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Change authenticator">
      {/* Remounted on every open, so a cancelled change starts over. */}
      {open && <Flow onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function Flow({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [rebind, setRebind] = useState<TwoFactorRebind | null>(null);
  const [code, setCode] = useState<string[]>(emptyCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appsOpen, setAppsOpen] = useState(false);
  const step = rebind ? 2 : 1;
  const form = useRef<HTMLFormElement>(null);
  const { tried, check } = useRequired();

  async function submit(digits = code) {
    if (busy || !check(digits.every((d) => d !== ""), form.current)) return;
    setBusy(true); setError(null);
    try {
      if (!rebind) {
        setRebind(await api.startRebind2fa(digits.join("")));
      } else {
        await api.confirmRebind2fa(rebind.rebind_token, digits.join(""));
        onDone();
        return;
      }
      setCode(emptyCode());
    } catch (e) {
      // Took too long, or the binding changed elsewhere: start from step 1.
      if (e instanceof ApiError && e.reason === "2fa_rebind_expired") setRebind(null);
      setError(errorText(e));
      setCode(emptyCode());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); submit(); }} className="grid grid-cols-1 gap-3 text-sm text-ink">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-soot/60">Step {step} of 2</p>

      {step === 1 ? (
        <div>
          <p className="font-semibold">Confirm your current authenticator</p>
          <p className="mt-1 text-soot/80">
            Enter the 6-digit code your current authenticator app shows for MUGIS Registry.
          </p>
          <div className="mt-3">
            <OtpInput key="current" code={code} onCode={setCode} disabled={busy} invalid={tried} onComplete={(d) => submit(d)} />
          </div>
        </div>
      ) : (
        <div>
          <p className="font-semibold">Scan with your new authenticator</p>
          <p className="mt-1 text-soot/80">
            In the new app (or on the new phone), tap <span className="font-medium">+</span> and scan this code.
          </p>
          <button type="button" onClick={() => setAppsOpen(true)}
            className="mt-1 text-[13px] font-semibold text-forest-600 hover:underline touch:py-2">
            Need an authenticator app?
          </button>
          <ScanAuthenticator setup={rebind} />
          <p className="mt-4 font-semibold">Enter the code from the new app</p>
          <div className="mt-2">
            <OtpInput key="new" code={code} onCode={setCode} disabled={busy} invalid={tried} onComplete={(d) => submit(d)} />
          </div>
          <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-[13px] leading-snug text-soot/85">
            Your current authenticator keeps working until you confirm. Afterwards only the new one
            works, and you are signed out on every other device. You can then remove the old MUGIS
            Registry entry from the old app.
          </p>
        </div>
      )}

      <FormError>{error}</FormError>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} aria-disabled={code.some((d) => d === "") || undefined} className="btn-primary whitespace-nowrap">
          {busy ? <><Spinner /> Checking…</> : step === 1 ? "Continue" : "Confirm new authenticator"}
        </button>
        <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
      </div>
      <AuthenticatorAppsDialog open={appsOpen} onClose={() => setAppsOpen(false)} />
    </form>
  );
}
