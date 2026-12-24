"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTitle } from "@/lib/useTitle";
import { CLINICAL, useSession } from "@/lib/session";
import {
  api, ApiError, errorText,
  type CancerForm, type CancerType, type Episode, type Patient,
} from "@/lib/api";
import { answerError, answersOf, changesOf, draftFrom, fieldIndex, type Draft, type DraftValue } from "@/lib/episodeForm";
import { fmtDateTime } from "@/lib/format";
import { useRequired } from "@/lib/useRequired";
import { EpisodeForm } from "@/components/EpisodeForm";
import RemoveEpisodeDialog from "@/components/RemoveEpisodeDialog";
import { Badge, Card, FieldError, Modal, PageHeader } from "@/components/ui";
import { Select } from "@/components/Select";

/**
 * "Last seen" is the key mandatory field (30 Nov 2026 demo): saving without it
 * asks first, as the fellow logbook does not count a record until it is filled.
 */
const LAST_SEEN = "last_seen";

/**
 * One cancer episode (GET/PATCH /cancer-episodes/{id}), filled against its
 * cancer type's live form. Only changed answers are sent; the server merges
 * them, re-checks every rule and reports answers it removed.
 */
export default function EpisodePage() {
  const { id } = useParams<{ id: string }>();
  const { session } = useSession();
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [form, setForm] = useState<CancerForm | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ key: string; text: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retyping, setRetyping] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [more, setMore] = useState(false); // phone: the other header actions
  const [askLastSeen, setAskLastSeen] = useState(false);
  const router = useRouter();
  useTitle(patient ? `${patient.full_name ?? patient.registry_no} · ${episode?.cancer_type_name ?? "Record"}` : "Cancer record");

  const clinical = !!session && CLINICAL.includes(session.role);

  /** Show a saved episode: its answers become the new starting point. */
  const adopt = useCallback(async (ep: Episode, knownForm?: CancerForm | null) => {
    const f = knownForm && knownForm.code === ep.cancer_type && knownForm.version === ep.form_version
      ? knownForm : await api.cancerForm(ep.cancer_type);
    setForm(f);
    setEpisode(ep);
    setDraft(draftFrom(ep.data));
    return f;
  }, []);

  useEffect(() => {
    if (!clinical || !id) return;
    let alive = true;
    api.episode(id)
      .then(async (ep) => {
        if (!alive) return;
        await adopt(ep);
        const p = await api.patient(ep.patient_id).catch(() => null);
        if (alive) setPatient(p);
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 400)) setMissing(true);
        else setLoadError(errorText(e));
      });
    return () => { alive = false; };
  }, [clinical, id, adopt]);

  const changes = useMemo(
    () => (form && episode ? changesOf(form.form, episode.data, draft) : {}),
    [form, episode, draft]);
  const dirty = Object.keys(changes).length > 0;

  // Leaving with unsaved answers asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const labelsOf = useCallback((keys: string[], f: CancerForm | null) => {
    const idx = f ? fieldIndex(f.form) : new Map();
    return keys.map((k) => idx.get(k)?.label ?? k).join(", ");
  }, []);

  if (!session) return null;
  if (!clinical) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Cancer record" />
        <Card><p className="text-sm text-soot">System administrators do not work with patient records.</p></Card>
      </div>
    );
  }
  if (missing) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Record not found" />
        <Card><p className="text-sm text-soot">This record does not exist, or its patient is outside what you may see.</p></Card>
      </div>
    );
  }
  if (loadError) return <Card><p className="text-sm text-danger-700">{loadError}</p></Card>;
  if (!episode || !form) return <Card><p className="text-sm text-soot/72">Loading…</p></Card>;

  const readOnly = !episode.can_edit;

  function onChange(key: string, v: DraftValue) {
    setDraft((d) => ({ ...d, [key]: v }));
    if (fieldError?.key === key) setFieldError(null);
    setNotice(null);
  }

  async function save(withoutLastSeen = false) {
    if (!dirty || saving || !episode || !form) return;
    const lastSeen = fieldIndex(form.form).get(LAST_SEEN);
    if (!withoutLastSeen && lastSeen?.required && !lastSeen.retired && answersOf(form.form, draft)[LAST_SEEN] === undefined) {
      setAskLastSeen(true);
      return;
    }
    setSaving(true); setSaveError(null); setFieldError(null); setNotice(null);
    // Answers the draft now hides are sent as cleared; say so, as the server
    // would for anything it removes itself.
    const hidden = Object.keys(changes).filter((k) => changes[k] === null && episode.data[k] !== undefined && (draft[k] ?? "") !== "");
    try {
      const ep = await api.updateEpisode(episode.id, { data: changes });
      const f = await adopt(ep, form);
      const removed = [...new Set([...hidden, ...(ep.dropped ?? [])])];
      if (removed.length) setNotice(`Saved. Removed answers that no longer apply: ${labelsOf(removed, f)}.`);
      else setNotice("Saved.");
    } catch (e) {
      const fe = e instanceof ApiError && e.reason === "invalid_episode_answer" ? answerError(e.message) : null;
      if (fe) {
        const label = fieldIndex(form!.form).get(fe.key)?.label ?? fe.key;
        setFieldError(fe);
        setSaveError(`${label}: ${fe.text}`);
      } else setSaveError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  // Pinned above the phone tab bar (--tabbar-h is 0 on desktop). On a phone it
  // only takes the space when there is something to save or to say.
  const footer = !readOnly && (
    <div className={"sticky bottom-[calc(var(--tabbar-h)+0.75rem)] z-10 " + (dirty || saveError || notice ? "" : "hidden xl:block")}>
      <Card className="!py-3 shadow-raised xl:shadow-[0_0_0_1px_rgba(10,30,20,0.04)]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[13px] text-soot/80">
            {dirty ? `${Object.keys(changes).length} unsaved change${Object.keys(changes).length === 1 ? "" : "s"}` : "All changes saved"}
          </span>
          {saveError && <span className="text-[13px] font-medium text-danger-700">{saveError}</span>}
          {!saveError && notice && <span className="text-[13px] font-medium text-sage-700">{notice}</span>}
          <div className="ml-auto flex gap-2">
            <button className="btn-ghost" disabled={!dirty || saving} onClick={() => { setDraft(draftFrom(episode.data)); setFieldError(null); setSaveError(null); }}>Discard</button>
            <button className="btn-primary min-w-[5.5rem]" disabled={!dirty || saving} onClick={() => save()}>{saving ? "Saving…" : "Save"}</button>
          </div>
        </div>
      </Card>
    </div>
  );

  return (
    <div>
      <PageHeader
        title={episode.cancer_type_name}
        subtitle={patient ? `${patient.full_name ? `${patient.full_name} · ` : ""}${patient.registry_no} · updated ${fmtDateTime(episode.updated_at)}` : `Updated ${fmtDateTime(episode.updated_at)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/patients/${episode.patient_id}`} className="btn-secondary">Patient record</Link>
            {!readOnly && <button className="btn-secondary hidden sm:inline-flex" onClick={() => setRetyping(true)}>Change cancer type</button>}
            {episode.can_remove && (
              <button className="btn hidden border border-danger-200 bg-white/60 text-danger-700 hover:bg-danger-50 sm:inline-flex" onClick={() => setRemoving(true)}>
                Remove record
              </button>
            )}
            {/* phone: the rarely used actions sit behind one button */}
            {(!readOnly || episode.can_remove) && (
              <button className="btn-secondary sm:hidden" onClick={() => setMore(true)} aria-haspopup="dialog">More</button>
            )}
          </div>
        }
      />
      <Modal open={more} onClose={() => setMore(false)} title="Record actions">
        <div className="grid grid-cols-1 gap-2">
          {!readOnly && (
            <button className="btn-secondary w-full" onClick={() => { setMore(false); setRetyping(true); }}>Change cancer type</button>
          )}
          {episode.can_remove && (
            <button className="btn w-full border border-danger-200 bg-white/60 text-danger-700 hover:bg-danger-50" onClick={() => { setMore(false); setRemoving(true); }}>
              Remove record
            </button>
          )}
        </div>
      </Modal>
      {readOnly && (
        <p className="mb-4 rounded-xl border border-line bg-cream/70 px-3 py-2.5 text-[13.5px] text-soot">
          <Badge>View only</Badge> <span className="ml-1">You can see this record but not change it. Ask for edit access on the patient record.</span>
        </p>
      )}

      <Modal open={askLastSeen} onClose={() => setAskLastSeen(false)} title="Last seen is not recorded">
        <p className="text-sm text-soot/85">
          Record when the patient was last seen (Follow-up). Until it is filled in, this record does not count in the logbook.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button className="btn-primary w-full" onClick={() => {
            setAskLastSeen(false);
            setFieldError({ key: LAST_SEEN, text: "Record when the patient was last seen." });
          }}>Add Last seen</button>
          <button className="btn-secondary w-full" onClick={() => { setAskLastSeen(false); save(true); }}>Save without it</button>
        </div>
      </Modal>

      <RemoveEpisodeDialog episode={removing ? episode : null} onClose={() => setRemoving(false)}
        onRemoved={() => router.push(`/patients/${episode.patient_id}`)} />

      <EpisodeForm form={form.form} draft={draft} saved={episode.data} onChange={onChange}
        readOnly={readOnly} error={fieldError} footer={footer} />

      {retyping && (
        <Retype
          episode={episode} dirty={dirty} onClose={() => setRetyping(false)}
          onDone={async (ep) => {
            setRetyping(false);
            const before = form; // dropped answers are named by the form they came from
            await adopt(ep);
            setNotice(ep.dropped?.length
              ? `Now filed as ${ep.cancer_type_name}. Removed answers not on this form: ${labelsOf(ep.dropped, before)}.`
              : `Now filed as ${ep.cancer_type_name}. Every answer carried over.`);
          }}
        />
      )}
    </div>
  );
}

/** Re-file the episode under another cancer type (the suspected type turned out wrong). */
function Retype({ episode, dirty, onClose, onDone }: {
  episode: Episode; dirty: boolean; onClose: () => void; onDone: (ep: Episode) => void;
}) {
  const [types, setTypes] = useState<CancerType[] | null>(null);
  const [code, setCode] = useState("");
  const { tried, check } = useRequired();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.cancerTypes().then(setTypes).catch((e) => setError(errorText(e)));
  }, []);

  async function submit(e: React.MouseEvent) {
    if (!check(!!code, e.currentTarget)) return;
    setBusy(true); setError(null);
    try {
      onDone(await api.updateEpisode(episode.id, { cancer_type: code }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const options = (types ?? []).filter((t) => t.code !== episode.cancer_type).map((t) => ({ value: t.code, label: t.name }));
  return (
    <Modal open onClose={onClose} title="Change cancer type">
      <p className="text-sm text-soot">
        Currently <span className="font-semibold text-ink">{episode.cancer_type_name}</span>. Answers that also exist on the
        new type&apos;s form carry over; the rest are removed, and you will see which.
      </p>
      {dirty && <p className="mt-3 rounded-xl border border-gold-300/60 bg-gold-100/60 px-3 py-2 text-[13.5px] text-goldink/85">Save or discard your unsaved changes first.</p>}
      <label className="label mt-4">New cancer type</label>
      <Select ariaLabel="New cancer type" value={code} onChange={setCode} options={options} placeholder={types ? "— choose —" : "Loading…"}
        invalid={tried && !code} />
      <FieldError>{tried && !code && "Choose the new cancer type."}</FieldError>
      {error && <p className="mt-3 text-[13.5px] text-danger-700">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn-primary" onClick={submit} disabled={busy || dirty} aria-disabled={!code || undefined}>{busy ? "Changing…" : "Change type"}</button>
      </div>
    </Modal>
  );
}
