import AsyncStorage from "@react-native-async-storage/async-storage";
import { secureStateStorage, flushSecure } from "@/lib/secureStore";
import { mergeItems, stable } from "@/lib/syncMerge";
import { listSlice, type Slice } from "@/lib/listSlice";
import { planPull, planPush, sendRows } from "@/lib/syncPlan";
import { useOrg } from "@/lib/clinicOrg";
import { omitClinic, pickClinic } from "@/lib/clinicSettings";
import { canAccess } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import { useAlarms } from "@/store/useAlarms";
import { useClinic } from "@/store/useClinic";
import { useExtras } from "@/store/useExtras";
import { usePlanner } from "@/store/usePlanner";
import { useCountdowns } from "@/store/useCountdowns";
import { usePrayerLog } from "@/store/usePrayerLog";
import { useQuranPrefs } from "@/store/useQuranPrefs";
import { useSleep } from "@/store/useSleep";
import { useWeather } from "@/store/useWeather";
import { useSyncConflicts } from "@/store/useSyncConflicts";
import { conflictKey, tableLabel, type SyncConflict } from "@/lib/syncConflictLog";
import { DEFAULT_SETTINGS, useSettings } from "@/store/useSettings";

/**
 * مزامنة «محليًا أولًا»: التطبيق يعمل دون إنترنت، وتُرفع التغييرات وتُسحب عند توفر الاتصال.
 * كل جدول بعمود data (jsonb) + deleted + updated_at (يضبطه الخادم). الحذف يُرسل كعلامة deleted.
 * التعارض: آخر كاتب يفوز، ولا يُستبدل عنصر محلي لم يُرفع بعد.
 */

type Item = { id: string; [k: string]: any };

/** سجل وحيد (id = main) لإعدادات صغيرة: تتغلّب نسخة السحابة في الجهاز الجديد */
function singletonSlice(table: string, get: () => Item, apply: (patch: Item) => void): Slice {
  return {
    table,
    singleton: true,
    get: () => [{ id: "main", ...get() }],
    merge: (ups) => {
      const row = ups.find((u) => u.id === "main");
      if (!row) return;
      const { id: _id, ...patch } = row;
      apply(patch);
    },
  };
}

/** سجل «صليت»: صف لكل يوم (id = التاريخ). مؤقّتات التأجيل تبقى محلية */
const prayerDaysSlice: Slice = {
  table: "user_prayer_days",
  get: () => Object.entries(usePrayerLog.getState().done).map(([iso, v]) => ({ id: iso, ...v })),
  merge: (ups, rm) =>
    usePrayerLog.setState((s) => {
      const done = { ...s.done };
      for (const id of rm) delete done[id];
      for (const u of ups) {
        const { id, ...rest } = u;
        done[id] = rest;
      }
      return { done };
    }),
};

const quranSlice = singletonSlice(
  "user_quran",
  () => {
    const q = useQuranPrefs.getState();
    return { fontSize: q.fontSize, paper: q.paper, tajweed: q.tajweed, lastPage: q.lastPage, bookmarks: q.bookmarks };
  },
  (patch) => useQuranPrefs.setState(patch as any),
);

/** المدن والوحدات والتنبيهات (دون موضع المدينة الحالية والتخزين المؤقت) */
const weatherSlice = singletonSlice(
  "user_weather",
  () => {
    const w = useWeather.getState();
    return { cities: w.cities, units: w.units, rainAlert: w.rainAlert, severeAlert: w.severeAlert };
  },
  (patch) =>
    useWeather.setState((s) => {
      const cities = Array.isArray(patch.cities) && patch.cities.length ? patch.cities : s.cities;
      return { ...(patch as any), cities, index: Math.min(s.index, cities.length - 1) };
    }),
);

/** إعدادات المستخدم الشخصية فقط (user_settings). حقول العيادة تُزامَن في clinic_settings بمفتاح العيادة */
const SETTINGS_KEYS = Object.keys(omitClinic(DEFAULT_SETTINGS));

const settingsSlice: Slice = {
  table: "user_settings",
  singleton: true,
  get: () => {
    const s = useSettings.getState() as any;
    const data: Item = { id: "main" };
    for (const k of SETTINGS_KEYS) data[k] = s[k];
    return [data];
  },
  merge: (ups) => {
    const row = ups.find((u) => u.id === "main");
    if (!row) return;
    const { id: _id, ...patch } = row;
    // صفوف قديمة (قبل 0017) تحوي حقول العيادة: نتجاهلها، المرجع الآن clinic_settings
    useSettings.setState(omitClinic(patch) as any);
  },
};

const activeRole = () => useOrg.getState().active()?.role ?? null;

/**
 * إعدادات العيادة المشتركة (الاسم، الشعار، الدوام، العملة، بيانات المستندات): صف واحد لكل عيادة.
 * المالك والطبيب يكتبان؛ السكرتارية والمساعد يقرآن فقط، فنسخة السحابة هي المرجع عندهم وتعديلاتهم المحلية تُهمَل.
 */
const clinicSettingsSlice: Slice = {
  ...singletonSlice(
    "clinic_settings",
    () => pickClinic(useSettings.getState() as any),
    (patch) => useSettings.setState(pickClinic(patch) as any),
  ),
  cloudWins: () => !canAccess(activeRole(), "clinic_settings", true),
  canPush: () => canAccess(activeRole(), "clinic_settings", true),
};

const SLICES: Slice[] = [
  listSlice("planner_events", usePlanner as any, "events" as any),
  listSlice("planner_tasks", usePlanner as any, "tasks" as any),
  listSlice("planner_notes", usePlanner as any, "notes" as any),
  listSlice("planner_alarms", useAlarms as any, "alarms" as any),
  listSlice("clinic_patients", useClinic as any, "patients" as any),
  listSlice("clinic_appointments", useClinic as any, "appointments" as any),
  listSlice("clinic_sessions", useClinic as any, "sessions" as any),
  listSlice("clinic_payments", useClinic as any, "payments" as any),
  listSlice("clinic_drugs", useClinic as any, "drugs" as any),
  listSlice("clinic_prescriptions", useClinic as any, "prescriptions" as any),
  listSlice("clinic_inventory", useClinic as any, "inventory" as any),
  listSlice("clinic_stock_moves", useClinic as any, "stockMoves" as any),
  listSlice("clinic_treatment_plans", useClinic as any, "plans" as any),
  listSlice("clinic_expenses", useClinic as any, "expenses" as any),
  listSlice("clinic_price_list", useExtras as any, "priceList" as any),
  listSlice("clinic_packages", useExtras as any, "packages" as any),
  listSlice("clinic_waitlist", useExtras as any, "waitlist" as any),
  listSlice("clinic_sterilization", useExtras as any, "sterilization" as any),
  listSlice("clinic_ortho_cases", useExtras as any, "orthoCases" as any),
  // التوقيع بالإصبع بيانات حسّاسة: يبقى على الجهاز ولا يُرفع (النسخ الاحتياطي المشفّر يحمله)
  listSlice("clinic_consents", useExtras as any, "consents" as any, ["signature"]),
  listSlice("clinic_install_plans", useExtras as any, "installPlans" as any),
  listSlice("clinic_lab_orders", useExtras as any, "labOrders" as any),
  listSlice("clinic_perio_charts", useExtras as any, "perioCharts" as any),
  listSlice("clinic_dental_exams", useExtras as any, "dentalExams" as any),
  listSlice("clinic_invoices", useExtras as any, "invoices" as any),
  listSlice("countdowns", useCountdowns as any, "items" as any),
  listSlice("user_sleep_logs", useSleep as any, "logs" as any),
  prayerDaysSlice,
  quranSlice,
  weatherSlice,
  clinicSettingsSlice,
  settingsSlice,
];

const K = {
  owner: "dp.cloud.owner",
  snap: (u: string) => `dp.cloud.snap.${u}`,
  pull: (u: string) => `dp.cloud.pull.${u}`,
};

type Snap = Record<string, Record<string, string>>;
type PullMap = Record<string, string>;

/** جداول العيادة مشتركة بين أعضاء العيادة (clinic_id)؛ الباقي شخصي (user_id) */
const isClinicTable = (table: string) => table.startsWith("clinic_");
/** مفتاح اللقطة/المؤشر: جداول العيادة منفصلة لكل عيادة كي لا تختلط عند التبديل */
const skey = (slice: Slice, clinicId: string | null) => (isClinicTable(slice.table) && clinicId ? `${slice.table}@${clinicId}` : slice.table);

/** لقطة المزامنة تحوي نسخة من بيانات المرضى، فتُقرأ وتُكتب عبر التخزين المشفّر */
async function readJSON<T>(key: string, fallback: T, secure = false): Promise<T> {
  try {
    const raw = secure ? await secureStateStorage.getItem(key) : await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function getOwner() {
  return AsyncStorage.getItem(K.owner);
}
export async function setOwner(userId: string) {
  await AsyncStorage.setItem(K.owner, userId);
}

/** يمسح بيانات الجهاز المحلية (عند تسجيل دخول حساب مختلف) */
/** وصف السجل للعرض: نوعه + اسم المريض (إن وُجد) + اسمه/عنوانه */
function itemLabel(table: string, item: Item | undefined): string {
  if (!item) return tableLabel(table);
  const pid = typeof item.patientId === "string" ? item.patientId : undefined;
  const pname = pid ? useClinic.getState().patients.find((x) => x.id === pid)?.name : undefined;
  const own = [item.name, item.title, item.procedure].find((v) => typeof v === "string" && v) as string | undefined;
  return [tableLabel(table), pname, own && own !== pname ? own : undefined].filter(Boolean).join(" • ");
}

/** القيمة الحالية لحقل التعارض محليًا (exists=false: حُذف السجل) */
export function conflictCurrent(c: SyncConflict): { exists: boolean; value: unknown } {
  const slice = SLICES.find((s) => s.table === c.table);
  const cur = slice?.get().find((i) => i.id === c.itemId);
  return { exists: !!cur, value: cur?.[c.field] };
}

/** «استعمل الأخرى»: يضع قيمة الجهاز الآخر في السجل المحلي (تُرفع في المزامنة التالية). «أبقِ قيمتي»: يحذف التعارض فقط */
export function resolveConflict(c: SyncConflict, useTheirs: boolean): boolean {
  if (useTheirs) {
    const slice = SLICES.find((s) => s.table === c.table);
    const cur = slice?.get().find((i) => i.id === c.itemId);
    if (!slice || !cur) {
      useSyncConflicts.getState().remove(c.key);
      return false;
    }
    const next: Item = { ...cur };
    if (c.theirs === undefined) delete next[c.field];
    else next[c.field] = c.theirs;
    slice.merge([next], []);
  }
  useSyncConflicts.getState().remove(c.key);
  return true;
}

export function wipeLocal() {
  useSyncConflicts.getState().clear();
  usePlanner.getState().resetAll();
  useClinic.getState().resetAll();
  useExtras.getState().resetAll();
  useAlarms.setState({ alarms: [] });
  useCountdowns.getState().resetAll();
  useSettings.getState().reset();
  useSleep.setState({ logs: [] });
  usePrayerLog.setState({ done: {} });
}

/** جدول لم يُنشأ بعد في قاعدة البيانات (ترحيل لم يُنفَّذ): نتخطاه بدل إيقاف كل المزامنة */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST205" || error.code === "42P01" || /could not find the table/i.test(error.message ?? "");
}

async function pull(userId: string, snap: Snap, clinicId: string | null) {
  const pullMap = await readJSON<PullMap>(K.pull(userId), {});

  for (const slice of SLICES) {
    const clinicScoped = isClinicTable(slice.table);
    if (clinicScoped && !clinicId) continue;
    const key = skey(slice, clinicId);
    const last = pullMap[key] ?? "1970-01-01T00:00:00Z";
    const rows: { id: string; data: Item; deleted: boolean; updated_at: string }[] = [];
    let missing = false;
    for (let from = 0; ; from += 1000) {
      let q = supabase.from(slice.table).select("id,data,deleted,updated_at");
      if (clinicScoped) q = q.eq("clinic_id", clinicId!);
      const { data, error } = await q
        .gte("updated_at", last)
        .order("updated_at", { ascending: true })
        .range(from, from + 999);
      if (error) {
        if (isMissingTable(error)) {
          missing = true;
          break;
        }
        throw error;
      }
      rows.push(...(data as any));
      if (!data || data.length < 1000) break;
    }
    if (missing || !rows.length) continue;

    const local = new Map(slice.get().map((i) => [i.id, i]));
    const tableSnap = (snap[key] ??= {});
    const { ups, rm, conflicts } = planPull(rows, local, tableSnap, { singleton: slice.singleton, cloudWins: slice.singleton ? !!slice.cloudWins?.() : false });
    if (conflicts.length && !slice.singleton) {
      const scope = clinicScoped ? clinicId : null;
      useSyncConflicts.getState().add(
        conflicts.map((c) => ({
          key: conflictKey(slice.table, scope, c.id, c.field),
          table: slice.table,
          scope,
          itemId: c.id,
          field: c.field,
          label: itemLabel(slice.table, local.get(c.id)),
          mine: c.mine,
          theirs: c.theirs,
          at: 0,
        })),
      );
    }
    if (ups.length || rm.length) slice.merge(ups, rm);
    pullMap[key] = rows[rows.length - 1].updated_at;
  }

  await AsyncStorage.setItem(K.pull(userId), JSON.stringify(pullMap));
}

async function push(userId: string, snap: Snap, clinicId: string | null) {
  for (const slice of SLICES) {
    const clinicScoped = isClinicTable(slice.table);
    if (clinicScoped && !clinicId) continue;
    if (slice.canPush && !slice.canPush()) continue;
    const key = skey(slice, clinicId);
    const tableSnap = (snap[key] ??= {});
    const current = new Map(slice.get().map((i) => [i.id, i]));
    // جداول العيادة: لا نرسل user_id (يبقى كاتب السجل الأصلي)؛ المفتاح (clinic_id, id)
    const owner = clinicScoped ? { clinic_id: clinicId } : { user_id: userId };
    const plan = planPush(current, tableSnap);
    const newSnap = plan.newSnap;
    const rows: Record<string, any>[] = plan.rows.map((r) => ({ ...owner, ...r }));
    if (!rows.length) continue;

    const ok = await sendRows(
      rows,
      async (chunk) => await supabase.from(slice.table).upsert(chunk, { onConflict: clinicScoped ? "clinic_id,id" : "user_id,id" }),
      { clinicScoped, isMissingTable },
    );
    if (!ok) continue;
    snap[key] = newSnap;
  }
}

/** قبل تحويل جداول العيادة إلى clinic_id كانت اللقطات بمفتاح الجدول فقط؛ تُنقل مرة واحدة إلى عيادة المستخدم الشخصية */
async function migrateLegacyKeys(userId: string, snap: Snap, clinicId: string) {
  const pm = await readJSON<PullMap>(K.pull(userId), {});
  let touched = false;
  for (const slice of SLICES) {
    if (!isClinicTable(slice.table)) continue;
    const nk = `${slice.table}@${clinicId}`;
    if (snap[slice.table] && !snap[nk]) {
      snap[nk] = snap[slice.table];
      touched = true;
    }
    if (pm[slice.table] && !pm[nk]) {
      pm[nk] = pm[slice.table];
      touched = true;
    }
    delete snap[slice.table];
    delete pm[slice.table];
  }
  if (touched) await AsyncStorage.setItem(K.pull(userId), JSON.stringify(pm));
}

/** يمسح بيانات عيادة معيّنة من الجهاز ولقطاتها (عند التبديل لعيادة أخرى أو الإزالة منها) */
export async function forgetClinicLocal(userId: string, clinicId: string) {
  useClinic.getState().resetAll();
  useExtras.getState().resetAll();
  useSyncConflicts.getState().dropScope(clinicId);
  // إعدادات العيادة (الاسم، الشعار، الدوام، العملة...) تخص العيادة السابقة: تُمسح لتحلّ محلها قيم العيادة الجديدة
  useSettings.setState(pickClinic(DEFAULT_SETTINGS) as any);
  const snap = await readJSON<Snap>(K.snap(userId), {}, true);
  const pm = await readJSON<PullMap>(K.pull(userId), {});
  for (const k of Object.keys(snap)) if (k.endsWith(`@${clinicId}`)) delete snap[k];
  for (const k of Object.keys(pm)) if (k.endsWith(`@${clinicId}`)) delete pm[k];
  secureStateStorage.setItem(K.snap(userId), JSON.stringify(snap));
  await flushSecure();
  await AsyncStorage.setItem(K.pull(userId), JSON.stringify(pm));
}

/** عدد السجلات المحلية التي لم تُرفع بعد (جديدة أو معدّلة أو محذوفة)، بنفس شروط push دون أي اتصال */
export async function countPending(userId: string, clinicId: string | null): Promise<number> {
  const snap = await readJSON<Snap>(K.snap(userId), {}, true);
  let n = 0;
  for (const slice of SLICES) {
    if (isClinicTable(slice.table) && !clinicId) continue;
    if (slice.canPush && !slice.canPush()) continue;
    const current = new Map(slice.get().map((i) => [i.id, i]));
    n += planPush(current, snap[skey(slice, clinicId)] ?? {}).rows.length;
  }
  return n;
}

let running = false;
let again = false;

/** سحب ثم رفع. آمنة للاستدعاء المتكرر. */
export async function syncAll(userId: string, clinicId: string | null = null, migrateLegacy = false): Promise<void> {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const snap = await readJSON<Snap>(K.snap(userId), {}, true);
      if (clinicId && migrateLegacy) await migrateLegacyKeys(userId, snap, clinicId);
      try {
        await pull(userId, snap, clinicId);
        await push(userId, snap, clinicId);
      } finally {
        // نحفظ ما أُنجز حتى لو فشلت مرحلة لاحقة
        secureStateStorage.setItem(K.snap(userId), JSON.stringify(snap));
        await flushSecure();
      }
    } while (again);
  } finally {
    running = false;
  }
}
