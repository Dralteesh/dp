import AsyncStorage from "@react-native-async-storage/async-storage";
import { secureStateStorage, flushSecure } from "@/lib/secureStore";
import { mergeItems, stable } from "@/lib/syncMerge";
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
import { DEFAULT_SETTINGS, useSettings } from "@/store/useSettings";

/**
 * مزامنة «محليًا أولًا»: التطبيق يعمل دون إنترنت، وتُرفع التغييرات وتُسحب عند توفر الاتصال.
 * كل جدول بعمود data (jsonb) + deleted + updated_at (يضبطه الخادم). الحذف يُرسل كعلامة deleted.
 * التعارض: آخر كاتب يفوز، ولا يُستبدل عنصر محلي لم يُرفع بعد.
 */

type Item = { id: string; [k: string]: any };
type Slice = {
  table: string;
  get: () => Item[];
  merge: (upserts: Item[], removeIds: string[]) => void;
  /** سجل وحيد لكل مستخدم (الإعدادات): في أول مزامنة بجهاز جديد تتغلّب نسخة السحابة */
  singleton?: boolean;
  /** true = نسخة السحابة هي المرجع دائمًا ولا يُحتفظ بتعديل محلي (لعضو لا يملك صلاحية الكتابة في هذا الجدول) */
  cloudWins?: () => boolean;
  /** false = لا نرفع هذا الجدول (دور العضو لا يكتب فيه؛ نتجنّب محاولة محكوم عليها بالرفض) */
  canPush?: () => boolean;
};

function listSlice<S>(
  table: string,
  store: { getState: () => S; setState: (fn: (s: S) => Partial<S>) => void },
  key: keyof S,
  /** حقول تبقى على الجهاز ولا تُرفع للسحابة (توقيعات المرضى)، وتُحفظ محليًا عند الدمج */
  localOnly: string[] = [],
): Slice {
  const strip = (i: Item): Item => {
    if (!localOnly.length) return i;
    const c = { ...i };
    for (const f of localOnly) delete c[f];
    return c;
  };
  return {
    table,
    get: () => (((store.getState()[key] as unknown as Item[]) ?? []) as Item[]).map(strip),
    merge: (ups, rm) =>
      store.setState((s) => {
        const cur = (s[key] as unknown as Item[]) ?? [];
        const upMap = new Map(ups.map((u) => [u.id, strip(u)]));
        const rmSet = new Set(rm);
        const keep = (mine: Item, up: Item): Item => {
          const o = { ...up };
          for (const f of localOnly) if (mine[f] !== undefined) o[f] = mine[f];
          return o;
        };
        const next = cur.filter((i) => !rmSet.has(i.id)).map((i) => (upMap.has(i.id) ? keep(i, upMap.get(i.id)!) : i));
        const have = new Set(cur.map((i) => i.id));
        for (const u of ups) if (!have.has(u.id)) next.push(u);
        return { [key]: next } as unknown as Partial<S>;
      }),
  };
}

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
export function wipeLocal() {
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
    const ups: Item[] = [];
    const rm: string[] = [];

    for (const r of rows) {
      const mine = local.get(r.id);
      const known = tableSnap[r.id];
      // تغيير محلي لم يُرفع بعد يتغلّب على السحابة:
      //  - عنصر معدَّل: يختلف عن آخر نسخة مرفوعة
      //  - عنصر محذوف محليًا: كان مرفوعًا سابقًا (له لقطة) وغاب الآن
      //    (بدون هذا الشرط يعود العنصر المحذوف من السحابة)
      let dirty = mine ? stable(mine) !== known : known !== undefined;
      // الإعدادات في جهاز جديد: القيم الافتراضية المحلية ليست «تعديلًا»، فنأخذ ما في السحابة
      // وعضو بلا صلاحية كتابة في الجدول (إعدادات العيادة لسكرتيرة): السحابة هي المرجع دائمًا
      if (slice.singleton && (known === undefined || slice.cloudWins?.())) dirty = false;
      if (dirty) {
        // تعديل محلي لم يُرفع بعد وتغيّرت النسخة السحابية أيضًا: ندمج حقلًا بحقل بدل أن يضيع تعديل الجهاز الآخر
        if (mine && known !== undefined && !r.deleted) {
          let base: Item | null = null;
          try {
            base = JSON.parse(known) as Item;
          } catch {
            base = null;
          }
          if (base && typeof base === "object") {
            const { merged } = mergeItems(base, mine, { ...r.data, id: r.id });
            if (stable(merged) !== stable(mine)) ups.push(merged);
          }
        }
        continue;
      }
      if (r.deleted) {
        if (mine) rm.push(r.id);
        delete tableSnap[r.id];
      } else {
        const item = { ...r.data, id: r.id };
        if (!mine || stable(mine) !== stable(item)) ups.push(item);
        tableSnap[r.id] = stable(item);
      }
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
    const rows: Record<string, any>[] = [];
    // جداول العيادة: لا نرسل user_id (يبقى كاتب السجل الأصلي)؛ المفتاح (clinic_id, id)
    const owner = clinicScoped ? { clinic_id: clinicId } : { user_id: userId };
    const newSnap: Record<string, string> = {};

    for (const [id, item] of current) {
      const s = stable(item);
      newSnap[id] = s;
      if (tableSnap[id] !== s) rows.push({ ...owner, id, data: item, deleted: false });
    }
    for (const id of Object.keys(tableSnap)) {
      if (!current.has(id)) rows.push({ ...owner, id, data: {} as Item, deleted: true });
    }
    if (!rows.length) continue;

    let failed = false;
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase
        .from(slice.table)
        .upsert(rows.slice(i, i + 200), { onConflict: clinicScoped ? "clinic_id,id" : "user_id,id" });
      if (error) {
        // دور العضو لا يسمح بالكتابة في هذا الجدول (مثلًا بيانات طبية لسكرتيرة): نتخطاه بدل إيقاف كل المزامنة
        if (clinicScoped && (error.code === "42501" || /row-level security/i.test(error.message ?? ""))) {
          failed = true;
          break;
        }
        if (isMissingTable(error)) {
          failed = true;
          break;
        }
        throw error;
      }
    }
    if (failed) continue;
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
