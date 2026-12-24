"use client";

/**
 * A cancer-episode form, drawn entirely from the form document the API
 * serves for the episode's cancer type (GET /cancer-types/{code}/form).
 * Nothing about any one cancer type is written here: a field added to the
 * Gastric form by an administrator simply appears.
 *
 * The page owns the answers; this draws the section rail (with live
 * progress) and the current section's fields. On a phone the rail becomes a
 * one-line bar pinned under the header that opens the section list as a sheet,
 * so the fields — not the list — are what fills the screen.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Answers, FormDefinition, FormField, FormSection } from "@/lib/api";
import {
  answerText, answersOf, firstIncomplete, lastAllowedDay, limitProblem, missingRequired, namedItems,
  impliedAnswers, offeredOptions, progressOf, sectionDefaults, visibleKeys,
  type Draft, type DraftValue,
} from "@/lib/episodeForm";
import { showMissing } from "@/lib/useRequired";
import { Card, FieldError, Modal, Progress } from "@/components/ui";
import { DatePicker } from "@/components/DatePicker";
import { Select } from "@/components/Select";

/**
 * The Charlson Comorbidity Index section. Entering it while it is still empty
 * asks whether the patient has any comorbidities (30 Nov 2026 demo): "No"
 * fills every field with its default (No / None) and moves on; "Yes" fills
 * the defaults in for the user to change. The section's required fields
 * (Solid tumour) are asked in the same prompt, as "No" skips the section.
 */
const CCI_SECTION = "cci";

const tick = (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
    strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4.5 4.5L19 7" /></svg>
);

function FieldInput({ f, value, saved, onChange, disabled, invalid }: {
  f: FormField; value: DraftValue | undefined; saved: Answers;
  onChange: (v: DraftValue) => void; disabled?: boolean;
  /** Outline the field: a required answer is missing, or the answer was refused. */
  invalid?: boolean;
}) {
  const bad = invalid || undefined;
  const current = value === undefined ? [] : Array.isArray(value) ? value : [value];
  const savedNow = saved[f.key];
  const keep = savedNow === undefined ? [] : Array.isArray(savedNow) ? savedNow : [String(savedNow)];

  if (f.type === "select") {
    const options = offeredOptions(f, keep);
    return (
      <Select
        ariaLabel={f.label}
        value={typeof value === "string" ? value : ""}
        disabled={disabled}
        invalid={invalid}
        onChange={(v) => onChange(v)}
        options={[
          { value: "", label: "— not recorded —" },
          ...options.map((o) => ({ value: o.value, label: o.retired ? `${o.label} (no longer offered)` : o.label })),
        ]}
      />
    );
  }
  if (f.type === "multiselect") {
    const options = offeredOptions(f, keep);
    return (
      <div className="flex flex-wrap gap-1.5 touch:gap-2" role="group" aria-label={f.label} data-invalid={bad}>
        {options.map((o) => {
          const on = current.includes(o.value);
          return (
            <button key={o.value} type="button" disabled={disabled} aria-pressed={on}
              onClick={() => onChange(on ? current.filter((x) => x !== o.value) : [...current, o.value])}
              className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 touch:min-h-[44px] touch:px-3.5 touch:text-[14.5px] " +
                (on ? "border-forest-500 bg-forest-50 text-forest-700" : (invalid ? "border-danger-600" : "border-line hover:border-forest-500/50") + " bg-paper text-ink")}>
              {on && tick}{o.label}{o.retired ? " (no longer offered)" : ""}
            </button>
          );
        })}
      </div>
    );
  }
  if (f.type === "textarea") {
    return (
      <textarea aria-label={f.label} aria-invalid={bad} className="input min-h-[72px] resize-y" value={typeof value === "string" ? value : ""} disabled={disabled}
        maxLength={f.max_length ?? 500} onChange={(e) => onChange(e.target.value)} />
    );
  }
  if (f.type === "number") {
    return (
      <div className="relative">
        <input type="number" inputMode="decimal" aria-label={f.label} aria-invalid={bad} className={"input " + (f.unit ? "pr-20" : "")}
          value={typeof value === "string" ? value : ""} disabled={disabled}
          min={f.min} max={f.max} step={f.integer ? 1 : "any"}
          onChange={(e) => onChange(e.target.value)} />
        {f.unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-soot/70">{f.unit}</span>}
      </div>
    );
  }
  if (f.type === "datetime") {
    // Date from the picker, time from the time box: "YYYY-MM-DDTHH:MM" once both are set.
    const [d = "", t = ""] = (typeof value === "string" ? value : "").split("T");
    const put = (date: string, time: string) => onChange(date || time ? `${date}T${time}` : "");
    // With only one of the two filled in, the other is the one to point at.
    return (
      <div className="grid grid-cols-[minmax(0,1fr),9.25rem] gap-2">
        <DatePicker value={d} max={lastAllowedDay(f)} disabled={disabled} invalid={invalid && (!d || !!t)} onChange={(iso) => put(iso, t)} />
        <input type="time" aria-label={`${f.label} — time`} aria-invalid={(invalid && (!t || !!d)) || undefined} className="input" value={t} disabled={disabled}
          onChange={(e) => put(d, e.target.value)} />
      </div>
    );
  }
  if (f.type === "date") {
    // The picker has its own clear (× on the field, and in the calendar).
    return <DatePicker value={typeof value === "string" ? value : ""} max={lastAllowedDay(f)} disabled={disabled} invalid={invalid} onChange={(iso) => onChange(iso)} />;
  }
  return <input type="text" aria-label={f.label} aria-invalid={bad} className="input" value={typeof value === "string" ? value : ""} disabled={disabled}
    maxLength={f.max_length ?? 500} onChange={(e) => onChange(e.target.value)} />;
}

function hint(f: FormField): string | undefined {
  const parts: string[] = [];
  if (f.help) parts.push(f.help);
  if (f.type === "number" && !f.computed && (f.min !== undefined || f.max !== undefined)) {
    const unit = f.unit ? ` ${f.unit}` : "";
    if (f.min !== undefined && f.max !== undefined) parts.push(`${f.min}–${f.max}${unit}`);
    else if (f.max !== undefined) parts.push(`up to ${f.max}${unit}`);
    if (f.integer) parts.push("whole number");
  }
  if (f.max_days_ahead !== undefined) {
    parts.push(f.max_days_ahead === 0 ? "not in the future" : f.max_days_ahead === 1 ? "no later than tomorrow" : `at most ${f.max_days_ahead} days ahead`);
  }
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * Free text that names an item of the section's list (the CCI): that item
 * should be answered in the list instead (UAT feedback, Dec 2026).
 */
function NamedItemsWarning({ section, f, value }: { section: FormSection; f: FormField; value: DraftValue | undefined }) {
  if ((f.type !== "text" && f.type !== "textarea") || typeof value !== "string") return null;
  const named = namedItems(section, value);
  if (named.length === 0) return null;
  const names = named.map((x) => x.label);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are` : `${names[0]} is`;
  return (
    <p role="status" className="mt-1 rounded-lg bg-gold-100/70 px-2.5 py-1.5 text-[13px] font-medium text-goldink">
      {list} in the {section.label} list. Answer {named.length > 1 ? "them" : "it"} there instead of typing {named.length > 1 ? "them" : "it"} here.
    </p>
  );
}

/** The fields of one section that are on screen: shown by their condition, and live or already answered. */
function shownFields(s: FormSection, vis: Set<string>, saved: Answers): FormField[] {
  return s.fields.filter((f) => vis.has(f.key) && ((!f.retired && !s.retired) || saved[f.key] !== undefined));
}

/** Neighbouring fields that share a `group` form one column; every other field stands alone. */
function columns(fields: FormField[]): FormField[][] {
  const out: FormField[][] = [];
  for (const f of fields) {
    const last = out[out.length - 1];
    if (f.group && last && last[0].group === f.group) last.push(f);
    else out.push([f]);
  }
  return out;
}

export function SectionFields({ section, draft, saved, answers, vis, onChange, readOnly, error, missing }: {
  section: FormSection; draft: Draft; saved: Answers; answers: Answers; vis: Set<string>;
  onChange: (key: string, v: DraftValue) => void; readOnly?: boolean;
  error?: { key: string; text: string } | null;
  /** Required fields to point out as unanswered. */
  missing?: FormField[];
}) {
  const fields = shownFields(section, vis, saved);
  const idx = useMemo(() => new Map(section.fields.map((f) => [f.key, f])), [section]);
  if (fields.length === 0) {
    return <p className="text-sm text-soot/75">Nothing to record here yet — fields appear as earlier answers call for them.</p>;
  }
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
      {columns(fields).map((col) => {
        const cell = (f: FormField) => {
          const retired = f.retired || section.retired;
          const unanswered = !!missing?.some((m) => m.key === f.key);
          return (
            <div key={f.key} id={`field-${f.key}`}>
              <label className="label">{f.label}{f.required && !retired && <span className="text-danger-600"> *</span>}</label>
              {retired ? (
                <p className="rounded-xl border border-line bg-cream/60 px-3 py-2.5 text-sm text-ink">
                  {answerText(f, saved[f.key])}
                  <span className="ml-2 text-[12.5px] text-soot/72">No longer collected</span>
                </p>
              ) : f.computed ? (
                <p className="rounded-xl border border-line bg-cream/60 px-3 py-2.5 text-sm text-ink" aria-live="polite">
                  {answerText(f, answers[f.key])}
                  {answers[f.key] === undefined && f.computed.kind === "minutes_between" && f.computed.to
                    && answers[f.computed.from] !== undefined && answers[f.computed.to] !== undefined && (
                    <span className="mt-0.5 block text-[12.5px] font-medium text-danger-700">
                      The end must be later than the start{f.max !== undefined ? `, and no more than ${f.max % 60 ? `${f.max} minutes` : `${f.max / 60} hours`} after it` : ""}.
                    </span>
                  )}
                </p>
              ) : (
                <FieldInput f={f} value={draft[f.key]} saved={saved} disabled={readOnly}
                  invalid={unanswered || error?.key === f.key} onChange={(v) => onChange(f.key, v)} />
              )}
              {error?.key === f.key
                ? <FieldError>{error.text}</FieldError>
                : unanswered
                ? <FieldError>Answer this to continue.</FieldError>
                : limitProblem(f, answers, idx)
                  ? <FieldError>{limitProblem(f, answers, idx)}</FieldError>
                  : hint(f) && <p className="mt-1 text-[13px] text-soot/72">{hint(f)}</p>}
              {!retired && !readOnly && <NamedItemsWarning section={section} f={f} value={draft[f.key]} />}
            </div>
          );
        };
        if (col.length > 1 || col[0].group) {
          // A group (e.g. T, N, M; or radiology with its scan dates): one column, stacked.
          return <div key={col[0].key} className="grid grid-cols-1 content-start gap-y-4">{col.map(cell)}</div>;
        }
        const f = col[0];
        const wide = f.type === "textarea" || f.type === "multiselect";
        return <div key={f.key} className={wide ? "col-span-full" : ""}>{cell(f)}</div>;
      })}
    </div>
  );
}

/**
 * Section rail + the current section. When the server refuses an answer
 * (`error`), it jumps to the section holding that field.
 */
export function EpisodeForm({ form, draft, saved, onChange, readOnly, error, footer }: {
  form: FormDefinition; draft: Draft; saved: Answers;
  onChange: (key: string, v: DraftValue) => void; readOnly?: boolean;
  error?: { key: string; text: string } | null;
  /** Save buttons etc., under the section. */
  footer?: React.ReactNode;
}) {
  const answers = useMemo(() => answersOf(form, draft), [form, draft]);
  const vis = useMemo(() => visibleKeys(form, answers), [form, answers]);
  const progress = useMemo(() => progressOf(form, answers), [form, answers]);
  const sections = useMemo(
    () => form.sections.filter((s) => !s.retired || s.fields.some((f) => saved[f.key] !== undefined)),
    [form, saved]);
  const [step, setStep] = useState(0);
  const [all, setAll] = useState(false);
  const [picking, setPicking] = useState(false); // phone: the section sheet
  const [ask, setAsk] = useState<number | null>(null); // index of the CCI section while its prompt is open
  // Set when the user tries to go on without a required answer: the fields
  // still unanswered are outlined until they are filled in.
  const [tried, setTried] = useState(false);
  const [askTried, setAskTried] = useState(false); // the same, in the CCI prompt
  const body = useRef<HTMLDivElement | null>(null);

  /** Phone: bring the section to the top, just under the two pinned bars. */
  const toSection = () => window.requestAnimationFrame(() => body.current?.scrollIntoView({ block: "start" }));
  // the desktop rail (and sidebar) appear from xl — keep in step with Shell
  const wide = () => window.matchMedia("(min-width: 1280px)").matches;

  // Jump to the field the server complained about.
  useEffect(() => {
    if (!error) return;
    const i = sections.findIndex((s) => s.fields.some((f) => f.key === error.key));
    if (i >= 0) { setAll(false); setStep(i); }
    window.setTimeout(() => document.getElementById(`field-${error.key}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }, [error, sections]);

  // Fill in what the form implies: a select's default once it shows (e.g.
  // staging laparoscopy "were you involved?" starts on Yes), and the answer
  // to a newer gate question that keeps saved answers shown.
  useEffect(() => {
    if (readOnly) return;
    for (const [k, v] of Object.entries(impliedAnswers(form, answers, vis, CCI_SECTION))) onChange(k, v);
  }, [form, answers, vis, readOnly, onChange]);

  const cur = sections[Math.min(step, sections.length - 1)];
  const stat = (key: string) => progress.sections.find((p) => p.key === key) ?? { filled: 0, total: 0 };
  // The first section still missing a required answer: nobody moves past it.
  const blockAt = readOnly ? -1 : firstIncomplete(sections, answers, vis);
  const missingHere = readOnly || !cur ? [] : missingRequired(cur, answers, vis);
  const move = (i: number) => {
    setTried(false);
    setStep(Math.max(0, Math.min(sections.length - 1, i)));
    // Desktop returns to the top, where the rail is. On a phone the top is the
    // page title and buttons — go to the section itself instead.
    if (wide()) window.scrollTo({ top: 0, behavior: "smooth" });
    else toSection();
  };
  /** Open section `i` with its unanswered required fields outlined, at the first of them. */
  const pointOut = (i: number) => { setStep(i); setTried(true); showMissing(body.current); };
  const go = (i: number) => {
    let to = Math.max(0, Math.min(sections.length - 1, i));
    const blocked = blockAt >= 0 && to > blockAt;
    if (blocked) to = blockAt; // stop at the unanswered required field
    const s = sections[to];
    const asks = !readOnly && s?.key === CCI_SECTION && to !== step && s.fields.every((f) => answers[f.key] === undefined);
    if (blocked && !asks) { pointOut(to); return; }
    move(to);
    if (asks) { setAskTried(false); setAsk(to); }
  };
  const askSection = ask === null ? null : sections[ask];
  const askRequired = askSection ? askSection.fields.filter((f) => f.required && !f.retired && vis.has(f.key)) : [];
  // "No" says no CCI comorbidity, so free text naming one must go to the list instead.
  const namesItem = (f: FormField) => !!askSection && typeof draft[f.key] === "string" && namedItems(askSection, draft[f.key] as string).length > 0;
  const askNamed = askRequired.some(namesItem);
  const askMissing = askRequired.filter((f) => answers[f.key] === undefined);
  /** Close the CCI prompt with the defaults filled in; "No" then moves on. */
  const answerAsk = (none: boolean) => {
    if (ask === null || !askSection) return;
    for (const [k, v] of Object.entries(sectionDefaults(askSection, answers, vis))) onChange(k, v);
    const next = ask + 1;
    setAsk(null);
    // The required answers were given in the prompt, so moving past is allowed.
    if (none && next < sections.length) move(next);
  };
  const tone = progress.percent >= 80 ? "info" : progress.percent >= 40 ? "warn" : "bad";

  const summary = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-soot/75">Progress</span>
        <span className="text-sm font-bold tabular-nums text-ink">{progress.percent}%</span>
      </div>
      <div className="mt-1.5"><Progress value={progress.percent} tone={tone} /></div>
      <p className="mt-1.5 text-[12px] text-soot/72">
        {form.sections.some((s) => s.fields.some((f) => f.required && !f.retired))
          ? <>{progress.filled} of {progress.total} mandatory fields (<span className="text-danger-600">*</span>) answered</>
          : <>{progress.filled}/{progress.total} fields shown so far · nothing is mandatory</>}
      </p>
    </>
  );

  /** The section list — in the desktop rail, and in the phone sheet (roomier rows). */
  const list = (roomy: boolean) => sections.map((s, i) => {
    const st = stat(s.key);
    const done = st.total > 0 && st.filled === st.total;
    const here = !all && i === step;
    return (
      <button key={s.key} onClick={() => { setAll(false); setPicking(false); go(i); }}
        aria-current={here ? "step" : undefined}
        className={"flex w-full items-center gap-2.5 text-left transition-colors " +
          (roomy ? "rounded-xl px-2.5 py-2.5 " : "px-3 py-1.5 touch:py-2.5 ") + (here ? "bg-forest-50" : "hover:bg-cream")}>
        <span className={"flex shrink-0 items-center justify-center rounded-lg text-[12.5px] font-bold " + (roomy ? "h-7 w-7 " : "h-6 w-6 ") +
          (here ? "bg-forest-500 text-white" : done ? "bg-sage-100 text-sage-700" : st.filled > 0 ? "bg-gold-100 text-gold-600" : "bg-cream text-soot/70")}>
          {done && !here ? tick : i + 2}
        </span>
        <span className={"min-w-0 flex-1 truncate " + (roomy ? "text-[15px] " : "text-xs ") + (here ? "font-bold text-forest-600" : "font-medium text-ink")}>
          {s.label}{s.retired ? " (retired)" : ""}
        </span>
        <span className={"tabular-nums text-soot/65 " + (roomy ? "text-[13px]" : "text-[12px]")}>{st.filled}/{st.total}</span>
      </button>
    );
  });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[270px,minmax(0,1fr)]">
      {/* Phones and tablets: where am I, how far along — tap for the section
          list. A direct child of the grid so it stays pinned for the whole
          length of the form. On a sideways phone it pins to the very top. */}
      <div className="sticky top-[var(--sticky-top)] z-20 -mx-4 -mt-1 border-b border-ink/[0.06] bg-cream/95 px-4 pb-2.5 pt-2 backdrop-blur-xl sm:-mx-6 sm:px-6 short:py-1.5 xl:hidden">
        <button type="button" onClick={() => setPicking(true)} aria-haspopup="dialog"
          className="flex min-h-[44px] w-full items-center gap-3 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest-500 text-[13px] font-bold text-white">
            {all ? "All" : step + 2}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[15px] font-semibold text-ink">{all ? "All sections" : cur?.label}</span>
            <span className="mt-0.5 block truncate text-[12.5px] text-soot/75">
              {all ? `${sections.length} sections` : `${step + 2} of ${sections.length + 1}`} · {progress.percent}% done
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-lg border border-ink/10 bg-paper/70 px-2.5 py-1.5 text-[13px] font-semibold text-forest-600">
            <span className="hidden xs:inline">Sections</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </button>
        <div className="mt-2 short:hidden"><Progress value={progress.percent} tone={tone} /></div>
      </div>

      <Modal open={picking} onClose={() => setPicking(false)} title="Sections">
        {summary}
        <nav className="-mx-2 mt-3 grid grid-cols-1 gap-0.5" aria-label="Sections">{list(true)}</nav>
        <button onClick={() => { setAll(!all); setPicking(false); toSection(); }} className="btn-secondary mt-3 w-full">
          {all ? "Back to section by section" : "View all sections"}
        </button>
      </Modal>

      <div className="hidden xl:sticky xl:top-[72px] xl:block">
        <Card padded={false} className="overflow-hidden">
          <div className="border-b border-line px-4 py-3">{summary}</div>
          <nav className="scrollbar-none max-h-[56vh] overflow-y-auto py-1.5" aria-label="Sections">
            {list(false)}
          </nav>
          <div className="border-t border-line p-2">
            <button onClick={() => setAll(!all)} className="btn-secondary w-full !py-1.5 text-xs">
              {all ? "Back to section by section" : "View all sections"}
            </button>
          </div>
        </Card>
      </div>

      {/* scroll-margin: the header (when pinned) plus the section bar */}
      <div ref={body} data-fields className="min-w-0 scroll-mt-[calc(var(--sticky-top)+5.25rem)] space-y-4">
        {all ? sections.map((s, i) => (
          <Card key={s.key}>
            <h3 className="mb-4 border-b border-line pb-2.5 font-display text-base font-bold text-ink">
              <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-forest-50 text-[12.5px] font-bold text-forest-500">{i + 2}</span>
              {s.label}
            </h3>
            <SectionFields section={s} draft={draft} saved={saved} answers={answers} vis={vis} onChange={onChange} readOnly={readOnly} error={error} />
          </Card>
        )) : cur && (
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line pb-3">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-soot/72">Section {step + 2} of {sections.length + 1}<span className="hidden sm:inline"> · demography is on the patient record</span></p>
                <h3 className="mt-0.5 font-display text-lg font-bold text-ink">{cur.label}</h3>
                {cur.help && <p className="mt-0.5 text-[13px] text-soot/75">{cur.help}</p>}
              </div>
              <span className="text-[13px] tabular-nums text-soot/72">{stat(cur.key).filled}/{stat(cur.key).total} recorded</span>
            </div>
            <SectionFields section={cur} draft={draft} saved={saved} answers={answers} vis={vis} onChange={onChange} readOnly={readOnly} error={error}
              missing={tried ? missingHere : undefined} />
            {missingHere.length > 0 && step < sections.length - 1 && (
              <p role="status" className="mt-5 rounded-xl bg-danger-50 px-3 py-2 text-[13px] font-medium text-danger-700">
                Answer {missingHere.map((f) => f.label).join(", ")} to continue.
              </p>
            )}
            <div className="mt-5 flex items-center justify-between gap-2 border-t border-line pt-4">
              <button className="btn-secondary shrink-0" disabled={step === 0} onClick={() => go(step - 1)}>← Back</button>
              {step < sections.length - 1
                ? <button className="btn-secondary min-w-0" aria-disabled={missingHere.length > 0 || undefined}
                    onClick={() => (missingHere.length > 0 ? pointOut(step) : go(step + 1))}><span className="min-w-0 break-words text-left leading-tight">{sections[step + 1].label}</span> →</button>
                : <span className="text-xs font-semibold text-sage-700">Last section</span>}
            </div>
          </Card>
        )}
        {footer}
      </div>

      <Modal open={askSection !== null} onClose={() => answerAsk(false)} title="Comorbidities">
        <p className="font-semibold text-ink">Does the patient have any comorbidities?</p>
        <p className="mt-1 text-[13.5px] text-soot/80">
          Every {askSection?.label ?? "CCI"} item starts as No / None. Answer No to keep them and move on,
          or Yes to go through the list.
        </p>
        {askRequired.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3">
            {askRequired.map((f) => (
              <div key={f.key}>
                <label className="label">{f.label} <span className="text-danger-600">*</span></label>
                <FieldInput f={f} value={draft[f.key]} saved={saved} invalid={askTried && (askMissing.includes(f) || namesItem(f))} onChange={(v) => onChange(f.key, v)} />
                {askTried && askMissing.includes(f)
                  ? <FieldError>Answer this to continue.</FieldError>
                  : hint(f) && <p className="mt-1 text-[13px] text-soot/72">{hint(f)}</p>}
                {askSection && <NamedItemsWarning section={askSection} f={f} value={draft[f.key]} />}
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" className="btn-secondary !border-ink/10" onClick={() => answerAsk(false)}>Yes — fill in the list</button>
          <button type="button" className="btn-primary" aria-disabled={askNamed || askMissing.length > 0 || undefined}
            onClick={(e) => {
              if (askNamed || askMissing.length > 0) { setAskTried(true); showMissing(e.currentTarget); } else answerAsk(true);
            }}>No — continue</button>
        </div>
        {askMissing.length > 0 && (
          <p className="mt-2 text-[12.5px] text-soot/72">Answer {askMissing.map((f) => f.label).join(", ")} first to continue with No.</p>
        )}
      </Modal>
    </div>
  );
}
