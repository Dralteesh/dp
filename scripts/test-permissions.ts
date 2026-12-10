/**
 * اختبار مصفوفة الصلاحيات (دور × جدول × قراءة/كتابة): npx --yes tsx scripts/test-permissions.ts
 * يقرأ دالة private.clinic_can من أحدث ترحيل (0017) ويقارنها بـ canAccess لكل جدول معروف،
 * فيفشل إن اختلفت الواجهة عن الخادم. أي فشل يوقف البناء.
 */
import { readFileSync, readdirSync } from "node:fs";
import { canAccess, PATH_TABLE } from "../src/lib/permissions";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`}`);
};

const dir = "supabase/migrations";
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sqlOf = (f: string) => readFileSync(`${dir}/${f}`, "utf8");

// أحدث ترحيل يعرّف private.clinic_can
const defining = files.filter((f) => /function private\.clinic_can\(/.test(sqlOf(f))).pop()!;
const src = sqlOf(defining);
const fn = src.slice(src.indexOf("function private.clinic_can("));
const body = fn.slice(0, fn.indexOf("$$;", fn.indexOf("$$") + 2));
const lists = (chunk: string) => [...chunk.matchAll(/tbl in \(([^)]*)\)/g)].map((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
const secBlock = body.slice(body.indexOf("r = 'secretary'"), body.indexOf("r = 'assistant'"));
const asstBlock = body.slice(body.indexOf("r = 'assistant'"));
const [secRW, secRead] = lists(secBlock).map((l) => new Set(l));
const [asstRead] = lists(asstBlock).map((l) => new Set(l));
eq(`الدالة موجودة في ${defining}`, [secRW.size > 0, secRead.size > 0, asstRead.size > 0], [true, true, true]);

/** ما يقوله الخادم (نسخة حرفية من منطق الدالة على القوائم المستخرجة) */
const server = (role: string, tbl: string, write: boolean) => {
  if (role === "owner" || role === "doctor") return true;
  if (role === "secretary") return secRW.has(tbl) || (secRead.has(tbl) && !write);
  if (role === "assistant") return !write && asstRead.has(tbl);
  return false;
};

// كل جداول العيادة المعرّفة في الترحيلات + جداول من القوائم + مفتاح غير معروف
const tables = new Set<string>(["@analytics", "clinic_unknown_table"]);
for (const f of files) for (const m of sqlOf(f).matchAll(/create table[^(;]*?public\.(clinic_[a-z_]+)/gi)) tables.add(m[1]);
for (const s of [secRW, secRead, asstRead]) for (const t of s) tables.add(t);
for (const t of Object.values(PATH_TABLE)) tables.add(t);

const roles = ["owner", "doctor", "secretary", "assistant"] as const;
let cells = 0;
const diffs: string[] = [];
for (const r of roles) for (const t of tables) for (const w of [false, true]) {
  cells++;
  if (t === "@analytics") continue; // مفتاح واجهة فقط، يُختبر أدناه
  if (canAccess(r, t, w) !== server(r, t, w)) diffs.push(`${r}/${t}/${w ? "write" : "read"}`);
}
eq(`الواجهة تطابق الخادم في كل الخلايا (${cells})`, diffs, []);

// قواعد ثابتة مستقلة عن الخادم
eq("لا دور = بلا قيود", [canAccess(null, "clinic_payments", true), canAccess(undefined, "@analytics")], [true, true]);
eq("@analytics للمالك والطبيب فقط", roles.map((r) => canAccess(r, "@analytics")), [true, true, false, false]);
eq("دور غير معروف يُمنع (والنص الفارغ يُعامل كبلا دور)", [canAccess("hacker" as any, "clinic_patients"), canAccess("" as any, "clinic_patients")], [false, true]);
eq("المالك والطبيب يكتبون كل جدول", [...tables].filter((t) => !canAccess("owner", t, true) || !canAccess("doctor", t, true)), []);
eq("المساعد لا يكتب أي جدول", [...tables].filter((t) => canAccess("assistant", t, true)), []);
eq("السكرتارية لا ترى السجل الطبي", ["clinic_perio_charts", "clinic_ortho_cases", "clinic_dental_exams", "clinic_consents", "clinic_prescriptions", "clinic_sterilization"].filter((t) => canAccess("secretary", t)), []);
eq("المساعد لا يرى المالية", ["clinic_payments", "clinic_invoices", "clinic_expenses", "clinic_install_plans", "clinic_treatment_plans"].filter((t) => canAccess("assistant", t)), []);
eq("السكرتارية لا تكتب الأسعار والخطط والمصروفات والأدوية", ["clinic_price_list", "clinic_packages", "clinic_treatment_plans", "clinic_expenses", "clinic_drugs", "clinic_settings"].filter((t) => canAccess("secretary", t, true)), []);

// مسارات الشاشات: كل مسار يشير إلى جدول معروف (أو @analytics)، والتحليلات لا تصل السكرتارية
eq("PATH_TABLE: كل الجداول معروفة", Object.entries(PATH_TABLE).filter(([, t]) => t !== "@analytics" && !/^clinic_/.test(t)), []);
eq("الربح والرؤى محجوبان عن غير المالك/الطبيب", ["/clinic/profit", "/clinic/insights"].map((p) => canAccess("secretary", PATH_TABLE[p])), [false, false]);

if (failed) {
  console.error(`\n${failed} اختبار فشل`);
  process.exit(1);
}
console.log("\nكل اختبارات الصلاحيات نجحت");
