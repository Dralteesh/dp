import { useEffect, useState } from "react";
import { Alert, BackHandler, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, Segmented } from "@/components/ui/Chip";
import { Field, FieldRow } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { getOwner, setOwner, wipeLocal } from "@/lib/cloudSync";
import { ROLE_LABEL, clearLocalClinic, joinClinic, orgError, renameClinic, useOrg, type ClinicRole } from "@/lib/clinicOrg";
import { pickLogo } from "@/lib/logo";
import * as LocalAuthentication from "expo-local-authentication";
import { ensureNotificationPermission } from "@/lib/notifications";
import { PRAYER_METHODS, setCity } from "@/lib/prayer";
import { supabase } from "@/lib/supabase";
import { runSync, switchClinic } from "@/lib/syncRunner";
import { DEFAULT_CITY } from "@/lib/weather";
import { useAuth } from "@/store/useAuth";
import { useClinic } from "@/store/useClinic";
import { useDevice } from "@/store/useDevice";
import { BLOCKS, useHomeLayout, type BlockId } from "@/store/useHomeLayout";
import type { IconName } from "@/constants/shiftTypes";
import { useSettings } from "@/store/useSettings";
import { useWeather } from "@/store/useWeather";
import type { PrayerMethodKey, Settings } from "@/types";

// join/me: مسار المدعو (سكرتيرة أو طبيب) — لا يُنشئ عيادة: يأخذ بيانات العيادة ودوره من الدعوة
type Step = "account" | "join" | "me" | "clinic" | "work" | "prayer" | "ui" | "app";
const STEPS: Step[] = ["account", "clinic", "work", "prayer", "ui", "app"];

const DAYS = [
  { d: 6, label: "السبت" },
  { d: 0, label: "الأحد" },
  { d: 1, label: "الإثنين" },
  { d: 2, label: "الثلاثاء" },
  { d: 3, label: "الأربعاء" },
  { d: 4, label: "الخميس" },
  { d: 5, label: "الجمعة" },
];
const FROM_OPTS = ["07:00", "08:00", "09:00", "10:00", "11:00"];
const TO_OPTS = ["14:00", "16:00", "18:00", "20:00", "22:00"];

const CURRENCIES = ["ل.س", "$", "ر.س", "د.أ", "د.ك", "د.إ", "ج.م", "د.ع", "ل.ل", "ر.ق"];

/** أرقام عربية/فارسية → لاتينية، ثم رقم أو 0 */
function toNum(v: string): number {
  const latin = v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const n = Number(latin.replace(",", ".").trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function Dots({ step }: { step: Step }) {
  const at = STEPS.indexOf(step === "join" ? "account" : step === "me" ? "clinic" : step);
  return (
    <View className="flex-row justify-center gap-2 mb-4">
      {STEPS.map((s, i) => (
        <View key={s} style={{ width: i === at ? 26 : 8, height: 8, borderRadius: 4, backgroundColor: i <= at ? "#0F1B3D" : "#CBD5E1" }} />
      ))}
    </View>
  );
}

/**
 * شاشة الإعداد الأولي (تظهر مرة واحدة عند أول فتح):
 * ١) الحساب (أو المتابعة بدونه) ٢) هوية العيادة ٣) الدوام والعطلة والعملة ٤) الموقع وطريقة حساب الصلاة والإشعارات ٥) الواجهة وقفل التطبيق.
 * من يدخل بحساب عليه عيادة مضبوطة (جهاز جديد) يتخطّى الخطوات ٢–٥.
 */
export default function OnboardingScreen() {
  const session = useAuth((s) => s.session);
  const setSync = useAuth((s) => s.setSync);
  const saved = useSettings.getState();

  const [step, setStep] = useState<Step>("account");
  const [busy, setBusy] = useState(false);

  // الانضمام بدعوة
  const [joinCode, setJoinCode] = useState("");
  const [joinedRole, setJoinedRole] = useState<ClinicRole | null>(null);

  // الحساب
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // العيادة
  const [clinicName, setClinicName] = useState(saved.clinicName);
  const [clinicLogo, setClinicLogo] = useState(saved.clinicLogo);
  const [doctorName, setDoctorName] = useState(saved.doctorName);
  const [specialty, setSpecialty] = useState(saved.clinicSpecialty);
  const [phone, setPhone] = useState(saved.clinicPhone);
  const [address, setAddress] = useState(saved.clinicAddress);

  // الدوام
  const [workDays, setWorkDays] = useState<number[]>(
    saved.onboarded || saved.workDays.length !== 7 ? saved.workDays : [6, 0, 1, 2, 3, 4], // الجمعة عطلة مقترحة
  );
  const [workFrom, setWorkFrom] = useState(saved.workFrom);
  const [workTo, setWorkTo] = useState(saved.workTo);

  // الصلاة
  const [method, setMethod] = useState<PrayerMethodKey>(saved.prayerMethod);
  const [madhab, setMadhab] = useState<"shafi" | "hanafi">(saved.madhab as "shafi" | "hanafi");

  // التطبيق
  const [uiMode, setUiMode] = useState<"classic" | "planner">(saved.uiMode);
  // الرئيسية الكلاسيكية: ما يظهر (الباقي يُخفى ويمكن إظهاره لاحقًا من محرّر الرئيسية)
  const [shown, setShown] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(useHomeLayout.getState().items.map((i) => [i.id, !i.hidden])),
  );
  const [showTasks, setShowTasks] = useState(saved.homeShowTasks);
  const [lockOn, setLockOn] = useState(useDevice.getState().lockEnabled);

  // التفضيلات
  const [currency, setCurrency] = useState(saved.currency || "ل.س");
  const [usd, setUsd] = useState(saved.usdRate ? String(saved.usdRate) : "");
  const [docLang, setDocLang] = useState<"ar" | "both">(saved.docLang);
  const [placeName, setPlaceName] = useState<string | null>(saved.location?.name ?? null);
  const [notifOk, setNotifOk] = useState<boolean | null>(null);

  /** الخطوة السابقة (null = لا رجوع). المدعو يتخطّى خطوتي العيادة والدوام لأنهما من إعدادات العيادة نفسها */
  const prevOf = (s: Step): Step | null => {
    if (s === "join") return "account";
    if (s === "me") return null; // تم الانضمام: لا عودة إلى شاشة الرمز
    if (s === "prayer" && joinedRole) return joinedRole === "doctor" ? "me" : "account";
    const i = STEPS.indexOf(s);
    return i > 0 ? STEPS[i - 1] : null;
  };

  // زر الرجوع في أندرويد: لا يخرج من الشاشة، بل يرجع خطوة
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const p = prevOf(step);
      if (p) setStep(p);
      return true;
    });
    return () => sub.remove();
  }, [step, joinedRole]);

  const finish = async (extra?: Partial<Settings>) => {
    useSettings.getState().update({ ...(extra ?? {}), onboarded: true });
    // اسم العيادة السحابية يطابق المُدخل (للمالك فقط؛ فشلها لا يمنع المتابعة)
    const name = (extra?.clinicName ?? useSettings.getState().clinicName).trim();
    const active = useOrg.getState().active();
    if (name && active && active.role === "owner" && active.name !== name) renameClinic(active.id, name).catch(() => {});
    router.replace((useSettings.getState().uiMode === "planner" ? "/planner/home" : "/") as never);
  };

  // ── الحساب ──
  const syncNow = async (userId: string) => {
    setSync({ syncStatus: "syncing", syncError: null });
    try {
      await runSync(userId, true);
      setSync({ syncStatus: "ok", lastSyncAt: Date.now() });
    } catch (e: any) {
      setSync({ syncStatus: "error", syncError: e?.message ?? "تعذّرت المزامنة" });
    }
  };

  /** يربط الجهاز بالحساب ويسحب بياناته. يعيد false إن ألغى المستخدم (لحساب مختلف عمّا على الجهاز) */
  const claimDevice = (userId: string) =>
    new Promise<boolean>((resolve) => {
      (async () => {
        const owner = await getOwner();
        if (owner && owner !== userId) {
          Alert.alert(
            "حساب مختلف",
            "هذا الجهاز يحتوي بيانات حساب آخر. للمتابعة ستُحذف بيانات الجهاز المحلية ويُحمَّل محتوى هذا الحساب.",
            [
              { text: "إلغاء", style: "cancel", onPress: () => { supabase.auth.signOut(); resolve(false); } },
              {
                text: "متابعة",
                style: "destructive",
                onPress: async () => {
                  wipeLocal();
                  useOrg.getState().reset();
                  await clearLocalClinic();
                  await setOwner(userId);
                  await syncNow(userId);
                  resolve(true);
                },
              },
            ],
            { cancelable: false },
          );
          return;
        }
        await setOwner(userId);
        await syncNow(userId);
        resolve(true);
      })().catch(() => resolve(false));
    });

  /** بعد تسجيل الدخول: عيادة مضبوطة سابقًا (من السحابة) = نتخطّى الإعداد */
  const afterAuth = async (userId: string) => {
    const ok = await claimDevice(userId);
    if (!ok) return;
    const st = useSettings.getState();
    // عضو في عيادة غيره (سكرتيرة/طبيب مدعو): بيانات العيادة جاءت من مالكها، فلا نطلب منه إعداد عيادة
    const role = useOrg.getState().active()?.role;
    if (st.clinicName.trim() || (role && role !== "owner")) {
      await finish();
      return;
    }
    setClinicName(st.clinicName);
    setDoctorName(st.doctorName);
    setStep("clinic");
  };

  /** تسجيل دخول أو إنشاء حساب. يعيد معرّف المستخدم، أو null (بيانات ناقصة، أو بانتظار تأكيد البريد) */
  const authenticate = async (mode: "in" | "up", afterConfirm = ""): Promise<string | null> => {
    if (!email.trim() || password.length < 8) {
      Alert.alert("بيانات ناقصة", "أدخل بريدًا صحيحًا وكلمة مرور من 8 أحرف على الأقل (بيانات المرضى حساسة).");
      return null;
    }
    const creds = { email: email.trim(), password };
    const res = mode === "in" ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    if (res.error) throw res.error;
    if (!res.data.session) {
      Alert.alert("تحقق من بريدك", `أرسلنا رابط تأكيد. افتحه ثم عُد وسجّل الدخول. ${afterConfirm}`.trim());
      return null;
    }
    setPassword("");
    return res.data.session.user.id;
  };

  const submit = async (mode: "in" | "up") => {
    setBusy(true);
    try {
      const uid = await authenticate(mode);
      if (uid) await afterAuth(uid);
    } catch (e: any) {
      Alert.alert("تعذّر الدخول", e?.message ?? "حدث خطأ غير متوقع");
    } finally {
      setBusy(false);
    }
  };

  // ── الانضمام بدعوة ──
  /** بيانات مرضى على الجهاز تُرفع لعيادتك الشخصية ثم تُستبدل ببيانات العيادة المدعوّ إليها: نطلب تأكيدًا قبل ذلك */
  const confirmLocalData = () =>
    new Promise<boolean>((resolve) => {
      if (!useClinic.getState().patients.length) {
        resolve(true);
        return;
      }
      Alert.alert(
        "بيانات على هذا الجهاز",
        "على هذا الجهاز بيانات مرضى. عند الانضمام تُرفع إلى عيادتك الشخصية في السحابة (تبقى محفوظة)، ثم تُستبدل على الجهاز ببيانات العيادة المدعوّ إليها.",
        [
          { text: "إلغاء", style: "cancel", onPress: () => resolve(false) },
          { text: "متابعة", onPress: () => resolve(true) },
        ],
        { cancelable: false },
      );
    });

  /** يربط الجهاز بالحساب، ينضم بالرمز، ثم يبدّل إلى العيادة المدعوّ إليها ويسحب بياناتها وإعداداتها (الاسم، الشعار، الدوام، العملة) */
  const joinWithCode = async (userId: string) => {
    if (!(await confirmLocalData())) return;
    const ok = await claimDevice(userId);
    if (!ok) return;
    let cid: string;
    try {
      cid = await joinClinic(joinCode);
    } catch (e) {
      Alert.alert("تعذّر الانضمام", orgError(e));
      return;
    }
    try {
      await useOrg.getState().load(userId, true);
      await switchClinic(userId, cid);
    } catch {
      // الدعوة استُهلكت والعضوية قائمة؛ التبديل يُعاد لاحقًا من «العيادة والأعضاء»
      Alert.alert(
        "تم الانضمام",
        "انضممت إلى العيادة لكن تعذّر تحميل بياناتها الآن. عند توفر الاتصال افتح «الحساب والمزامنة ← العيادة والأعضاء» وبدّل إلى العيادة.",
      );
      await finish();
      return;
    }
    const active = useOrg.getState().active();
    const role = active?.role ?? null;
    setJoinCode("");
    setJoinedRole(role);
    if (role) Alert.alert("تم الانضمام", `أنت الآن «${ROLE_LABEL[role]}» في «${active?.name ?? "العيادة"}».`);
    setStep(role === "doctor" ? "me" : "prayer");
  };

  /** mode: تسجيل دخول/إنشاء حساب ثم انضمام؛ بلا mode = المستخدم مسجّل الدخول أصلًا */
  const runJoin = async (mode?: "in" | "up") => {
    if (joinCode.trim().length < 6) {
      Alert.alert("رمز ناقص", "أدخل رمز الدعوة كاملًا.");
      return;
    }
    setBusy(true);
    try {
      const uid = mode ? await authenticate(mode, "ثم أعد إدخال رمز الدعوة.") : (session?.user.id ?? null);
      if (uid) await joinWithCode(uid);
    } catch (e: any) {
      Alert.alert("تعذّرت العملية", orgError(e));
    } finally {
      setBusy(false);
    }
  };

  // ── العيادة ──
  const choosePhoto = async () => {
    try {
      const v = await pickLogo();
      if (v) setClinicLogo(v);
    } catch {
      Alert.alert("تعذّر اختيار الصورة", "تأكد من السماح للتطبيق بالوصول إلى الصور.");
    }
  };

  const nextFromClinic = () => {
    if (!clinicName.trim()) {
      Alert.alert("اسم العيادة مطلوب", "اكتب اسم عيادتك ليظهر في التطبيق والمستندات ورسائل المرضى.");
      return;
    }
    // نحفظ فورًا حتى لا يضيع ما كُتب لو أُغلق التطبيق
    useSettings.getState().update({
      clinicName: clinicName.trim(),
      clinicLogo,
      doctorName: doctorName.trim(),
      clinicSpecialty: specialty.trim(),
      clinicPhone: phone.trim(),
      clinicAddress: address.trim(),
    });
    setStep("work");
  };

  // ── التفضيلات ──
  const locate = async () => {
    setBusy(true);
    try {
      const Location = await import("expo-location");
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("الإذن مطلوب", "فعّل إذن الموقع للتطبيق من إعدادات الهاتف، أو غيّر الموقع لاحقًا من إعدادات الصلاة.");
        return;
      }
      const pos =
        (await Location.getLastKnownPositionAsync()) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const { latitude: lat, longitude: lng } = pos.coords;
      let name = "موقعي";
      try {
        const g = (await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }))[0];
        name = g?.city || g?.subregion || g?.region || name;
      } catch {}
      useSettings.getState().update({ location: { name, lat, lng } });
      setCity({ name, lat, lng });
      // الطقس: مدينة الجهاز بدل المدينة الافتراضية إن لم يضف المستخدم غيرها
      const w = useWeather.getState();
      const city = { id: `gps-${lat.toFixed(2)}-${lng.toFixed(2)}`, name, lat, lng };
      if (w.cities.length === 1 && w.cities[0].id === DEFAULT_CITY.id) {
        useWeather.setState({ cities: [city], index: 0 });
        w.refresh(true);
      } else {
        w.addCity(city);
      }
      setPlaceName(name);
    } catch {
      Alert.alert("تعذّر تحديد الموقع", "شغّل GPS وجرّب مجددًا، أو اضبطه لاحقًا من إعدادات الصلاة.");
    } finally {
      setBusy(false);
    }
  };

  const askNotifications = async () => setNotifOk(await ensureNotificationPermission());

  const toggleDay = (d: number) => setWorkDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  const nextFromWork = () => {
    if (!workDays.length) {
      Alert.alert("اختر يوم دوام واحدًا على الأقل", "يُستعمل لحجز المواعيد التلقائية.");
      return;
    }
    if (workFrom >= workTo) {
      Alert.alert("ساعات الدوام", "وقت النهاية يجب أن يكون بعد وقت البداية.");
      return;
    }
    const cur = currency.trim() || "ل.س";
    useSettings.getState().update({
      workDays: [...workDays].sort((a, b) => a - b),
      workFrom,
      workTo,
      currency: cur,
      usdRate: cur === "$" ? 0 : toNum(usd),
      docLang,
    });
    setStep("prayer");
  };

  const nextFromPrayer = () => {
    useSettings.getState().update({ prayerMethod: method, madhab });
    setStep("ui");
  };

  const nextFromUi = () => {
    if (uiMode === "classic") {
      if (!Object.values(shown).some(Boolean) && !showTasks) {
        Alert.alert("اختر شيئًا واحدًا على الأقل", "الرئيسية لا يمكن أن تكون فارغة.");
        return;
      }
      useHomeLayout.setState((st) => ({ items: st.items.map((i) => ({ ...i, hidden: !shown[i.id] })) }));
      useSettings.getState().update({ homeShowTasks: showTasks });
    }
    useSettings.getState().update({ uiMode });
    setStep("app");
  };

  /** القفل: نتأكد أن الهاتف فيه بصمة/رمز ونجرّب المصادقة مرة قبل التفعيل حتى لا يُقفل المستخدم خارج تطبيقه */
  const toggleLock = async () => {
    if (lockOn) {
      useDevice.getState().set({ lockEnabled: false });
      setLockOn(false);
      return;
    }
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (level === LocalAuthentication.SecurityLevel.NONE) {
        Alert.alert("لا يوجد قفل للهاتف", "فعّل بصمة أو رمزًا أو نمطًا لقفل الهاتف من إعدادات النظام ثم أعد المحاولة.");
        return;
      }
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: "تأكيد تفعيل القفل", cancelLabel: "إلغاء", disableDeviceFallback: false });
      if (!r.success) return;
      useDevice.getState().set({ lockEnabled: true });
      setLockOn(true);
    } catch {
      Alert.alert("تعذّر تفعيل القفل", "جرّب لاحقًا من «الأمان» في الإعدادات.");
    }
  };

  const done = async () => {
    await finish({ uiMode });
  };

  // ───────────── الواجهة ─────────────
  if (step === "account") {
    return (
      <Screen title="أهلًا بك" subtitle="لنجهّز التطبيق لعيادتك">
        <Dots step={step} />
        <View className="items-center mb-4">
          <Logo size={88} app />
        </View>
        {session ? (
          <Card>
            <View className="flex-row items-center gap-2 mb-1">
              <Ionicons name="checkmark-circle" size={20} color="#16A34A" />
              <Text w="semi" className="flex-1" numberOfLines={1}>
                {session.user.email}
              </Text>
            </View>
            <Text className="text-muted text-sm mb-3">أنت مسجّل الدخول. تابع لإعداد العيادة.</Text>
            <Button label="متابعة" icon="arrow-back" disabled={busy} onPress={async () => { setBusy(true); try { await afterAuth(session.user.id); } finally { setBusy(false); } }} />
            <View className="h-2" />
            <Button label="لدي رمز دعوة لعيادة" icon="person-add" variant="ghost" disabled={busy} onPress={() => setStep("join")} />
          </Card>
        ) : (
          <>
            <Card>
              <Text className="text-muted mb-3 leading-6">
                سجّل الدخول لحفظ بيانات عيادتك في السحابة ومزامنتها بين أجهزتك، أو أنشئ حسابًا جديدًا إن كانت أول مرة.
              </Text>
              <Field
                label="البريد الإلكتروني"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
              />
              <Field
                label="كلمة المرور"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="password"
                hint="8 أحرف على الأقل"
              />
              <Button label="تسجيل الدخول" icon="log-in" disabled={busy} onPress={() => submit("in")} />
              <View className="h-2" />
              <Button label="إنشاء حساب جديد" variant="outline" disabled={busy} onPress={() => submit("up")} />
              <View className="h-2" />
              <Button label="نسيت كلمة المرور؟" variant="ghost" onPress={() => router.push("/account" as never)} />
            </Card>
            <View className="h-3" />
            <Button label="لدي رمز دعوة (سكرتارية / طبيب مدعو)" variant="soft" icon="person-add" disabled={busy} onPress={() => setStep("join")} />
            <View className="h-2" />
            <Button label="المتابعة بدون حساب" variant="ghost" icon="phone-portrait-outline" disabled={busy} onPress={() => setStep("clinic")} />
            <Text className="text-muted text-xs text-center mt-2 leading-5">
              التطبيق يعمل بدون حساب، وتبقى البيانات على هذا الجهاز. يمكنك ربط حساب لاحقًا من «الحساب والمزامنة».
            </Text>
          </>
        )}
      </Screen>
    );
  }

  if (step === "join") {
    return (
      <Screen title="الانضمام إلى عيادة" subtitle="بدعوة من مالك العيادة">
        <Dots step={step} />
        <Card>
          <Text className="text-muted mb-3 leading-6">
            اطلب من مالك العيادة رمز دعوة (من «العيادة والأعضاء» في تطبيقه). تحصل على دورك وبيانات العيادة تلقائيًا، فلا تحتاج لإعداد عيادة جديدة.
          </Text>
          <Field
            label="رمز الدعوة"
            value={joinCode}
            onChangeText={(t: string) => setJoinCode(t.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          {session ? (
            <>
              <Text className="text-xs text-muted mb-3" numberOfLines={1}>
                الحساب: {session.user.email}
              </Text>
              <Button label="انضمام" icon="enter" disabled={busy} onPress={() => runJoin()} />
            </>
          ) : (
            <>
              <Field
                label="البريد الإلكتروني"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
              />
              <Field
                label="كلمة المرور"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="password"
                hint="8 أحرف على الأقل"
              />
              <Button label="إنشاء حساب والانضمام" icon="person-add" disabled={busy} onPress={() => runJoin("up")} />
              <View className="h-2" />
              <Button label="لدي حساب — دخول والانضمام" icon="log-in" variant="outline" disabled={busy} onPress={() => runJoin("in")} />
            </>
          )}
        </Card>
        <View className="h-3" />
        <Button label="رجوع" variant="ghost" onPress={() => setStep("account")} />
      </Screen>
    );
  }

  if (step === "me") {
    return (
      <Screen title="اسمك" subtitle="يظهر في الوصفات والمستندات التي تصدرها">
        <Dots step={step} />
        <Card>
          <Field label="اسم الطبيب" value={doctorName} onChangeText={setDoctorName} placeholder="د. ..." />
          <Text className="text-xs text-muted leading-5">اسمك شخصي. بيانات العيادة (الاسم والشعار والهاتف والعنوان) أخذتها من مالك العيادة.</Text>
        </Card>
        <View className="h-3" />
        <Button
          label="التالي"
          icon="arrow-back"
          onPress={() => {
            useSettings.getState().update({ doctorName: doctorName.trim() });
            setStep("prayer");
          }}
        />
      </Screen>
    );
  }

  if (step === "clinic") {
    return (
      <Screen title="عيادتك" subtitle="يظهر هذا في التطبيق والمستندات ورسائل المرضى">
        <Dots step={step} />
        <Card>
          <View className="flex-row items-center gap-3 mb-4">
            <Logo uri={clinicLogo} size={76} icon="storefront" bg="#16A34A" />
            <View className="flex-1">
              <Text w="semi">شعار العيادة</Text>
              <Text className="text-xs text-muted mb-2">اختياري — يمكن تغييره لاحقًا</Text>
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button label={clinicLogo ? "تغيير" : "اختيار صورة"} icon="image" variant="soft" small onPress={choosePhoto} />
                </View>
                {clinicLogo ? (
                  <View className="flex-1">
                    <Button label="إزالة" icon="trash-outline" variant="ghost" small onPress={() => setClinicLogo("")} />
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          <Field label="اسم العيادة *" value={clinicName} onChangeText={setClinicName} placeholder="عيادة د. ..." />
          <Field label="اسم الطبيب" value={doctorName} onChangeText={setDoctorName} placeholder="د. ..." />
          <Field label="الاختصاص" value={specialty} onChangeText={setSpecialty} placeholder="طبيب أسنان — جراحة الفم والفكين" />
          <Field label="هاتف العيادة" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+963 ..." />
          <Field label="العنوان" value={address} onChangeText={setAddress} placeholder="المدينة - الشارع - بجانب ..." />
          <Text className="text-xs text-muted leading-5">الهاتف والعنوان والاختصاص تظهر في ترويسة الوصفات والفواتير (اتركها فارغة لإخفائها).</Text>
        </Card>
        <View className="h-3" />
        <Button label="التالي" icon="arrow-back" onPress={nextFromClinic} />
        <View className="h-2" />
        <Button label="رجوع" variant="ghost" onPress={() => setStep("account")} />
      </Screen>
    );
  }

  if (step === "work") {
    return (
      <Screen title="الدوام والمالية" subtitle="تُحجز المواعيد التلقائية ضمن دوامك فقط">
        <Dots step={step} />
        <Card>
          <FieldRow label="أيام الدوام (غير المحدّدة عطلة)">
            <View className="flex-row flex-wrap gap-2">
              {DAYS.map((x) => (
                <Chip key={x.d} label={x.label} selected={workDays.includes(x.d)} onPress={() => toggleDay(x.d)} />
              ))}
            </View>
          </FieldRow>
          <FieldRow label="بداية الدوام">
            <View className="flex-row flex-wrap gap-2">
              {FROM_OPTS.map((t) => (
                <Chip key={t} label={t} selected={workFrom === t} onPress={() => setWorkFrom(t)} />
              ))}
            </View>
          </FieldRow>
          <FieldRow label="نهاية الدوام">
            <View className="flex-row flex-wrap gap-2">
              {TO_OPTS.map((t) => (
                <Chip key={t} label={t} selected={workTo === t} onPress={() => setWorkTo(t)} />
              ))}
            </View>
          </FieldRow>
        </Card>
        <View className="h-3" />
        <Card>
          <FieldRow label="عملة العيادة">
            <View className="flex-row flex-wrap gap-2">
              {CURRENCIES.map((c) => (
                <Chip key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} />
              ))}
            </View>
          </FieldRow>
          <Field label="أو اكتب رمز عملتك" value={currency} onChangeText={setCurrency} placeholder="ل.س" />
          {currency.trim() !== "$" ? (
            <Field
              label="سعر الدولار بعملتك (اختياري)"
              value={usd}
              onChangeText={setUsd}
              keyboardType="decimal-pad"
              placeholder="مثال: 15000"
              hint="لتسعير الإجراءات والدفع بالدولار. يمكن تركه فارغًا."
            />
          ) : null}
          <FieldRow label="لغة المستندات">
            <Segmented
              value={docLang}
              onChange={setDocLang}
              options={[
                { value: "ar", label: "عربي فقط" },
                { value: "both", label: "عربي + English" },
              ]}
            />
          </FieldRow>
        </Card>
        <View className="h-3" />
        <Button label="التالي" icon="arrow-back" onPress={nextFromWork} />
        <View className="h-2" />
        <Button label="رجوع" variant="ghost" onPress={() => setStep("clinic")} />
      </Screen>
    );
  }

  if (step === "prayer") {
    return (
      <Screen title="الموقع والصلاة" subtitle="مواقيت الصلاة والقبلة والطقس">
        <Dots step={step} />
        <Card>
          <Text w="semi" className="mb-1">
            الموقع
          </Text>
          <Text className="text-xs text-muted mb-3 leading-5">
            لضبط المواقيت والقبلة والطقس على مدينتك. إن تخطّيته يُستعمل موقع افتراضي ويمكن تغييره من إعدادات الصلاة.
          </Text>
          <Button
            label={placeName ? `الموقع: ${placeName} — تحديث` : "تحديد موقعي تلقائيًا"}
            icon="location"
            variant={placeName ? "soft" : "solid"}
            disabled={busy}
            onPress={locate}
          />
        </Card>
        <View className="h-3" />
        <Card>
          <FieldRow label="طريقة حساب المواقيت">
            <View className="flex-row flex-wrap gap-2">
              {(Object.keys(PRAYER_METHODS) as PrayerMethodKey[]).map((k) => (
                <Chip key={k} label={PRAYER_METHODS[k].label} selected={method === k} onPress={() => setMethod(k)} />
              ))}
            </View>
          </FieldRow>
          <FieldRow label="المذهب (وقت العصر)">
            <Segmented
              value={madhab}
              onChange={setMadhab}
              options={[
                { value: "shafi", label: "جمهور (ظل مثل)" },
                { value: "hanafi", label: "حنفي (ظلان)" },
              ]}
            />
          </FieldRow>
        </Card>
        <View className="h-3" />
        <Card>
          <Text w="semi" className="mb-1">
            الإشعارات
          </Text>
          <Text className="text-xs text-muted mb-3 leading-5">لتذكير المواعيد والصلاة والمنبّهات.</Text>
          <Button
            label={notifOk ? "الإشعارات مفعّلة" : notifOk === false ? "مرفوضة — فعّلها من إعدادات الهاتف" : "السماح بالإشعارات"}
            icon={notifOk ? "checkmark-circle" : "notifications"}
            variant={notifOk ? "soft" : "outline"}
            onPress={askNotifications}
          />
        </Card>
        <View className="h-3" />
        <Button label="التالي" icon="arrow-back" disabled={busy} onPress={nextFromPrayer} />
        <View className="h-2" />
        <Button label="رجوع" variant="ghost" onPress={() => setStep(prevOf("prayer") ?? "account")} />
      </Screen>
    );
  }

  if (step === "ui") {
    return (
      <Screen title="الواجهة" subtitle="كيف تريد أن يبدو التطبيق؟">
        <Dots step={step} />
        <Card>
          <FieldRow label="واجهة التطبيق">
            <Segmented
              value={uiMode}
              onChange={setUiMode}
              options={[
                { value: "classic", label: "الكلاسيكية" },
                { value: "planner", label: "الجديدة (المنظّم)" },
              ]}
            />
          </FieldRow>
          <Text className="text-xs text-muted leading-5">يمكن التبديل بينهما لاحقًا من الإعدادات.</Text>
        </Card>
        {uiMode === "classic" ? (
          <>
            <View className="h-3" />
            <Card>
              <Text w="semi" className="mb-1">
                ماذا تريد أن يظهر في الرئيسية؟
              </Text>
              <Text className="text-xs text-muted mb-3 leading-5">
                المحدَّد يظهر، وما لا يهمّك اضغطه لإخفائه. يمكن تغيير ذلك وترتيب الكتل لاحقًا من تحرير الرئيسية.
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {BLOCKS.map((b) => (
                  <Chip
                    key={b.id}
                    label={b.title}
                    icon={b.icon as IconName}
                    selected={!!shown[b.id]}
                    onPress={() => setShown((cur) => ({ ...cur, [b.id as BlockId]: !cur[b.id] }))}
                  />
                ))}
                <Chip label="مهام اليوم" icon="checkbox-outline" selected={showTasks} onPress={() => setShowTasks((v) => !v)} />
              </View>
            </Card>
          </>
        ) : null}
        <View className="h-3" />
        <Button label="التالي" icon="arrow-back" onPress={nextFromUi} />
        <View className="h-2" />
        <Button label="رجوع" variant="ghost" onPress={() => setStep("prayer")} />
      </Screen>
    );
  }

  return (
    <Screen title="آخر خطوة" subtitle="حماية بيانات المرضى">
      <Dots step={step} />
      <Card>
        <Text w="semi" className="mb-1">
          قفل التطبيق
        </Text>
        <Text className="text-xs text-muted mb-3 leading-5">
          يطلب البصمة أو رمز الهاتف عند فتح التطبيق لحماية بيانات المرضى. يُجرَّب مرة قبل التفعيل.
        </Text>
        <Button
          label={lockOn ? "القفل مفعّل — إيقاف" : "تفعيل القفل"}
          icon={lockOn ? "lock-closed" : "finger-print"}
          variant={lockOn ? "soft" : "outline"}
          onPress={toggleLock}
        />
      </Card>
      <View className="h-3" />
      <Button label="ابدأ الاستخدام" icon="checkmark" disabled={busy} onPress={done} />
      <View className="h-2" />
      <Button label="رجوع" variant="ghost" onPress={() => setStep("ui")} />
    </Screen>
  );
}
