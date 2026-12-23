/**
 * The rules a cancer-episode form follows on screen. They mirror the
 * backend's form engine (mugis-backend internal/forms) so what the user sees
 * — which fields show, the progress — matches what the server will accept
 * and report. The server stays the authority: it validates every save.
 *
 *  - A field with `show_if` shows only while the named earlier field is shown
 *    and has an answer that is (`in`) / is not (`not_in`) listed.
 *  - Retired fields and options are not offered for new entry; an answer
 *    already saved with one is still shown.
 *  - Progress overall counts the mandatory (required) live fields currently
 *    shown — 100% once all are answered; a form with no required field is
 *    measured on every field. Per section it counts every live field shown.
 *  - A `required` field holds the user in its section until it is answered
 *    (saving is still allowed); a select's `default` is what the screen
 *    pre-fills when it fills a section in.
 *  - A `computed` field is worked out from datetime fields (operating time,
 *    date of surgery) — shown read-only, never sent.
 */
import type { Answer, Answers, EpisodeProgress, FormDefinition, FormField, FormOption, FormSection } from "@/lib/api";

/** What an input holds while editing: numbers stay text until saved. */
export type DraftValue = string | string[];
export type Draft = Record<string, DraftValue>;

export function fieldsOf(form: FormDefinition): FormField[] {
  return form.sections.flatMap((s) => s.fields);
}

export function fieldIndex(form: FormDefinition): Map<string, FormField> {
  return new Map(fieldsOf(form).map((f) => [f.key, f]));
}

function chosen(v: Answer | undefined): string[] {
  if (v === undefined) return [];
  if (Array.isArray(v)) return v;
  return [String(v)];
}

/** Keys of the fields whose condition holds for these answers. */
export function visibleKeys(form: FormDefinition, a: Answers): Set<string> {
  const vis = new Set<string>();
  for (const f of fieldsOf(form)) {
    const c = f.show_if;
    if (!c) { vis.add(f.key); continue; }
    if (!vis.has(c.field)) continue;
    const picked = chosen(a[c.field]);
    if (picked.length === 0) continue;
    const listed = c.in ?? c.not_in ?? [];
    const hit = picked.some((v) => listed.includes(v));
    if (hit === (c.in !== undefined && c.in.length > 0)) vis.add(f.key);
  }
  return vis;
}

/** Same counting as the server: mandatory shown fields overall; every live shown field per section. */
export function progressOf(form: FormDefinition, a: Answers): EpisodeProgress {
  const vis = visibleKeys(form, a);
  const out: EpisodeProgress = { filled: 0, total: 0, percent: 0, sections: [] };
  let anyRequired = false, allFilled = 0, allTotal = 0;
  for (const s of form.sections) {
    if (s.retired) continue;
    let filled = 0, total = 0;
    for (const f of s.fields) {
      if (f.retired) continue;
      anyRequired ||= !!f.required;
      if (!vis.has(f.key)) continue;
      const answered = a[f.key] !== undefined;
      total++;
      if (answered) filled++;
      if (f.required) { out.total++; if (answered) out.filled++; }
    }
    allFilled += filled; allTotal += total;
    out.sections.push({ key: s.key, filled, total });
  }
  if (!anyRequired) { out.filled = allFilled; out.total = allTotal; }
  out.percent = out.total ? Math.floor((out.filled * 100) / out.total) : 0;
  return out;
}

/** Options to offer: the live ones, plus a retired one already chosen. */
export function offeredOptions(f: FormField, current: string[]): FormOption[] {
  return (f.options ?? []).filter((o) => !o.retired || current.includes(o.value));
}

export function draftFrom(a: Answers): Draft {
  const d: Draft = {};
  for (const [k, v] of Object.entries(a)) d[k] = Array.isArray(v) ? [...v] : String(v);
  return d;
}

/** The answer a draft value stands for; null when empty. */
export function toAnswer(f: FormField, v: DraftValue | undefined): Answer | null {
  if (v === undefined) return null;
  if (f.type === "multiselect") return Array.isArray(v) && v.length ? v : null;
  const s = (Array.isArray(v) ? v.join(",") : v).trim();
  if (s === "") return null;
  if (f.type === "number") {
    const n = Number(s);
    return Number.isFinite(n) ? n : s; // the server explains a non-number
  }
  return s;
}

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Minutes from one "YYYY-MM-DDTHH:MM" to another (wall-clock, as the server counts). */
function minutesBetween(from: string, to: string): number {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
  return (ms(to) - ms(from)) / 60000;
}

/**
 * What a computed field works out to from these answers: a value; null when
 * its sources are answered but don't give one (end not after start, over the
 * max), or when some but not all are answered; undefined when none is (a value
 * saved before the field was computed then stands, as on the server).
 */
export function computedAnswer(f: FormField, a: Answers): Answer | null | undefined {
  const c = f.computed;
  if (!c) return undefined;
  const src = [c.from, ...(c.to ? [c.to] : [])].map((k) => a[k]);
  if (src.every((v) => v === undefined)) return undefined;
  if (!src.every((v) => typeof v === "string" && DATETIME_RE.test(v))) return null;
  const [from, to] = src as string[];
  if (c.kind === "date_of") return from.slice(0, 10);
  const m = minutesBetween(from, to);
  return m > 0 && (f.max === undefined || m <= f.max) ? m : null;
}

/** The draft as answers — for live visibility and progress. Computed fields are worked out. */
export function answersOf(form: FormDefinition, d: Draft): Answers {
  const idx = fieldIndex(form);
  const out: Answers = {};
  for (const [k, v] of Object.entries(d)) {
    const f = idx.get(k);
    const a = f ? toAnswer(f, v) : (v as Answer);
    if (a !== null) out[k] = a;
  }
  for (const f of idx.values()) {
    const v = computedAnswer(f, out);
    if (v === null) delete out[f.key];
    else if (v !== undefined) out[f.key] = v;
  }
  return out;
}

function same(a: Answer | null | undefined, b: Answer | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

/**
 * What to send: only answers that changed. A field the draft hides is not
 * sent with a value (the server would refuse it); if it had a saved answer it
 * is cleared, as the server would on save anyway.
 */
export function changesOf(form: FormDefinition, saved: Answers, d: Draft): Record<string, Answer | null> {
  const idx = fieldIndex(form);
  const next = answersOf(form, d);
  const vis = visibleKeys(form, next);
  const out: Record<string, Answer | null> = {};
  for (const k of new Set([...Object.keys(saved), ...Object.keys(d)])) {
    const f = idx.get(k);
    if (!f) continue; // not on this form — leave it to the server
    if (f.computed) continue; // the server works it out
    const now = vis.has(k) ? toAnswer(f, d[k]) : null;
    if (!same(now, saved[k])) out[k] = now;
  }
  return out;
}

/** An invalid_episode_answer message names the field: "invalid answer: height: must be at most 250". */
export function answerError(message: string): { key: string; text: string } | null {
  const m = /^invalid answer: ([a-z][a-z0-9_]*): (.+)$/.exec(message);
  return m ? { key: m[1], text: m[2] } : null;
}

/** "2026-11-03" → "03 Nov 2026", as the date picker shows it. */
function dayText(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Human text for an answer, for read-only display. */
export function answerText(f: FormField, v: Answer | undefined): string {
  if (v === undefined) return "—";
  const label = (x: string) => f.options?.find((o) => o.value === x)?.label ?? x;
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (f.type === "select") return label(String(v));
  if (f.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return dayText(String(v));
  if (f.type === "datetime" && DATETIME_RE.test(String(v))) return `${dayText(String(v).slice(0, 10))}, ${String(v).slice(11)}`;
  if (f.computed?.kind === "minutes_between" && typeof v === "number") {
    const h = Math.floor(v / 60), m = v % 60;
    return h ? `${v} min (${h} h${m ? ` ${m} min` : ""})` : `${v} min`;
  }
  return f.unit ? `${v} ${f.unit}` : String(v);
}

/** Required, live, shown fields of a section that have no answer yet. */
export function missingRequired(s: FormSection, a: Answers, vis: Set<string>): FormField[] {
  if (s.retired) return [];
  return s.fields.filter((f) => f.required && !f.retired && vis.has(f.key) && a[f.key] === undefined);
}

/** Index of the first section still missing a required answer, or -1. */
export function firstIncomplete(sections: FormSection[], a: Answers, vis: Set<string>): number {
  return sections.findIndex((s) => missingRequired(s, a, vis).length > 0);
}

/** The defaults of a section's live, shown, unanswered select fields. */
export function sectionDefaults(s: FormSection, a: Answers, vis: Set<string>): Draft {
  const out: Draft = {};
  if (s.retired) return out;
  for (const f of s.fields) {
    if (f.default && !f.retired && vis.has(f.key) && a[f.key] === undefined) out[f.key] = f.default;
  }
  return out;
}

/**
 * Answers the screen fills in by itself for shown, live, unanswered selects
 * outside the CCI section (which has its own prompt):
 *  - a question asked on a record that already holds answers it now gates
 *    (e.g. "were you involved?" or "Has the surgical HPE come back?", added
 *    after those answers were saved) takes the option that keeps them shown,
 *    so they are not lost at the next save;
 *  - otherwise the field's `default` (e.g. Yes, or the only live option).
 * Returns at most one pass; filling a gate can show fields with defaults of
 * their own, which the next pass fills.
 */
export function impliedAnswers(form: FormDefinition, a: Answers, vis: Set<string>, skipSection?: string): Draft {
  const out: Draft = {};
  for (const s of form.sections) {
    if (s.retired || s.key === skipSection) continue;
    for (const f of s.fields) {
      if (f.type !== "select" || f.retired || !vis.has(f.key) || a[f.key] !== undefined) continue;
      const live = (v: string) => (f.options ?? []).some((o) => o.value === v && !o.retired);
      const keeps = fieldsOf(form).find((d) => d.show_if?.field === f.key && d.show_if.in?.some(live) && a[d.key] !== undefined);
      const v = keeps?.show_if?.in?.find(live) ?? f.default;
      if (v) out[f.key] = v;
    }
  }
  return out;
}

/** Today in Malaysia (UTC+8, the registry's time zone) plus n days, as YYYY-MM-DD. */
export function malaysiaDay(plusDays = 0): string {
  const t = new Date(Date.now() + 8 * 60 * 60 * 1000);
  t.setUTCDate(t.getUTCDate() + plusDays);
  return t.toISOString().slice(0, 10);
}

/** The last day a date field accepts, from its max_days_ahead; undefined when any day is fine. */
export function lastAllowedDay(f: FormField): string | undefined {
  return f.max_days_ahead === undefined ? undefined : malaysiaDay(f.max_days_ahead);
}

/**
 * Why a number breaks its not_more_than (e.g. nodes positive above nodes
 * harvested), as the server words it; null when it doesn't.
 */
export function limitProblem(f: FormField, a: Answers, idx: Map<string, FormField>): string | null {
  if (!f.not_more_than) return null;
  const v = a[f.key], limit = a[f.not_more_than];
  if (typeof v !== "number" || typeof limit !== "number" || v <= limit) return null;
  return `Cannot be more than ${idx.get(f.not_more_than)?.label ?? f.not_more_than} (${limit}).`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The items of a section (those with aliases, e.g. the CCI list) that a
 * free-text answer names, by label or alias, whole words, any case.
 */
export function namedItems(section: FormSection, text: string): FormField[] {
  const t = text.toLowerCase();
  if (!t.trim()) return [];
  return section.fields.filter((f) => !f.retired && f.aliases?.length && [f.label, ...f.aliases].some((name) =>
    new RegExp(`(^|[^a-z0-9])${escapeRe(name.toLowerCase())}($|[^a-z0-9])`).test(t)));
}
