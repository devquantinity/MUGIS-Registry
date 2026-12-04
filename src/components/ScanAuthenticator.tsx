"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { TwoFactorSetup } from "@/lib/api";
import { Spinner } from "@/components/AuthFrame";

/**
 * The "add this account to your authenticator" block: a QR code drawn in the
 * browser (the secret never leaves for a third-party QR service), an
 * open-in-app button on phones, and the key to type in by hand. Used by
 * first-time enrolment and by changing authenticator.
 */
export default function ScanAuthenticator({ setup }: { setup: TwoFactorSetup | null }) {
  const [qr, setQr] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    setQr(null);
    if (setup) QRCode.toDataURL(setup.otpauth_uri, { margin: 1, width: 220 }).then((u) => { if (live) setQr(u); });
    return () => { live = false; };
  }, [setup]);

  function copySecret() {
    if (!setup) return;
    navigator.clipboard?.writeText(setup.secret)
      .then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); })
      .catch(() => setShowSecret(true));
  }

  return (
    <>
      {/* A phone cannot scan its own screen: the otpauth link opens the
          authenticator app on it (iOS Passwords, Google or Microsoft
          Authenticator) with the account filled in. */}
      {setup && (
        <div className="mt-3 hidden touch:block">
          <a href={setup.otpauth_uri} className="btn-secondary w-full">Open in authenticator app</a>
          <p className="mt-1.5 text-[13px] text-soot/72">Authenticator on this phone? Tap the button. On another device? Scan the code.</p>
        </div>
      )}
      <div className="mt-3 flex items-center justify-center rounded-2xl border border-ink/[0.06] bg-white p-3">
        {qr
          // A data: URL generated in the browser; next/image adds nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={qr} alt="QR code for your authenticator app" width={220} height={220} className="h-auto w-full max-w-[220px]" />
          : <div className="flex aspect-square w-full max-w-[220px] items-center justify-center text-soot/60"><Spinner /></div>}
      </div>
      {setup && (
        <button type="button" onClick={() => setShowSecret((v) => !v)} className="mt-2 text-[13px] font-medium text-forest-600 hover:underline touch:mt-1 touch:py-3">
          {showSecret ? "Hide the key" : "Can't scan? Enter a key instead"}
        </button>
      )}
      {setup && showSecret && (
        <div className="mt-1 flex items-center gap-2 rounded-lg bg-cream py-1 pl-3 pr-1">
          <p className="min-w-0 flex-1 break-all py-1 font-mono text-[13px] tracking-wider text-ink">{setup.secret}</p>
          <button type="button" onClick={copySecret} className="shrink-0 rounded-md px-2.5 py-1.5 text-[13px] font-semibold text-forest-600 hover:bg-forest-50 touch:min-h-[44px]">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
    </>
  );
}
