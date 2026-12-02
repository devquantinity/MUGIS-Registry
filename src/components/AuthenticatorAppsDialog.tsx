"use client";

import { Modal } from "@/components/ui";

type Store = { label: "App Store" | "Google Play"; href: string };
type AuthApp = { name: string; stores: Store[]; addSteps: string };

/**
 * The two authenticator apps we point users to, with where to scan in each.
 * Microsoft hides the scanner behind an account type, which tripped up
 * testers, so its steps name it.
 */
const APPS: AuthApp[] = [
  {
    name: "Google Authenticator",
    stores: [
      { label: "App Store", href: "https://apps.apple.com/us/app/google-authenticator/id388497605" },
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2" },
    ],
    addSteps: "Open the app, tap +, then Scan a QR code.",
  },
  {
    name: "Microsoft Authenticator",
    stores: [
      { label: "App Store", href: "https://apps.apple.com/us/app/microsoft-authenticator/id983156458" },
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.azure.authenticator&hl=en" },
    ],
    addSteps: "Open the app, tap +, choose Other account (Google, Facebook, etc.), then scan.",
  },
];

function StoreIcon({ store }: { store: Store["label"] }) {
  return store === "App Store" ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.41 1.2-2.47-.03-.01-2.3-.88-2.32-3.5ZM14.2 6.13c.6-.74 1.01-1.75.9-2.77-.87.04-1.93.58-2.55 1.31-.56.65-1.05 1.69-.92 2.69.97.07 1.96-.49 2.57-1.23Z" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M4.2 2.3a1.5 1.5 0 0 0-.7 1.3v16.8c0 .55.28 1.03.7 1.3L13.9 12 4.2 2.3Zm10.8 10.8 2.6 2.6-11 6.3 8.4-8.9Zm3.9-4.2 2.6 1.5c1 .57 1 2.03 0 2.6l-2.7 1.55L15.9 12l3-3.1ZM6.6 1.9l11 6.3L15 10.9 6.6 1.9Z" />
    </svg>
  );
}

/**
 * Where to download an authenticator app, and how to add the account in it.
 * Opened from the 2FA setup screen.
 */
export default function AuthenticatorAppsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Get an authenticator app">
      <p className="text-sm text-soot/85">
        Install one of these free apps on your phone, then come back to this screen to scan the code.
      </p>
      <ul className="mt-4 grid grid-cols-1 gap-3">
        {APPS.map((app) => (
          <li key={app.name} className="rounded-2xl border border-ink/[0.08] p-3.5">
            <p className="font-semibold text-ink">{app.name}</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {app.stores.map((s) => (
                <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer"
                  aria-label={`${app.name} on the ${s.label}`}
                  className="btn-secondary !border-ink/10 !py-2 !text-[13px] touch:min-h-[44px]">
                  <StoreIcon store={s.label} /> {s.label}
                </a>
              ))}
            </div>
            <p className="mt-2.5 text-[13px] leading-snug text-soot/80">
              <span className="font-medium text-ink">Adding your account:</span> {app.addSteps}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-soot/72">
        Already use another authenticator (1Password, Authy, iOS Passwords)? That works too.
      </p>
      <button type="button" onClick={onClose} className="btn-primary mt-4 w-full !py-2.5">Done</button>
    </Modal>
  );
}
