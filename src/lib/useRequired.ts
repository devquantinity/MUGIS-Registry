import { useCallback, useState } from "react";

/** What marks a control as missing: inputs use aria-invalid; dropdowns, dates and groups, which are buttons, use data-invalid. */
const MARKED = '[aria-invalid="true"], [data-invalid="true"]';
const FOCUSABLE = "button, input, select, textarea";

/**
 * Bring the first marked field into view and focus it, once React has drawn
 * the marks. Looks inside `root`, or the form or dialog around it.
 */
export function showMissing(from?: Element | null) {
  const root = from?.closest("form, [role=dialog], [data-fields]") ?? document;
  window.setTimeout(() => {
    const el = root.querySelector<HTMLElement>(MARKED);
    if (!el) return;
    // Leave the page where it is when the field is already clear of the pinned bars.
    const { top, bottom } = el.getBoundingClientRect();
    if (top < window.innerHeight * 0.18 || bottom > window.innerHeight * 0.82) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    }
    const target = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus({ preventScroll: true });
  }, 0);
}

/**
 * Required fields that are pointed out when the user tries to go on without
 * them. A button blocked only by missing fields must not be `disabled` (it
 * would never hear the press): give it `aria-disabled`, which looks the same,
 * and start its handler with `if (!check(complete, e.currentTarget)) return;`.
 * While `tried` is true, mark every field that is still missing; each mark
 * goes as its field is filled in.
 */
export function useRequired() {
  const [tried, setTried] = useState(false);
  const check = useCallback((complete: boolean, from?: Element | null): boolean => {
    setTried(!complete);
    if (!complete) showMissing(from);
    return complete;
  }, []);
  const reset = useCallback(() => setTried(false), []);
  return { tried, check, reset };
}
