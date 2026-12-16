"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorText, type AccountChange, type Centre, type Me } from "@/lib/api";
import { CHANGE_STATUS, changeDetail, changeSummary } from "@/lib/accountChange";
import { fmtDateTime } from "@/lib/format";
import { Badge, Card, Modal, Toast } from "@/components/ui";
import { Select } from "@/components/Select";

/**
 * Profile card for a fellow: ask to change centre or to become a consultant,
 * and see or cancel those requests. Shown to anyone with past requests too
 * (a fellow who was made a consultant keeps the history).
 */
export function AccountChangeCard({ me }: { me: Me }) {
  const isFellow = me.role === "FELLOW";
  const [mine, setMine] = useState<AccountChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<"centre" | "role" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    api.myAccountChanges({ page_size: 20 })
      .then((d) => { setMine(d.items); setError(null); })
      .catch((e) => setError(errorText(e)));
  }, []);
  useEffect(load, [load]);

  if (!isFellow && (!mine || mine.length === 0)) return null;
  const waiting = (kind: AccountChange["kind"]) => mine?.some((r) => r.kind === kind && r.status === "pending") ?? false;

  async function cancel(r: AccountChange) {
    try {
      await api.cancelAccountChange(r.id);
      setToast("Request cancelled");
      load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <Card className="mt-4">
      <h3 className="font-display text-base font-bold text-ink">Centre or role change</h3>
      {isFellow && (
        <>
          <p className="mt-1 text-sm text-soot">
            Moving to another hospital, or finished year 3? Ask here. Your consultant or a Head of Department
            approves a centre change; a Head of Service approves becoming a consultant.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:flex">
            <button className="btn-secondary" disabled={waiting("centre")} onClick={() => setOpen("centre")}>Change centre</button>
            <button className="btn-secondary" disabled={waiting("role")} onClick={() => setOpen("role")}>Become a consultant</button>
          </div>
          {(waiting("centre") || waiting("role")) && (
            <p className="mt-2 text-[13px] text-soot/72">You can have one request of each kind waiting. Cancel it to ask for something else.</p>
          )}
        </>
      )}

      {error && <p className="mt-3 text-[13px] text-danger-700">{error}</p>}

      {mine && mine.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="min-w-0 basis-64 grow">
                <p className="text-sm font-medium text-ink">{changeSummary(r)}</p>
                {changeDetail(r) && <p className="text-[13px] text-soot">{changeDetail(r)}</p>}
                <p className="text-[12.5px] text-soot/72">
                  Asked {fmtDateTime(r.created_at)}
                  {r.decided_at && ` · ${r.status === "approved" ? "approved" : "decided"} by ${r.decided_by?.full_name ?? r.decided_by?.email ?? "—"} ${fmtDateTime(r.decided_at)}`}
                </p>
                {r.decision_note && <p className="mt-1 break-words text-[13px] text-soot">Note: “{r.decision_note}”</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={CHANGE_STATUS[r.status].tone}>{CHANGE_STATUS[r.status].label}</Badge>
                {r.can_cancel && <button className="btn-secondary !px-2.5 !py-1 text-[13px]" onClick={() => cancel(r)}>Cancel</button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <RequestDialog kind={open} me={me} onClose={() => setOpen(null)}
        onDone={(m) => { setOpen(null); setToast(m); load(); }} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </Card>
  );
}

function RequestDialog({ kind, me, onClose, onDone }: {
  kind: "centre" | "role" | null; me: Me; onClose: () => void; onDone: (m: string) => void;
}) {
  const [centres, setCentres] = useState<Centre[]>([]);
  const [centre, setCentre] = useState("");
  const [mode, setMode] = useState<"move" | "join">("move");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const primary = me.centres.find((c) => c.is_primary) ?? me.centres[0];
  const current = me.centres.map((c) => c.name).join(", ");

  useEffect(() => {
    if (!kind) return;
    setError(null); setReason(""); setMode("move");
    setCentre(kind === "role" ? primary?.id ?? "" : "");
    api.centres().then(setCentres).catch(() => setCentres([]));
  }, [kind, primary?.id]);

  const options = useMemo(() => centres
    .filter((c) => kind === "role" || !(me.centres.length === 1 && me.centres[0].id === c.id))
    .map((c) => ({ value: c.id, label: c.name, hint: c.code })), [centres, kind, me.centres]);

  async function submit() {
    if (!kind || !centre) return;
    setBusy(true); setError(null);
    try {
      await api.requestAccountChange({ kind, centre_id: centre, mode: kind === "centre" ? mode : undefined, reason: reason.trim() || undefined });
      onDone("Request sent. You will get an email when it is decided.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!kind} onClose={onClose} title={kind === "role" ? "Become a consultant" : "Change centre"}>
      {kind && (
        <div className="grid grid-cols-1 gap-3">
          <p className="text-sm text-soot">
            {kind === "role"
              ? "A Head of Service decides. Once approved you become a Consultant at the centre below and are signed out; sign in again to continue."
              : "Your consultant, or a Head of Department at the new centre or your current one, decides. Once approved you are signed out; sign in again to continue."}
          </p>
          <div>
            <label className="label">{kind === "role" ? "Centre you will be a consultant at" : "New centre"}</label>
            <Select ariaLabel="Centre" value={centre} onChange={setCentre} placeholder="— choose —" options={options} />
          </div>
          {kind === "centre" && (
            <fieldset>
              <legend className="label">Your current centres ({current || "none"})</legend>
              <div className="grid gap-1.5 text-[13.5px] text-ink">
                <label className="flex items-start gap-2 touch:min-h-[44px]">
                  <input type="radio" name="change-mode" className="mt-1" checked={mode === "move"} onChange={() => setMode("move")} />
                  <span><span className="font-medium">Move</span>: the new centre replaces them</span>
                </label>
                <label className="flex items-start gap-2 touch:min-h-[44px]">
                  <input type="radio" name="change-mode" className="mt-1" checked={mode === "join"} onChange={() => setMode("join")} />
                  <span><span className="font-medium">Join</span>: keep them and add the new centre</span>
                </label>
              </div>
              <p className="mt-1 text-[13px] text-soot/72">The new centre becomes your main one either way. Patients you added stay yours.</p>
            </fieldset>
          )}
          <div>
            <label className="label">Note (optional, sent to whoever decides)</label>
            <textarea className="input min-h-[80px]" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder={kind === "role" ? "e.g. Completed year 3" : "e.g. Rotation from January"} />
          </div>
          {error && <p className="text-[13px] text-danger-700">{error}</p>}
          <div className="flex gap-2">
            <button onClick={submit} disabled={busy || !centre} className="btn-primary">Send request</button>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
