"use client";

/**
 * Benign and metabolic bariatric operations, entered on the Logbook page.
 *
 * The logbook needs them but no cancer record holds them, so a doctor adds
 * them here, optionally, for any patient of their own: one counted in the
 * period, or another found by search. They serve only that doctor's logbook.
 * What can be chosen comes from the API (the logbook template lives there).
 * Spec: mugis-backend docs/superpowers/specs/2026-12-24-logbook-benign-bariatric-design.md
 */

import React, { useEffect, useState } from "react";
import { api, errorText, type LogbookEntry, type LogbookPatient, type LogbookPatients, type Patient } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useRequired } from "@/lib/useRequired";
import { Field, Modal, Table, Td, Th, Toast, type ToastData } from "@/components/ui";
import { Select, opts } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";

/** Rows shown before "Show all". */
const FIRST = 8;

type Person = { id: string; name: string; registryNo: string };
/** The dialog's subject: a patient to add to (null: search first), or an entry to change. */
type Editing = { person: Person | null; entry: LogbookEntry | null };

function person(p: { id: string; full_name: string | null; registry_no: string }): Person {
  return { id: p.id, name: p.full_name ?? p.registry_no, registryNo: p.registry_no };
}

function entryName(e: LogbookEntry): string {
  return [e.specify ? `${e.procedure}: ${e.specify}` : e.procedure, e.method].filter(Boolean).join(" · ");
}

export function LogbookPatientList({ data, from, to, onChanged }: {
  data: LogbookPatients;
  /** The period on screen. */
  from: string; to: string;
  /** Count again after a change; false when that failed. */
  onChanged: () => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [all, setAll] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  /** Stays on screen: the change is saved but this list does not show it. */
  const [notice, setNotice] = useState<string | null>(null);
  const shown = all ? data.patients : data.patients.slice(0, FIRST);

  const done = async (what: "saved" | "removed", date?: string) => {
    setEditing(null);
    setNotice(null);
    const counted = await onChanged();
    if (!counted) {
      setNotice(`The operation was ${what}, but the logbook could not be counted again. Press Show to refresh it; do not add it twice.`);
    } else if (date && (date < from || date > to)) {
      setNotice(`The operation was saved, but its date (${fmtDate(date)}) is outside the period shown, so it is not counted here. If the date is wrong, choose a period that includes it, then edit it.`);
    } else {
      setToast({ title: what === "removed" ? "Operation removed from your logbook" : "Operation saved", body: "Your logbook has been counted again." });
    }
  };

  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink">
            Patients in this logbook <span className="font-normal text-ink/60">({data.patients.length})</span>
          </h2>
          <p className="text-sm text-ink/70">
            Optional: add benign and metabolic bariatric operations. They count in your logbook only, not in the cancer record.
          </p>
        </div>
        <button type="button" className="btn-secondary shrink-0 whitespace-nowrap" onClick={() => setEditing({ person: null, entry: null })}>
          Add for another patient
        </button>
      </div>

      {notice && (
        <p role="status" className="mb-3 rounded-lg bg-gold-500/10 px-3 py-2 text-sm text-goldink">{notice}</p>
      )}

      {data.patients.length === 0 ? (
        <p className="card px-4 py-5 text-sm text-ink/70">No patients counted in this period yet.</p>
      ) : (
        <>
          <Table
            minWidth={760}
            className="hidden md:block"
            head={<tr><Th w="26%">Patient</Th><Th w="30%">From the cancer record</Th><Th>Benign / bariatric</Th><Th align="right" w="96px" /></tr>}
          >
            {shown.map((p) => (
              <tr key={p.id} className="align-top">
                <Td><Who p={p} /></Td>
                <Td><Operations p={p} /></Td>
                <Td><Entries p={p} onEdit={(entry) => setEditing({ person: person(p), entry })} /></Td>
                <Td align="right"><AddButton p={p} onAdd={() => setEditing({ person: person(p), entry: null })} /></Td>
              </tr>
            ))}
          </Table>
          <ul className="space-y-3 md:hidden">
            {shown.map((p) => (
              <li key={p.id} className="card space-y-3 p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <Who p={p} />
                  <AddButton p={p} onAdd={() => setEditing({ person: person(p), entry: null })} />
                </div>
                {p.operations.length > 0 && <Operations p={p} />}
                {p.entries.length > 0 && <Entries p={p} onEdit={(entry) => setEditing({ person: person(p), entry })} />}
              </li>
            ))}
          </ul>
          {data.patients.length > FIRST && (
            <button type="button" className="btn-ghost mt-2" onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `Show all ${data.patients.length} patients`}
            </button>
          )}
        </>
      )}

      {editing && (
        <EntryDialog
          key={editing.entry?.id ?? editing.person?.id ?? "search"}
          data={data} editing={editing} onClose={() => setEditing(null)} onDone={done}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </section>
  );
}

function Who({ p }: { p: LogbookPatient }) {
  return (
    <div className="min-w-0">
      <p className="font-medium text-ink">{p.full_name ?? p.registry_no}</p>
      <p className="text-[13px] text-ink/60">{p.registry_no} · {p.centre_name}</p>
    </div>
  );
}

function AddButton({ p, onAdd }: { p: LogbookPatient; onAdd: () => void }) {
  return (
    <button type="button" className="btn-ghost shrink-0 whitespace-nowrap !px-3 !py-1.5" onClick={onAdd}
      aria-label={`Add an operation for ${p.full_name ?? p.registry_no}`}>
      + Add
    </button>
  );
}

function Operations({ p }: { p: LogbookPatient }) {
  if (p.operations.length === 0) return <span className="text-ink/45">None</span>;
  return (
    <ul className="space-y-1.5">
      {p.operations.map((o, i) => (
        <li key={i}>
          <p className="text-ink">{o.label}</p>
          <p className="text-[13px] text-ink/60">{fmtDate(o.date)} · {o.role}</p>
        </li>
      ))}
    </ul>
  );
}

function Entries({ p, onEdit }: { p: LogbookPatient; onEdit: (e: LogbookEntry) => void }) {
  if (p.entries.length === 0) return <span className="text-ink/45">None added</span>;
  return (
    <ul className="space-y-1.5">
      {p.entries.map((e) => (
        <li key={e.id} className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className={`break-words ${e.in_period ? "text-ink" : "text-ink/60"}`}>{entryName(e)}</p>
            <p className="text-[13px] text-ink/60">
              {fmtDate(e.date)} · {e.role}{!e.in_period && " · outside this period, not counted"}
            </p>
          </div>
          <button type="button" onClick={() => onEdit(e)} aria-label={`Edit ${entryName(e)}`}
            className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-forest-600 hover:bg-forest-50 touch:min-h-[44px] touch:px-3">
            Edit
          </button>
        </li>
      ))}
    </ul>
  );
}

function isoToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function EntryDialog({ data, editing, onClose, onDone }: {
  data: LogbookPatients; editing: Editing;
  onClose: () => void;
  onDone: (what: "saved" | "removed", date?: string) => void;
}) {
  const { entry } = editing;
  const [who, setWho] = useState<Person | null>(editing.person);
  const [category, setCategory] = useState(entry?.category ?? data.choices[0].category);
  const [procedure, setProcedure] = useState(entry?.procedure ?? "");
  const [specify, setSpecify] = useState(entry?.specify ?? "");
  const [method, setMethod] = useState(entry?.method ?? "");
  const [date, setDate] = useState(entry?.date ?? "");
  const [role, setRole] = useState(entry?.role ?? "");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { tried, check } = useRequired();

  const group = data.choices.find((g) => g.category === category) ?? data.choices[0];
  const choice = group.procedures.find((p) => p.name === procedure);
  const methods = choice?.methods ?? [];
  const complete = !!who && !!choice && (methods.length === 0 || !!method) && (!choice.specify || !!specify.trim()) && !!date && !!role;

  const pickCategory = (c: string) => {
    if (c === category) return;
    setCategory(c); setProcedure(""); setMethod(""); setSpecify("");
  };
  const pickProcedure = (name: string) => {
    setProcedure(name);
    // Keep the method when the new procedure offers it too.
    if (!group.procedures.find((p) => p.name === name)?.methods.includes(method)) setMethod("");
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !check(complete, e.currentTarget) || !who) return;
    setBusy("save"); setError(null);
    const body = { category, procedure, specify: choice?.specify ? specify.trim() : "", method, date, role };
    try {
      if (entry) await api.updateLogbookEntry(entry.id, body);
      else await api.createLogbookEntry(who.id, body);
      onDone("saved", date);
    } catch (err) {
      setError(errorText(err));
      setBusy(null);
    }
  }

  async function remove() {
    if (!entry || busy) return;
    setBusy("remove"); setError(null);
    try {
      await api.removeLogbookEntry(entry.id);
      onDone("removed");
    } catch (err) {
      setError(errorText(err));
      setBusy(null);
    }
  }

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} title={entry ? "Edit operation" : "Add an operation"}>
      {!who ? (
        <PatientPicker onPick={setWho} />
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-ink/[0.04] px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{who.name}</p>
              {who.name !== who.registryNo && <p className="text-[13px] text-ink/60">{who.registryNo}</p>}
            </div>
            {!editing.person && (
              <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={() => setWho(null)}>Change</button>
            )}
          </div>

          <Field label="Type" required>
            <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-2">
              {data.choices.map((g) => (
                <button key={g.category} type="button" role="radio" aria-checked={g.category === category}
                  onClick={() => pickCategory(g.category)}
                  className={"rounded-xl border px-3 py-2.5 text-sm transition-colors touch:min-h-[44px] " +
                    (g.category === category
                      ? "border-forest-500 bg-forest-50 font-semibold text-forest-700"
                      : "border-ink/10 text-ink hover:bg-ink/[0.03]")}>
                  {g.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Procedure" required error={tried && !choice && "Choose the procedure."}>
            <Select value={procedure} onChange={pickProcedure} options={opts(group.procedures.map((p) => p.name))} ariaLabel="Procedure" invalid={tried && !choice} />
          </Field>
          {choice?.specify && (
            <Field label="Specify the procedure" required hint="Shown to you only. The PDF and Excel say “Others”."
              error={tried && !specify.trim() && "Type the name of the procedure."}>
              <input className="input" value={specify} maxLength={200} onChange={(e) => setSpecify(e.target.value)} aria-label="Specify the procedure"
                aria-invalid={(tried && !specify.trim()) || undefined} />
            </Field>
          )}
          {methods.length > 0 && (
            <Field label="Method" required error={tried && !method && "Choose the method."}>
              <Select value={method} onChange={setMethod} options={opts(methods)} ariaLabel="Method" invalid={tried && !method} />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date of operation" required error={tried && !date && "Pick the date."}>
              <DatePicker value={date} onChange={setDate} max={isoToday()} invalid={tried && !date} />
            </Field>
            <Field label="Role" required error={tried && !role && "Choose your role."}>
              <Select value={role} onChange={setRole} options={opts(data.roles)} ariaLabel="Role" invalid={tried && !role} />
            </Field>
          </div>

          {error && <p className="text-sm text-danger-700" role="alert">{error}</p>}

          {confirming ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-200 bg-danger-50 px-3 py-2.5">
              <p className="text-sm text-danger-700">Remove this operation from your logbook?</p>
              <div className="flex gap-2">
                <button type="button" className="btn-ghost" onClick={() => setConfirming(false)} disabled={busy !== null}>Keep it</button>
                <button type="button" className="btn bg-danger-600 text-white hover:bg-danger-700" onClick={remove} disabled={busy !== null}>
                  {busy === "remove" ? "Removing…" : "Remove"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {entry && (
                <button type="button" className="btn mr-auto text-danger-700 hover:bg-danger-50" onClick={() => setConfirming(true)} disabled={busy !== null}>
                  Remove
                </button>
              )}
              <button type="button" className="btn-ghost" onClick={onClose} disabled={busy !== null}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy !== null} aria-disabled={!complete || undefined}>
                {busy === "save" ? "Saving…" : "Save"}
              </button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}

/** Any patient of the doctor's own, with or without a cancer record. */
function PatientPicker({ onPick }: { onPick: (p: Person) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Patient[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => {
      api.patients({ q: q.trim(), mine: true, page_size: 8 })
        .then((r) => { if (alive) { setItems(r.items); setTotal(r.page.total); setError(null); } })
        .catch((e) => { if (alive) setError(errorText(e)); });
    }, q ? 250 : 0);
    return () => { alive = false; window.clearTimeout(t); };
  }, [q]);

  return (
    <div>
      <Field label="Which patient?" hint="Your own patients only. A patient without a cancer record can be chosen too.">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} autoFocus autoComplete="off" spellCheck={false}
          inputMode="search" aria-label="Search your patients" placeholder="Name, registry no. or IC" />
      </Field>
      {error && <p className="mt-3 text-sm text-danger-700" role="alert">{error}</p>}
      <ul className="mt-3 divide-y divide-ink/[0.05]">
        {items?.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(person(p))}
              className="w-full rounded-lg px-2 py-2.5 text-left hover:bg-ink/[0.04] touch:min-h-[44px]">
              <span className="block truncate text-sm font-medium text-ink">{p.full_name ?? p.registry_no}</span>
              <span className="block text-[13px] text-ink/60">{p.registry_no} · {p.centre.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {items && total > items.length && (
        <p className="mt-2 px-2 text-[13px] text-ink/60">Showing {items.length} of {total}. Type more to narrow the list.</p>
      )}
      {items?.length === 0 && (
        <p className="mt-3 text-sm text-ink/70">
          {q.trim() ? "No patient of yours matches. Register the patient first, then add the operation." : "You have no patients yet."}
        </p>
      )}
    </div>
  );
}
