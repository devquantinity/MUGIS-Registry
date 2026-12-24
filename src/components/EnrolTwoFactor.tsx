"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorText, type TwoFactorSetup } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useRequired } from "@/lib/useRequired";
import AuthFrame, { FormError, Spinner } from "@/components/AuthFrame";
import OtpInput from "@/components/OtpInput";
import AuthenticatorAppsDialog from "@/components/AuthenticatorAppsDialog";
import ScanAuthenticator from "@/components/ScanAuthenticator";

const emptyCode = () => Array.from({ length: 6 }, () => "");

/**
 * Mandatory TOTP enrolment. Shown instead of the app while the account has
 * not set up an authenticator (the backend refuses every registry route
 * until it has).
 */
export default function EnrolTwoFactor() {
  const { user, finishEnrolment, signOut } = useSession();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [code, setCode] = useState<string[]>(emptyCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appsOpen, setAppsOpen] = useState(false);
  const started = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const { tried, check } = useRequired();

  // Exactly once: each /2fa/setup call replaces the stored secret, so a
  // second call (React's dev double-effect) would leave the QR on screen
  // out of step with the server.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api.setup2fa()
      .then(setSetup)
      .catch((e) => setError(errorText(e)));
  }, []);

  async function confirm(digits = code) {
    if (busy || !setup || !check(digits.every((d) => d !== ""), form.current)) return;
    setBusy(true); setError(null);
    try {
      await api.enable2fa(digits.join(""));
      await finishEnrolment();
    } catch (e) {
      setError(errorText(e));
      setCode(emptyCode());
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <form ref={form} onSubmit={(e) => { e.preventDefault(); confirm(); }} className="mg-pop">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Set up two-factor authentication</h1>
        <p className="mt-1 text-sm text-soot/80">
          Every registry account needs an authenticator app on your phone. It shows a
          6-digit code that changes every 30 seconds; you enter it each time you sign in.
          Setting it up takes about a minute.
        </p>

        <ol className="mt-5 grid grid-cols-1 gap-4 text-sm text-ink">
          <li>
            <span className="font-semibold">1. Install an authenticator app</span> such as Google
            Authenticator or Microsoft Authenticator.
            <button type="button" onClick={() => setAppsOpen(true)}
              className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-forest-600 hover:underline touch:py-2">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" />
              </svg>
              Get an authenticator app (App Store / Google Play)
            </button>
          </li>
          <li>
            <span className="font-semibold">2. Add this account</span> in the app: tap <span className="font-medium">+</span>,
            then scan this code.
            <ScanAuthenticator setup={setup} />
          </li>
          <li>
            <span className="font-semibold">3. Enter the 6-digit code</span> the app now shows for MUGIS Registry.
            <div className="mt-3">
              <OtpInput code={code} onCode={setCode} disabled={busy || !setup} invalid={tried} onComplete={(d) => confirm(d)} />
            </div>
          </li>
        </ol>

        <p className="mt-4 rounded-xl bg-cream px-3.5 py-2.5 text-[13px] leading-snug text-soot/85">
          You scan only once. Next time you sign in, open the app and type the current code
          for MUGIS Registry. Keep the app on your phone — if you lose it, an administrator
          has to reset your two-factor setup before you can sign in again.
        </p>

        <FormError>{error}</FormError>

        <button type="submit" disabled={busy || !setup} aria-disabled={code.some((d) => d === "") || undefined} className="btn-primary mt-6 w-full !py-2.5">
          {busy ? <><Spinner /> Confirming…</> : <>Confirm &amp; continue <span aria-hidden>→</span></>}
        </button>

        <p className="mt-4 text-center text-[13px] text-soot/72">
          Signed in as {user?.email}.{" "}
          <button type="button" onClick={() => signOut()} className="font-medium underline underline-offset-2 hover:text-ink touch:px-1 touch:py-3">
            Sign out
          </button>
        </p>
      </form>
      <AuthenticatorAppsDialog open={appsOpen} onClose={() => setAppsOpen(false)} />
    </AuthFrame>
  );
}
