/**
 * سجل تعارضات المزامنة: npx --yes tsx scripts/test-conflict-log.ts
 * planPull يعيد التعارضات (نفس الحقل على الجهازين)، ومنطق السجل نقي، و«استعمل الأخرى» تتقارب.
 */
import { listSlice } from "../src/lib/listSlice";
import { planPull, planPush, type PullRow } from "../src/lib/syncPlan";
import { conflictKey, mergeConflictLog, MAX_AGE_MS, MAX_CONFLICTS, valueText, type SyncConflict } from "../src/lib/syncConflictLog";
import { stable, type Item } from "../src/lib/syncMerge";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`}`);
};
const row = (data: Item, n = 2, deleted = false): PullRow => ({ id: data.id, data, deleted, updated_at: String(n).padStart(6, "0") });

// 1) نفس الحقل على الجهازين: يفوز المحلي ويُسجَّل التعارض بقيمتيه
{
  const base: Item = { id: "1", name: "أحمد", phone: "111" };
  const snap = { "1": stable(base) };
  const mine: Item = { id: "1", name: "أحمد علي", phone: "111" };
  const r = planPull([row({ id: "1", name: "أحمد محمد", phone: "111" })], new Map([["1", mine]]), snap);
  eq("1: تعارض واحد", r.conflicts, [{ id: "1", field: "name", mine: "أحمد علي", theirs: "أحمد محمد" }]);
  eq("1: المحلي يفوز (لا تغيير)", r.ups, []);
}
// 2) حقلان مختلفان: لا تعارض ويُدمجان
{
  const base: Item = { id: "1", name: "أحمد", phone: "111" };
  const r = planPull([row({ id: "1", name: "أحمد", phone: "222" })], new Map([["1", { id: "1", name: "أحمد علي", phone: "111" }]]), { "1": stable(base) });
  eq("2: لا تعارض", r.conflicts, []);
  eq("2: دمج الحقلين", r.ups, [{ id: "1", name: "أحمد علي", phone: "222" }]);
}
// 3) تعديل سحابي نظيف أو حذف: لا تعارض
{
  const base: Item = { id: "1", n: "a" };
  const r = planPull([row({ id: "1", n: "b" })], new Map([["1", base]]), { "1": stable(base) });
  eq("3: تعديل نظيف بلا تعارض", [r.conflicts.length, r.ups.length], [0, 1]);
}

// 4) منطق السجل
const mk = (field: string, theirs: unknown, at = 0): SyncConflict => ({ key: conflictKey("t", null, "1", field), table: "t", scope: null, itemId: "1", field, label: "x", mine: "m", theirs, at });
{
  const now = 1_000_000_000_000;
  let log = mergeConflictLog([], [mk("a", "x")], now);
  eq("4: إضافة", log.length, 1);
  log = mergeConflictLog(log, [mk("a", "x")], now + 5000);
  eq("4: نفس قيمة الآخر لا تتكرر ولا يتجدد وقتها", [log.length, log[0].at], [1, now]);
  log = mergeConflictLog(log, [mk("a", "y")], now + 9000);
  eq("4: قيمة جديدة تحلّ محل القديمة", [log.length, log[0].theirs, log[0].at], [1, "y", now + 9000]);
  log = mergeConflictLog(log, [], now + MAX_AGE_MS + 10000);
  eq("4: يُحذف ما تجاوز 30 يومًا", log.length, 0);
  const many = Array.from({ length: MAX_CONFLICTS + 30 }, (_, i) => mk(`f${i}`, i));
  eq("4: سقف العدد", mergeConflictLog([], many, now).length, MAX_CONFLICTS);
}
eq("5: نص القيم", [valueText(undefined), valueText(true), valueText("س".repeat(200)).length, valueText({ b: 1, a: 2 })], ["(فارغ)", "نعم", 91, '{"a":2,"b":1}']);

// 6) «استعمل الأخرى»: ينتهي الجهازان إلى نفس القيمة بعد المزامنة (بلا تعارض جديد)
{
  type S = { items: Item[] };
  const mkDev = () => {
    const d = { state: { items: [] } as S, snap: {} as Record<string, string> };
    const store = { getState: () => d.state, setState: (fn: (s: S) => Partial<S>) => void (d.state = { ...d.state, ...fn(d.state) }) };
    return { d, slice: listSlice<S>("t", store, "items") };
  };
  const cloud = new Map<string, Item>();
  const push = (x: ReturnType<typeof mkDev>) => {
    const p = planPush(new Map(x.slice.get().map((i) => [i.id, i])), x.d.snap);
    for (const r of p.rows) cloud.set(r.id, r.data);
    x.d.snap = p.newSnap;
  };
  const pull = (x: ReturnType<typeof mkDev>) => {
    const rows = [...cloud.values()].map((v, i) => row(v, i + 1));
    const r = planPull(rows, new Map(x.slice.get().map((i) => [i.id, i])), x.d.snap);
    if (r.ups.length || r.rm.length) x.slice.merge(r.ups, r.rm);
    return r.conflicts;
  };
  const a = mkDev(), b = mkDev();
  a.d.state = { items: [{ id: "1", name: "س" }] };
  push(a); pull(b); b.d.snap = { "1": stable({ id: "1", name: "س" }) };
  a.d.state = { items: [{ id: "1", name: "A" }] };
  b.d.state = { items: [{ id: "1", name: "B" }] };
  push(a);
  const cf = pull(b); // B يرى تعارضًا: mine=B, theirs=A
  eq("6: B يسجّل التعارض", cf, [{ id: "1", field: "name", mine: "B", theirs: "A" }]);
  push(b); // المحلي يفوز: السحابة صارت B
  // B يختار قيمة A: يطبّقها محليًا ثم يرفع
  b.slice.merge([{ id: "1", name: "A" }], []);
  push(b);
  pull(a);
  eq("6: تقارب على قيمة A", [a.slice.get(), b.slice.get(), cloud.get("1")], [[{ id: "1", name: "A" }], [{ id: "1", name: "A" }], { id: "1", name: "A" }]);
  eq("6: لا تعارض جديد بعد الاختيار", pull(b), []);
}

console.log(failed ? `\n✗ فشل ${failed}` : "\n✓ كل الفحوص نجحت");
process.exit(failed ? 1 : 0);
