"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { api, errorText, type PatientQRCode } from "@/lib/api";
import { Card, Modal, SectionTitle } from "@/components/ui";

/** The link a card's QR holds: this site's scan page for the code. */
export function qrLink(code: string): string {
  return `${window.location.origin}/q/${code}`;
}

/**
 * The patient's registry card: a QR code the patient carries between
 * centres. Scanning it opens the record for a doctor who may see it, or lets
 * them ask for access; it shows nothing to anyone not signed in to the
 * registry. Shown to the owner and doctors with full access; the owner can
 * replace it when a card is lost.
 */
export default function PatientQRCard({ patientId, canReplace }: { patientId: string; canReplace: boolean }) {
  const [card, setCard] = useState<PatientQRCode | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);

  useEffect(() => {
    let live = true;
    api.patientQRCode(patientId)
      .then((c) => { if (live) setCard(c); })
      .catch((e) => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [patientId]);

  useEffect(() => {
    let live = true;
    setQr(null);
    if (card) QRCode.toDataURL(qrLink(card.code), { margin: 1, width: 320, errorCorrectionLevel: "M" }).then((u) => { if (live) setQr(u); });
    return () => { live = false; };
  }, [card]);

  return (
    <Card>
      <SectionTitle>Registry card</SectionTitle>
      {error ? (
        <p className="text-[13.5px] text-danger-700">{error}</p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="flex h-[104px] w-[104px] shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1.5">
              {qr
                // A data: URL made in the browser; next/image adds nothing here.
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={qr} alt={card ? `QR code for patient ${card.registry_no}` : ""} width={92} height={92} />
                : <span className="text-[12px] text-soot/60">Loading…</span>}
            </div>
            <p className="text-[13px] leading-snug text-soot/80">
              Print this card for the patient. A registry doctor who scans it opens this record, or asks you for access.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary !min-h-0 px-3.5 py-1.5 text-[13.5px] touch:!min-h-[44px]" disabled={!card || !qr}
              onClick={() => card && qr && printCard(card, qr)}>Print card</button>
            <button className="btn-secondary !min-h-0 px-3.5 py-1.5 text-[13.5px] touch:!min-h-[44px]" disabled={!card || !qr}
              onClick={() => card && qr && downloadCard(card, qr)}>Download</button>
            {canReplace && (
              <button className="btn-ghost !min-h-0 px-3 py-1.5 text-[13.5px] touch:!min-h-[44px]" disabled={!card}
                onClick={() => setReplacing(true)}>Replace code</button>
            )}
          </div>
        </>
      )}
      <ReplaceDialog open={replacing} patientId={patientId} onClose={() => setReplacing(false)}
        onReplaced={(c) => { setCard(c); setReplacing(false); }} />
    </Card>
  );
}

/** For a lost card: a new code; the old card stops working at once. */
function ReplaceDialog({ open, patientId, onClose, onReplaced }: {
  open: boolean; patientId: string; onClose: () => void; onReplaced: (c: PatientQRCode) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) setError(null); }, [open]);

  async function replace() {
    setBusy(true); setError(null);
    try {
      onReplaced(await api.replacePatientQRCode(patientId));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Replace the registry card">
      <p className="text-sm text-soot">
        Use this when the patient has lost their card. The patient gets a new code, and the old card stops working at once:
        anyone who scans it is told to ask for the new card. Print the new card for the patient afterwards.
      </p>
      {error && <p className="mt-3 text-[13.5px] text-danger-700">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn-primary" onClick={replace} disabled={busy}>{busy ? "Replacing…" : "Replace code"}</button>
      </div>
    </Modal>
  );
}

const CARD_TITLE = "Malaysian Upper GI Cancer Registry";
const CARD_NOTE = "Show this card to your doctor at each visit.";

/**
 * Opens the card on its own page, sized like an ID card (85.6 × 54 mm), and
 * prints it. Only the registry number is on it: a lost card says nothing
 * about who the patient is.
 */
function printCard(card: PatientQRCode, qr: string) {
  const w = window.open("", "_blank", "width=480,height=420");
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Registry card ${esc(card.registry_no)}</title>
<style>
  @page { size: 85.6mm 54mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1c1a17; }
  .card { width: 85.6mm; height: 54mm; padding: 4mm; display: flex; gap: 3.5mm; align-items: center;
          border: 0.3mm solid #d8d2c4; border-radius: 3mm; }
  .qr { width: 38mm; height: 38mm; flex: none; }
  .logo { width: 9mm; height: 9mm; }
  .t { font-size: 2.9mm; font-weight: 700; line-height: 1.25; margin: 1.5mm 0 0; }
  .no { font-family: ui-monospace, Menlo, monospace; font-size: 3.6mm; font-weight: 700; margin: 2.5mm 0 0; letter-spacing: 0.1mm; }
  .n { font-size: 2.4mm; color: #5a554c; margin: 2mm 0 0; line-height: 1.3; }
  @media screen { body { padding: 16px; background: #f4f1ea; } .card { background: #fff; } }
</style></head><body>
<div class="card">
  <img class="qr" src="${qr}" alt="QR code">
  <div>
    <img class="logo" src="${window.location.origin}/mugis-mark.png" alt="">
    <p class="t">${CARD_TITLE}</p>
    <p class="no">${esc(card.registry_no)}</p>
    <p class="n">${CARD_NOTE}</p>
  </div>
</div>
<script>window.onload = function () { window.focus(); window.print(); };</script>
</body></html>`);
  w.document.close();
}

/** The same card as a PNG, to save or send to a printer later. */
async function downloadCard(card: PatientQRCode, qr: string) {
  const W = 1012, H = 638; // 85.6 × 54 mm at 300 dpi
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const load = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image(); img.onload = () => ok(img); img.onerror = fail; img.src = src;
  });
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#d8d2c4"; ctx.lineWidth = 4; ctx.strokeRect(2, 2, W - 4, H - 4);
  const code = await load(qr);
  ctx.drawImage(code, 48, 95, 448, 448);
  try { ctx.drawImage(await load("/mugis-mark.png"), 536, 110, 106, 106); } catch { /* card works without the logo */ }
  ctx.fillStyle = "#1c1a17";
  ctx.font = "700 34px system-ui, sans-serif";
  ctx.fillText("Malaysian Upper GI", 536, 268);
  ctx.fillText("Cancer Registry", 536, 310);
  ctx.font = "700 42px ui-monospace, Menlo, monospace";
  ctx.fillText(card.registry_no, 536, 392);
  ctx.fillStyle = "#5a554c";
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText("Show this card to your", 536, 456);
  ctx.fillText("doctor at each visit.", 536, 492);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `registry-card-${card.registry_no}.png`;
  a.click();
}
