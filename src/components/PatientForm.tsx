"use client";

import { useLayoutEffect, useRef, type ChangeEvent } from "react";
import { ETHNIC_OTHER, ETHNIC_VALUES, SEX_VALUES, STATE_VALUES } from "@/lib/api";
import { ageFrom, caretAfterFormat, formatMykad, isValidMykad, mykadIdentity, mykadProblem } from "@/lib/format";
import { DatePicker } from "@/components/DatePicker";
import { Select } from "@/components/Select";
import { FieldError } from "@/components/ui";

export type PatientFormValue = {
  full_name: string;
  id_type: "mykad" | "passport";
  id_number: string;
  date_of_birth: string;
  sex: string;
  ethnic: string;
  /** Free text when ethnic is "Others/Foreigner". */
  ethnic_other: string;
  state: string;
};

export const emptyPatient: PatientFormValue = {
  full_name: "", id_type: "mykad", id_number: "", date_of_birth: "", sex: "", ethnic: "", ethnic_other: "", state: "",
};

/** True once the identity number is complete enough to look up. */
export function identityComplete(v: PatientFormValue): boolean {
  const digits = v.id_number.replace(/[\s-]/g, "");
  return v.id_type === "mykad" ? isValidMykad(digits) : /^[A-Za-z0-9]{5,20}$/.test(digits);
}

/** Message for the identity number, or null when fine or empty. */
export function identityProblem(v: PatientFormValue): string | null {
  if (v.id_type === "mykad") return mykadProblem(v.id_number);
  const s = v.id_number.replace(/[\s-]/g, "");
  return s && !/^[A-Za-z0-9]{5,20}$/.test(s) ? "A passport number has 5 to 20 letters and digits." : null;
}

export type PatientProblems = { full_name?: string; id_number?: string };

/** What still stops the form from being saved: the two required fields. */
export function patientProblems(v: PatientFormValue): PatientProblems {
  const out: PatientProblems = {};
  if (!v.full_name.trim()) out.full_name = "Enter the full name.";
  if (!v.id_number.trim()) out.id_number = v.id_type === "mykad" ? "Enter the MyKad number." : "Enter the passport number.";
  else if (!identityComplete(v)) out.id_number = identityProblem(v) ?? "Enter the complete number.";
  return out;
}

/**
 * The Demography group. Only full name and identity number are required;
 * the rest may be filled in later. A MyKad fills in date of birth and sex
 * (both stay editable).
 */
export default function PatientForm({ value, onChange, lockIdentity, problems }: {
  value: PatientFormValue;
  onChange: (v: PatientFormValue) => void;
  /** Hide the identity fields' auto-fill on edit until the user changes them. */
  lockIdentity?: boolean;
  /** Required fields to point out, after an attempt to save. */
  problems?: PatientProblems;
}) {
  const set = <K extends keyof PatientFormValue>(k: K, v: PatientFormValue[K]) => onChange({ ...value, [k]: v });

  // The identity number is reformatted as it is typed (dashes, upper case).
  // Setting a controlled input's value to something other than what was typed
  // sends the caret to the end, so remember where it should go and restore it
  // once React has rendered.
  const idInput = useRef<HTMLInputElement>(null);
  const idCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (idCaret.current !== null && idInput.current) {
      idInput.current.setSelectionRange(idCaret.current, idCaret.current);
      idCaret.current = null;
    }
  });

  function onIdNumber(e: ChangeEvent<HTMLInputElement>) {
    let raw = e.target.value;
    let pos = e.target.selectionStart ?? raw.length;
    const mykad = value.id_type === "mykad";
    const sig = mykad ? /\d/ : /[^\s-]/;
    const prev = value.id_number;

    // Deleting an auto-inserted dash would just get it re-added and leave the
    // caret stuck; take the neighbouring digit with it instead.
    const type = (e.nativeEvent as InputEvent).inputType;
    if (mykad && raw.length < prev.length && raw.replace(/\D/g, "") === prev.replace(/\D/g, "")) {
      const digits = [...raw].map((ch, i) => (sig.test(ch) ? i : -1)).filter((i) => i >= 0);
      const at = type === "deleteContentForward" ? digits.find((i) => i >= pos) : digits.filter((i) => i < pos).pop();
      if (at !== undefined) {
        raw = raw.slice(0, at) + raw.slice(at + 1);
        if (at < pos) pos--;
      }
    }

    const id_number = mykad ? formatMykad(raw) : raw.toUpperCase();
    idCaret.current = caretAfterFormat(raw, pos, id_number, sig);
    if (!mykad) return set("id_number", id_number);
    const { dob, sex } = mykadIdentity(id_number);
    onChange({
      ...value, id_number,
      date_of_birth: lockIdentity ? value.date_of_birth : dob ?? value.date_of_birth,
      sex: lockIdentity ? value.sex : sex ?? value.sex,
    });
  }

  const idProblem = identityProblem(value) ?? problems?.id_number;
  const age = value.date_of_birth ? ageFrom(value.date_of_birth) : null;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label">Full name <span className="text-danger-600">*</span></label>
        <input className="input" value={value.full_name} onChange={(e) => set("full_name", e.target.value)}
          placeholder="As per identity document" maxLength={200} aria-label="Full name"
          aria-invalid={!!problems?.full_name} />
        <FieldError>{problems?.full_name}</FieldError>
      </div>
      <div>
        <label className="label">Identity document <span className="text-danger-600">*</span></label>
        <Select ariaLabel="Identity document" value={value.id_type}
          onChange={(v) => onChange({ ...value, id_type: v as "mykad" | "passport", id_number: "" })}
          options={[{ value: "mykad", label: "MyKad" }, { value: "passport", label: "Passport" }]} />
      </div>
      <div>
        <label className="label">{value.id_type === "mykad" ? "MyKad number" : "Passport number"} <span className="text-danger-600">*</span></label>
        <input ref={idInput} className="input font-mono" value={value.id_number} onChange={onIdNumber}
          inputMode={value.id_type === "mykad" ? "numeric" : "text"}
          placeholder={value.id_type === "mykad" ? "000000-00-0000" : "A12345678"} spellCheck={false}
          aria-invalid={!!idProblem} />
        {idProblem && <p className="mt-1 text-[13px] font-medium text-danger-700" role="alert">{idProblem}</p>}
      </div>
      <div>
        <label className="label">Date of birth</label>
        <DatePicker value={value.date_of_birth} max={today} onChange={(iso) => set("date_of_birth", iso)} placeholder="Date of birth" />
        {age !== null && <p className="mt-1 text-[13px] text-soot/75">Age {age}</p>}
      </div>
      <div>
        <label className="label">Sex</label>
        <Select ariaLabel="Sex" value={value.sex} onChange={(v) => set("sex", v)} placeholder="— select —"
          options={SEX_VALUES.map((v) => ({ value: v, label: v }))} />
      </div>
      <div>
        <label className="label">Ethnic</label>
        <Select ariaLabel="Ethnic" value={value.ethnic}
          // Leaving "Others/Foreigner" drops the specified text (the server would refuse it).
          onChange={(v) => onChange({ ...value, ethnic: v, ethnic_other: v === ETHNIC_OTHER ? value.ethnic_other : "" })}
          placeholder="— select —"
          options={ETHNIC_VALUES.map((v) => ({ value: v, label: v }))} menuWidth={260} />
        {value.ethnic === ETHNIC_OTHER && (
          <div className="mt-2">
            <label htmlFor="ethnic_other" className="sr-only">Specify ethnicity</label>
            <input id="ethnic_other" className="input" value={value.ethnic_other}
              onChange={(e) => set("ethnic_other", e.target.value)}
              placeholder="Please specify, e.g. Thai, Bangladeshi" maxLength={100} autoComplete="off" />
          </div>
        )}
      </div>
      <div>
        <label className="label">Residing state</label>
        <Select ariaLabel="Residing state" value={value.state} onChange={(v) => set("state", v)} placeholder="— select —"
          options={STATE_VALUES.map((v) => ({ value: v, label: v }))} menuWidth={260} />
        <p className="mt-1 text-[13px] text-soot/72">Where the patient lives, not where they were born.</p>
      </div>
    </div>
  );
}
