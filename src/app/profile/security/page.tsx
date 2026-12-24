"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTitle } from "@/lib/useTitle";
import { useSession } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { useRequired } from "@/lib/useRequired";
import { passwordProblems } from "@/components/AuthFrame";
import ChangeAuthenticator from "@/components/ChangeAuthenticator";
import { Badge, Card, FieldError, Modal, PageHeader, Toast } from "@/components/ui";

export default function SecurityPage() {
  useTitle("Security & privacy");
  const { session, signOut } = useSession();
  const [pw, setPw] = useState(false);
  const [totp, setTotp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (!session) return null;
  const me = session.user;

  return (
    <div>
      <PageHeader title="Security & privacy" subtitle="How you sign in to the registry." />

      <Card padded={false}>
        <ul className="divide-y divide-line">
          <Row
            title="Password"
            body="Use at least 12 characters with upper- and lower-case letters and a number. Changing it signs you out on every device."
            action={<button onClick={() => setPw(true)} className="btn-secondary whitespace-nowrap">Change password</button>}
          />
          <Row
            title="Two-factor authentication"
            badge={me.two_factor_enabled ? <Badge tone="ok">On</Badge> : <Badge tone="warn">Not set up</Badge>}
            body={<>
              Each sign-in asks for a 6-digit code from your authenticator app. Got a new phone or
              switching apps? Move it here — you will need a code from your current app first.
              <span className="mt-1.5 block text-soot/72">
                Lost your authenticator? Ask a system administrator to reset your two-factor setup.
              </span>
            </>}
            action={<button onClick={() => setTotp(true)} disabled={!me.two_factor_enabled} className="btn-secondary whitespace-nowrap">Change authenticator</button>}
          />
        </ul>
      </Card>

      <ChangePassword open={pw} onClose={() => setPw(false)} onDone={() => signOut()} />
      <ChangeAuthenticator
        open={totp}
        onClose={() => setTotp(false)}
        onDone={() => { setTotp(false); setToast("Authenticator changed. Other devices have been signed out."); }}
      />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function Row({ title, badge, body, action }: {
  title: string; badge?: ReactNode; body: ReactNode; action: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-6 sm:p-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base font-bold text-ink">{title}</h2>
          {badge}
        </div>
        <p className="mt-1 text-sm leading-relaxed text-soot/85">{body}</p>
      </div>
      <div className="grid w-full grid-cols-1 sm:w-auto sm:shrink-0">{action}</div>
    </li>
  );
}

function ChangePassword({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { tried, check, reset } = useRequired();
  useEffect(() => { if (open) reset(); }, [open, reset]);
  const weak = next ? passwordProblems(next) : [];

  async function save(e: React.MouseEvent) {
    if (!check(!!current && !!next && !!confirm, e.currentTarget)) return;
    if (weak.length) { setError(`Your new password needs ${weak.join(", ")}.`); return; }
    if (next !== confirm) { setError("The two new passwords do not match."); return; }
    setBusy(true); setError(null);
    try {
      await api.changePassword(current, next);
      onDone(); // every session is revoked — sign in again
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Change password">
      <div className="grid grid-cols-1 gap-3">
        <div><label className="label">Current password</label>
          <input type="password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password"
            aria-label="Current password" aria-invalid={(tried && !current) || undefined} />
          <FieldError>{tried && !current && "Enter your current password."}</FieldError></div>
        <div><label className="label">New password</label>
          <input type="password" className="input" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password"
            aria-label="New password" aria-invalid={(tried && !next) || undefined} />
          <FieldError>{tried && !next && "Choose a new password."}</FieldError></div>
        <div><label className="label">Confirm new password</label>
          <input type="password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password"
            aria-label="Confirm new password" aria-invalid={(tried && !confirm) || undefined} />
          <FieldError>{tried && !confirm && "Type the new password again."}</FieldError></div>
        <p className="text-[13px] text-soot/72">You will be signed out on every device and sign in again with the new password.</p>
        {error && <p className="text-[13px] text-danger-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button onClick={save} disabled={busy} aria-disabled={!current || !next || !confirm || undefined} className="btn-primary whitespace-nowrap">Change password</button>
          <button onClick={onClose} className="btn-secondary">Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
