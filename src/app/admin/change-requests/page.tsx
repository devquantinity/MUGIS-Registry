"use client";

import { useCallback, useEffect, useState } from "react";
import { useTitle } from "@/lib/useTitle";
import { useSession } from "@/lib/session";
import { api, errorText, API_ROLE_LABELS, type AccountChange, type Page, type StaffSummary } from "@/lib/api";
import { CHANGE_STATUS, changeDetail, changeRequestsChanged, changeSummary } from "@/lib/accountChange";
import { fmtDateTime } from "@/lib/format";
import { Badge, Card, Modal, PageHeader, Toast } from "@/components/ui";
import { Select } from "@/components/Select";

type Tab = "pending" | "approved" | "rejected";
const TABS: { value: Tab; label: string }[] = [
  { value: "pending", label: "Waiting" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Not approved" },
];
const PAGE_SIZE = 25;

/**
 * Fellows' requests to change centre or become a consultant
 * (GET /account-change-requests). The backend decides who sees what:
 * System Admin everything; Head of Service role changes; HOD centre changes
 * to or from their centre; a consultant centre changes of their own fellows.
 */
export default function ChangeRequestsPage() {
  useTitle("Change Requests");
  const { session } = useSession();
  const [tab, setTab] = useState<Tab>("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: AccountChange[]; page: Page } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<AccountChange | null>(null);
  const [rejecting, setRejecting] = useState<AccountChange | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const decider = !!session && session.role !== "trainee";

  const load = useCallback(() => {
    api.accountChangesToDecide({ status: tab, page, page_size: PAGE_SIZE })
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(errorText(e)));
  }, [tab, page]);
  useEffect(() => { if (decider) load(); }, [decider, load]);

  if (!session) return null;
  if (!decider) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Change Requests" />
        <Card><p className="text-sm text-soot">To ask for a centre or role change, go to your Profile.</p></Card>
      </div>
    );
  }

  const pages = data ? Math.max(1, Math.ceil(data.page.total / PAGE_SIZE)) : 1;
  const done = (msg: string) => { setToast(msg); changeRequestsChanged(); load(); };
  const subtitle = {
    admin: "Every fellow's centre and role change request. You can also change accounts directly under Users.",
    head: "Fellows asking to become consultants.",
    hod: `Fellows asking to move to, join or leave ${session.centreName}.`,
    clinician: "Centre changes asked by fellows you supervise.",
    trainee: "",
  }[session.role];

  return (
    <div>
      <PageHeader title="Change Requests" subtitle={subtitle} />

      <Card className="mb-4">
        <div className="grid w-full grid-cols-3 rounded-[10px] bg-ink/[0.05] p-0.5 sm:inline-flex sm:w-auto" role="tablist">
          {TABS.map((t) => (
            <button key={t.value} role="tab" aria-selected={tab === t.value}
              onClick={() => { setTab(t.value); setPage(1); }}
              className={"rounded-[8px] px-1 py-1.5 text-[14px] font-medium transition-colors sm:px-3 touch:py-2.5 " +
                (tab === t.value ? "bg-white text-ink shadow-sm dark:bg-white/[0.12]" : "text-soot hover:text-ink")}>
              {t.label}
            </button>
          ))}
        </div>
      </Card>

      {error && <Card className="mb-4"><p className="text-sm text-danger-700">{error}</p></Card>}

      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {(data?.items ?? []).map((r) => (
          <li key={r.id} className="card flex min-w-0 flex-col p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 grow basis-48">
                <p className="text-base font-semibold leading-snug text-ink">{r.requester.full_name ?? r.requester.email}</p>
                <p className="break-all text-[13px] text-soot">{r.requester.email} · {API_ROLE_LABELS[r.from_role]}</p>
              </div>
              <Badge tone={r.kind === "role" ? "gold" : "info"}>{r.kind === "role" ? "Role" : "Centre"}</Badge>
            </div>
            <p className="mt-2.5 text-[14.5px] font-medium text-ink">{changeSummary(r)}</p>
            {changeDetail(r) && <p className="text-[13.5px] text-soot">{changeDetail(r)}</p>}
            {r.reason && <p className="mt-1.5 break-words text-[13.5px] text-soot">Their note: “{r.reason}”</p>}
            <p className="mt-1.5 text-[12.5px] text-soot/72">
              Asked {fmtDateTime(r.created_at)}
              {r.decided_at && ` · ${CHANGE_STATUS[r.status].label.toLowerCase()} by ${r.decided_by?.full_name ?? r.decided_by?.email ?? "—"} ${fmtDateTime(r.decided_at)}`}
            </p>
            {r.decision_note && <p className="break-words text-[13px] text-soot">Note: “{r.decision_note}”</p>}
            <div className="mt-auto pt-3">
              {r.can_decide ? (
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <button onClick={() => setApproving(r)} className="btn-primary">Approve</button>
                  <button onClick={() => setRejecting(r)} className="btn-secondary">Reject</button>
                </div>
              ) : (
                <Badge tone={CHANGE_STATUS[r.status].tone}>{CHANGE_STATUS[r.status].label}</Badge>
              )}
            </div>
          </li>
        ))}
        {data && data.items.length === 0 && (
          <li className="card p-4 text-sm text-soot/75">{tab === "pending" ? "Nothing waiting for you." : "None yet."}</li>
        )}
        {!data && !error && <li className="card p-4 text-sm text-soot/75">Loading…</li>}
      </ul>

      {data && data.page.total > PAGE_SIZE && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-soot">
          <span>{data.page.total} requests · page {page} of {pages}</span>
          <div className="flex gap-2">
            <button className="btn-secondary !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <button className="btn-secondary !py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      )}

      <Approve req={approving} onClose={() => setApproving(null)} onDone={(m) => { setApproving(null); done(m); }} />
      <Reject req={rejecting} onClose={() => setRejecting(null)} onDone={(m) => { setRejecting(null); done(m); }} />
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function Approve({ req, onClose, onDone }: { req: AccountChange | null; onClose: () => void; onDone: (m: string) => void }) {
  const [consultants, setConsultants] = useState<StaffSummary[] | null>(null);
  const [supervisor, setSupervisor] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSupervisor(""); setNote(""); setError(null); setConsultants(null);
    // A consultant deciding cannot list another centre's staff; the
    // current supervisor then stays if they still fit.
    if (req?.kind === "centre") api.consultants(req.centre.id).then(setConsultants).catch(() => setConsultants(null));
  }, [req]);

  async function approve() {
    if (!req) return;
    setBusy(true); setError(null);
    try {
      await api.approveAccountChange(req.id, { supervisor_id: supervisor || undefined, note: note.trim() || undefined });
      onDone(`${req.requester.full_name ?? req.requester.email}: approved. They have been emailed and signed out.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const name = req?.requester.full_name ?? req?.requester.email;
  return (
    <Modal open={!!req} onClose={onClose} title={req?.kind === "role" ? "Approve role change" : "Approve centre change"}>
      {req && (
        <div className="grid grid-cols-1 gap-3">
          <p className="text-sm text-soot">
            <span className="font-medium text-ink">{name}</span>: {changeSummary(req)}.{" "}
            {req.kind === "role"
              ? `They become a Consultant at ${req.centre.name}, with no supervisor.`
              : changeDetail(req)}{" "}
            The change applies at once; they are signed out and emailed.
          </p>
          {req.kind === "centre" && consultants && (
            <div>
              <label className="label">Supervising consultant at {req.centre.name} (optional)</label>
              <Select ariaLabel="Supervisor" value={supervisor} onChange={setSupervisor}
                placeholder={consultants.length ? "Keep current if they still fit" : "No consultants at this centre yet"}
                disabled={!consultants.length}
                options={[{ value: "", label: "Keep current if they still fit" },
                  ...consultants.map((c) => ({ value: c.id, label: c.full_name ?? c.email, hint: c.email }))]} />
              <p className="mt-1 text-[13px] text-soot/72">The current consultant stays only if they work at one of the fellow&apos;s centres after the change.</p>
            </div>
          )}
          <div>
            <label className="label">Note (optional, included in the email)</label>
            <textarea className="input min-h-[80px]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p className="text-[13px] text-danger-700">{error}</p>}
          <div className="flex gap-2">
            <button onClick={approve} disabled={busy} className="btn-primary">Approve</button>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Reject({ req, onClose, onDone }: { req: AccountChange | null; onClose: () => void; onDone: (m: string) => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setNote(""); setError(null); }, [req]);

  async function reject() {
    if (!req) return;
    setBusy(true); setError(null);
    try {
      await api.rejectAccountChange(req.id, note.trim() || undefined);
      onDone(`${req.requester.full_name ?? req.requester.email}: not approved. They have been emailed.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!req} onClose={onClose} title="Reject request">
      {req && (
        <div className="grid grid-cols-1 gap-3">
          <p className="text-sm text-soot">
            <span className="font-medium text-ink">{req.requester.full_name ?? req.requester.email}</span>: {changeSummary(req)}. They will be told by email and may ask again.
          </p>
          <div>
            <label className="label">Reason (optional, included in the email)</label>
            <textarea className="input min-h-[80px]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p className="text-[13px] text-danger-700">{error}</p>}
          <div className="flex gap-2">
            <button onClick={reject} disabled={busy} className="btn bg-danger-600 text-white hover:bg-danger-700">Reject</button>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
