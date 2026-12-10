import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { Patient } from "@/types";

export type PFilter = "active" | "finished" | "all";

const PAGE = 40;

/** بحث المرضى وتصفيتهم وعرضهم تدريجيًا (40 في كل مرة حتى لا تُرسم مئات الصفوف دفعة واحدة) */
export function usePatientList(patients: Patient[]) {
  const [query, setQuery] = useState("");
  const [pFilter, setPFilter] = useState<PFilter>("active");
  const [shown, setShown] = useState(PAGE);
  // البحث يتأخر قليلًا عن الكتابة فلا تُعاد تصفية القائمة مع كل حرف
  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(() => {
    const q = deferredQuery.trim();
    return patients.filter((p) => {
      if (pFilter !== "all" && p.status !== pFilter) return false;
      if (!q) return true;
      return p.name.includes(q) || (p.phone ?? "").includes(q) || (p.tags ?? []).some((t) => t.includes(q));
    });
  }, [patients, deferredQuery, pFilter]);
  useEffect(() => setShown(PAGE), [deferredQuery, pFilter]);
  return { query, setQuery, pFilter, setPFilter, shown, setShown, filtered, page: PAGE };
}

export type PatientList = ReturnType<typeof usePatientList>;
