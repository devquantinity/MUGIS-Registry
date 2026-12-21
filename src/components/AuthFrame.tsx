"use client";

import Image from "next/image";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";

/* ---- inline icons ---------------------------------------------------- */
const Shield = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.3-7.5 9.5-4.4-1.2-7.5-4.9-7.5-9.5V6L12 3Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);
const Trail = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 21a9 9 0 1 0-9-9" />
    <path d="M3 3v4.5h4.5" />
    <path d="M12 7.5V12l3 1.8" />
  </svg>
);

/* ---- right-hand panel: deep green, gold accents, a slow grid and mark -- */
function VisualPanel() {
  const [centres, setCentres] = useState<number | null>(null);
  useEffect(() => {
    api.centres().then((c) => setCentres(c.length)).catch(() => setCentres(null));
  }, []);
  return (
    <aside aria-label="About the registry" className="hidden lg:sticky lg:top-0 lg:block lg:h-app lg:p-3">
      <div className="auth-panel relative flex h-full overflow-hidden rounded-[28px]">
        <div aria-hidden className="auth-grid pointer-events-none absolute inset-0" />
        <div aria-hidden className="auth-spin pointer-events-none absolute -bottom-28 -right-24 opacity-[0.09]">
          <Image src="/mugis-mark.png" alt="" width={390} height={390} />
        </div>

        <div className="relative flex min-w-0 flex-1 flex-col justify-center px-12 py-12 xl:px-16">
          <h2 className="min-w-0 break-words text-3xl font-semibold leading-[1.1] tracking-tight [text-wrap:balance] xl:text-4xl">
            Malaysian Upper GI
            <span className="block text-gold-300">Cancer Registry</span>
          </h2>
          <p className="mt-5 max-w-md text-sm text-forest-100">
            The national registry for oesophageal, gastric and GIST cases across MUGIS centres.
          </p>

          <dl className="mt-10 grid max-w-md grid-cols-2 gap-3">
            <div className="auth-tile px-5 py-4">
              <dt className="text-xs text-forest-100">Cancer types</dt>
              <dd className="mt-1 text-3xl font-semibold tabular-nums">4</dd>
            </div>
            <div className="auth-tile px-5 py-4">
              <dt className="text-xs text-forest-100">Centres</dt>
              <dd className="mt-1 text-3xl font-semibold tabular-nums">{centres ?? "—"}</dd>
            </div>
          </dl>

          <ul className="auth-tile mt-3 grid max-w-md gap-4 px-5 py-5 text-xs">
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-400/15 text-gold-300">
                <Shield className="h-5 w-5" />
              </span>
              <span>Confidential. You see only your own records.</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-400/15 text-gold-300">
                <Trail className="h-5 w-5" />
              </span>
              <span>Every entry and edit is kept in an audit trail.</span>
            </li>
          </ul>
        </div>
      </div>
    </aside>
  );
}

/* ---- the frame every signed-out screen shares ------------------------- */
export default function AuthFrame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  // Menus (Select) are portalled to <body>, outside the wrapper below, so
  // <html> carries the palette too while a signed-out screen is showing.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("auth-green");
    return () => root.classList.remove("auth-green");
  }, []);

  return (
    <div className="auth-green min-h-app bg-cream lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="relative flex min-h-app min-w-0 flex-col overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -left-32 -top-40 h-[26rem] w-[26rem] rounded-full bg-forest-200/45 blur-[120px]" />
          <div className="absolute -bottom-40 -right-24 h-[22rem] w-[22rem] rounded-full bg-gold-300/30 blur-[120px]" />
        </div>

        <div className="relative px-5 pt-6 sm:px-10">
          <Link href="/" className="inline-block">
            <Image
              src="/mugis-logo.png"
              alt="MUGIS — Malaysian Upper Gastrointestinal Surgical Society"
              width={560}
              height={150}
              priority
              className="h-11 w-auto"
            />
          </Link>
        </div>

        <main className="relative flex flex-1 items-center justify-center px-4 py-8 sm:px-10">
          <div className={"w-full rounded-3xl border border-paper bg-paper/90 p-6 shadow-raised sm:p-9 " + (wide ? "max-w-xl" : "max-w-md")}>
            {children}
          </div>
        </main>

        <p className="relative px-5 pb-6 text-center text-[13px] text-soot sm:px-10">
          © 2026 Malaysian Upper Gastrointestinal Surgical Society
        </p>
      </div>

      <VisualPanel />
    </div>
  );
}

/* ---- small shared pieces --------------------------------------------- */
export function FormError({ children }: { children: React.ReactNode }) {
  // Children may be [null, false]; toArray drops those, so render only real content.
  if (!React.Children.toArray(children).some((c) => c !== "")) return null;
  return (
    <p role="alert" className="mt-4 rounded-xl border border-danger-200 bg-danger-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-danger-700">
      {children}
    </p>
  );
}

export function FormNotice({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p className="mt-4 rounded-xl border border-gold-300/60 bg-gold-100/60 px-3 py-2.5 text-[13.5px] leading-relaxed text-goldink/80">
      {children}
    </p>
  );
}

export function Spinner() {
  return (
    <svg aria-hidden className="animate-spin motion-reduce:animate-none" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

/** Reads one query parameter after mount (no Suspense boundary needed). */
export function useQueryParam(name: string): string | null | undefined {
  const [v, setV] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setV(new URLSearchParams(window.location.search).get(name));
  }, [name]);
  return v;
}

/** Password rules, as the backend enforces them. */
export function passwordProblems(p: string): string[] {
  const out: string[] = [];
  if (p.length < 12) out.push("at least 12 characters");
  if (!/[A-Z]/.test(p)) out.push("an uppercase letter");
  if (!/[a-z]/.test(p)) out.push("a lowercase letter");
  if (!/[0-9]/.test(p)) out.push("a number");
  return out;
}
