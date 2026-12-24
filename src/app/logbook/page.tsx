"use client";

/**
 * Logbook.
 *
 * Each clinical user's own operative logbook: how many of each operation they
 * did, in which role, in the period they pick, one page per centre. The API
 * counts only the cancer records the user owns (an operation on its date of
 * surgery, a staging laparoscopy on its own date) once Last seen is filled;
 * nobody can generate another person's logbook. The counts and files hold no
 * patient data. Benign and bariatric operations, which no cancer record holds,
 * are entered here per patient (components/LogbookPatients).
 * Spec: mugis-backend docs/superpowers/specs/2026-12-21-logbook-design.md and
 * 2026-12-24-logbook-benign-bariatric-design.md
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTitle } from "@/lib/useTitle";
import { useSession } from "@/lib/session";
import { api, errorText, loadErrorDictionary, type Logbook, type LogbookPage, type LogbookPatients, type LogbookRow } from "@/lib/api";
import { useRequired } from "@/lib/useRequired";
import { Card, EmptyState, Field, PageHeader, Table, Td, Th } from "@/components/ui";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { LogbookPatientList } from "@/components/LogbookPatients";

type Year = "none" | "1" | "2" | "3";
const YEARS: { value: Year; label: string }[] = [
  { value: "none", label: "Not shown" },
  { value: "1", label: "Year 1" },
  { value: "2", label: "Year 2" },
  { value: "3", label: "Year 3" },
];

function isoToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function LogbookPage() {
  useTitle("Logbook");
  const { session } = useSession();
  if (!session) return null;
  if (session.role === "admin") {
    return (
      <>
        <PageHeader title="Logbook" />
        <EmptyState title="The logbook is for clinical roles" hint="It counts the operations in the cancer records a doctor owns." />
      </>
    );
  }
  return <OwnLogbook />;
}

function OwnLogbook() {
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(isoToday());
  const [year, setYear] = useState<Year>("none");
  const [book, setBook] = useState<Logbook | null>(null);
  const [people, setPeople] = useState<LogbookPatients | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"show" | "pdf" | "xlsx" | null>(null);

  const badRange = !from || !to || from > to;
  const wrongOrder = !!from && !!to && from > to;
  const { tried, check } = useRequired();

  /** Counts the period; false when that failed. */
  const show = useCallback(async (f: string, t: string): Promise<boolean> => {
    setBusy("show");
    setError(null);
    try {
      const [b, p] = await Promise.all([api.logbook(f, t), api.logbookPatients(f, t)]);
      setBook(b);
      setPeople(p);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  // First visit: this year so far.
  useEffect(() => { loadErrorDictionary(); show(from, to); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const download = async (format: "pdf" | "xlsx") => {
    setBusy(format);
    setError(null);
    try {
      const { blob, filename } = await api.logbookFile(from, to, format, year === "none" ? "" : year);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Revoking at once can cancel the download in some browsers (as on Data export).
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const skipped = book ? book.skipped.no_date + book.skipped.no_last_seen + book.skipped.no_role : 0;
  // The logbook on screen matches the dates chosen only after Show.
  const stale = book !== null && (book.from !== from || book.to !== to);

  return (
    <>
      <PageHeader
        title="Logbook"
        subtitle="Your own operations, counted from the cancer records you own and the benign and bariatric operations you add below. Choose the period to count, then show or download it."
      />

      <Card className="mb-5">
        <form
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end"
          onSubmit={(e) => { e.preventDefault(); if (check(!badRange, e.currentTarget)) show(from, to); }}
        >
          <Field label="From">
            <DatePicker value={from} onChange={setFrom} invalid={tried && (!from || wrongOrder)} />
          </Field>
          <Field label="To">
            <DatePicker value={to} onChange={setTo} invalid={tried && (!to || wrongOrder)} />
          </Field>
          <Field label="Year of training" hint="Printed on the PDF and Excel only.">
            <Select<Year> value={year} onChange={setYear} options={YEARS} ariaLabel="Year of training" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary" disabled={busy !== null} aria-disabled={badRange || undefined}>
              {busy === "show" ? "Counting…" : "Show"}
            </button>
            <button type="button" className="btn-secondary" disabled={busy !== null} aria-disabled={badRange || undefined} onClick={(e) => { if (check(!badRange, e.currentTarget)) download("pdf"); }}>
              {busy === "pdf" ? "Preparing…" : "Download PDF"}
            </button>
            <button type="button" className="btn-secondary" disabled={busy !== null} aria-disabled={badRange || undefined} onClick={(e) => { if (check(!badRange, e.currentTarget)) download("xlsx"); }}>
              {busy === "xlsx" ? "Preparing…" : "Download Excel"}
            </button>
          </div>
        </form>
        {badRange && <p className="mt-3 text-sm text-danger-700">Choose a start date on or before the end date.</p>}
        {error && <p className="mt-3 text-sm text-danger-700" role="alert">{error}</p>}
      </Card>

      {book && (
        <div className={stale ? "opacity-60" : ""}>
          {stale && <p className="mb-3 text-sm text-ink/70">The dates changed: press Show to count the new period.</p>}
          <p className="mb-3 text-sm text-ink/70">
            <span className="font-medium text-ink">{book.candidate}</span> ({book.role}) · Supervisor: {book.supervisor ?? "—"} · {book.period}
          </p>
          {skipped > 0 && (
            <p className="mb-4 rounded-lg bg-gold-500/10 px-3 py-2 text-sm text-goldink">
              Not counted: {[
                book.skipped.no_date && `${book.skipped.no_date} without a date`,
                book.skipped.no_last_seen && `${book.skipped.no_last_seen} without Last seen`,
                book.skipped.no_role && `${book.skipped.no_role} without Role`,
              ].filter(Boolean).join(" · ")}. Fill these in on the records to count them.
            </p>
          )}
          {people && (
            <LogbookPatientList data={people} from={book.from} to={book.to} onChanged={() => show(book.from, book.to)} />
          )}
          {book.pages.length === 0 ? (
            <EmptyState title="No operations recorded in this period." hint="Operations in cancer records count on their date of surgery, once Role and Last seen are filled in." />
          ) : (
            <div className="space-y-6">
              {book.pages.map((p) => <CentrePage key={p.centre_id} page={p} columns={book.columns} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function CentrePage({ page, columns }: { page: LogbookPage; columns: string[] }) {
  const span = columns.length + 1;
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-ink">{page.centre_name}</h2>
      <Table
        minWidth={820}
        head={
          <tr>
            <Th>Procedure</Th>
            {columns.map((c) => <Th key={c} align="right" w="11%">{c}</Th>)}
          </tr>
        }
      >
        {page.blocks.map((b) => (
          <React.Fragment key={b.title}>
            <tr className="bg-forest-50/70">
              <td colSpan={span} className="td text-xs font-semibold tracking-wide text-forest-700">{b.title}</td>
            </tr>
            {b.rows.map((r) => <Line key={`${r.label}|${r.method}`} row={r} />)}
            {b.other.length > 0 && (
              <>
                <tr>
                  <td colSpan={span} className="td text-xs italic text-ink/60">Other recorded procedures</td>
                </tr>
                {b.other.map((r) => (
                  <Line key={`o|${r.label}|${r.method}`} row={{ ...r, label: r.method ? `${r.label} — ${r.method}` : r.label, method: "" }} other />
                ))}
              </>
            )}
          </React.Fragment>
        ))}
      </Table>
    </section>
  );
}

function Line({ row, other = false }: { row: LogbookRow; other?: boolean }) {
  const strong = !row.sub && !other;
  return (
    <tr>
      <Td className={row.sub ? "pl-8 text-ink/80" : strong ? "font-semibold" : ""}>{row.sub ? row.method : row.label}</Td>
      {row.counts.map((n, i) => (
        <Td key={i} align="right" className={`tabular-nums ${n === 0 ? "text-ink/35" : ""} ${strong ? "font-semibold" : ""}`}>{n}</Td>
      ))}
      <Td align="right" className="font-semibold tabular-nums">{row.total}</Td>
    </tr>
  );
}
