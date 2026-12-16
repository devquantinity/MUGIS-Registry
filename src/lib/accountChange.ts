import { API_ROLE_LABELS, type AccountChange, type CentreRef } from "@/lib/api";

const centreLabel = (c: CentreRef) => c.name || c.code;

/** One line saying what a change request asks for. */
export function changeSummary(r: AccountChange): string {
  if (r.kind === "role") {
    return `${API_ROLE_LABELS[r.from_role]} to ${r.to_role ? API_ROLE_LABELS[r.to_role] : "Consultant"} at ${centreLabel(r.centre)}`;
  }
  return r.mode === "join" ? `Join ${centreLabel(r.centre)}` : `Move to ${centreLabel(r.centre)}`;
}

/** What happens to the current centres, for a centre request. */
export function changeDetail(r: AccountChange): string | null {
  if (r.kind !== "centre") return null;
  const from = r.from_centres.map(centreLabel).join(", ") || "none";
  return r.mode === "join"
    ? `Keeps ${from}; ${centreLabel(r.centre)} becomes the main centre.`
    : `Leaves ${from}.`;
}

export const CHANGE_STATUS: Record<AccountChange["status"], { label: string; tone: "warn" | "ok" | "bad" | "muted" }> = {
  pending: { label: "Waiting", tone: "warn" },
  approved: { label: "Approved", tone: "ok" },
  rejected: { label: "Not approved", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

/** Tell the sidebar badge to recount. */
export function changeRequestsChanged() {
  window.dispatchEvent(new Event("mugis:change-requests-changed"));
}
