"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTitle } from "@/lib/useTitle";
import { CLINICAL, useSession } from "@/lib/session";
import { api, ApiError, errorText } from "@/lib/api";
import { Card, EmptyState, PageHeader } from "@/components/ui";

/**
 * Where a patient's registry card leads. The phone camera opens this page;
 * the app asks the user to sign in first if they are not (nothing about the
 * patient is shown before). A doctor who may see the patient goes straight
 * to the record. Anyone else can ask the patient's doctor for access, without
 * learning which record it is until they approve.
 */
export default function ScanCardPage() {
  useTitle("Patient card");
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { session } = useSession();
  const clinical = !!session && CLINICAL.includes(session.role);
  const [state, setState] = useState<"loading" | "request" | "error">("loading");
  const [error, setError] = useState<{ title: string; hint: string } | null>(null);

  useEffect(() => {
    if (!clinical) return;
    let live = true;
    api.scanPatientQRCode(code)
      .then((s) => {
        if (!live) return;
        if (s.visible && s.patient_id) router.replace(`/patients/${s.patient_id}`);
        else setState("request");
      })
      .catch((e) => {
        if (!live) return;
        const reason = e instanceof ApiError ? e.reason : "";
        setError({
          title: reason === "qr_code_replaced" ? "This card has been replaced" : reason === "qr_code_not_found" ? "Card not recognised" : "Could not open the card",
          hint: errorText(e),
        });
        setState("error");
      });
    return () => { live = false; };
  }, [clinical, code, router]);

  if (session && !clinical) {
    return (
      <div>
        <PageHeader title="Patient card" />
        <EmptyState title="Patient records are for clinicians" hint="A System Admin account has no access to patient data." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Patient card" />
      {state === "loading" && <Card><p className="text-sm text-soot/72">Opening the patient…</p></Card>}
      {state === "error" && error && (
        <EmptyState title={error.title} hint={error.hint}
          action={<Link href="/patients" className="btn-secondary">Go to Patients</Link>} />
      )}
      {state === "request" && <RequestFromCard code={code} />}
    </div>
  );
}

/** The card is valid but the patient is not yours to see: ask their doctor. */
function RequestFromCard({ code }: { code: string }) {
  const [permission, setPermission] = useState<"view" | "edit">("view");
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setState("busy"); setError(null);
    try {
      await api.requestAccessByQRCode(code, permission, reason.trim());
      setState("sent");
      window.dispatchEvent(new Event("mugis:access-requests-changed"));
    } catch (e) {
      setError(errorText(e));
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <Card className="max-w-xl">
        <p className="text-sm font-semibold text-ink">Request sent</p>
        <p className="mt-1 text-sm text-soot">
          The patient&apos;s doctor has been emailed. You will be emailed when they decide; track it under{" "}
          <Link href="/patients/access-requests" className="font-semibold text-forest-600 underline underline-offset-2">Access Requests</Link>.
        </p>
      </Card>
    );
  }

  return (
    <Card className="max-w-xl">
      <p className="text-sm font-semibold text-ink">This patient is in the registry</p>
      <p className="mt-1 text-sm text-soot">
        You can&apos;t see this patient yet. Ask the doctor who registered them for access; if that doctor has left,
        a Head of Department of their centre decides. The record opens for you once the request is approved.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-2 text-[13.5px] text-ink">
        <label className="flex items-center gap-2.5 touch:min-h-[44px]">
          <input type="radio" name="card-permission" checked={permission === "view"} onChange={() => setPermission("view")} />
          View — see the patient&apos;s details and cancer records
        </label>
        <label className="flex items-center gap-2.5 touch:min-h-[44px]">
          <input type="radio" name="card-permission" checked={permission === "edit"} onChange={() => setPermission("edit")} />
          View and edit — also update the patient and continue the cancer records
        </label>
      </div>
      <label className="label mt-4" htmlFor="card-reason">Reason (optional)</label>
      <input id="card-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
        placeholder="e.g. Patient attended my clinic" />
      {error && <p className="mt-3 text-[13.5px] text-danger-700">{error}</p>}
      <div className="mt-4 flex justify-end">
        <button className="btn-primary" onClick={send} disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Request access"}</button>
      </div>
    </Card>
  );
}
