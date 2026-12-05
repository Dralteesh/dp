import { Clr } from "@/design/ui";
import { Pressable } from "@/components/ui/Press";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { SceneDisc, SceneFront, SceneGlow } from "@/components/prayer/PrayerScene2";
import { CrossSky, Fade } from "@/components/prayer/SkyFx";
import { WeatherBehind, WeatherFront } from "@/components/prayer/WeatherSky";
import { PrayerToolsSheet } from "@/components/prayer/PrayerToolsSheet";
import { StarField } from "@/components/prayer/StarField";
import { Text } from "@/components/ui/Text";
import { PRAYER_THEMES_2, skyKey2 } from "@/constants/prayerThemes2";
import { useNow } from "@/hooks/useNow";
import { addDays, combine, fmtCountdown, fmtDateFull, fmtTimeDate, todayISO } from "@/lib/dates";
import type { PrayerKey } from "@/types";
import { setWeatherReturn } from "@/lib/navReturn";
import { dimOf, skyWeatherOf, tintSky } from "@/lib/skyWeather";
import { ICON_OF, kindOf, labelOf } from "@/lib/weather";
import { fmtTemp } from "@/lib/weatherInsights";
import { CITY, PRAYER_LABELS, PRAYER_METHODS, PRAYER_ORDER, getPrayerTimes, nextPrayer } from "@/lib/prayer";
import { usePrayerLog, type FardKey } from "@/store/usePrayerLog";
import { usePrayerTools } from "@/store/usePrayerTools";
import { useSettings } from "@/store/useSettings";
import { useWeather } from "@/store/useWeather";

type NextT = ReturnType<typeof nextPrayer>;

/** العدّاد بالثانية (ساعته الخاصة) */
function LiveCountdown({ next, color, size = 20 }: { next: NextT; color: string; size?: number }) {
  const now = useNow(1000);
  const remaining = Math.max(0, next.time.getTime() - now.getTime());
  return (
    <Text w="bold" style={{ color, fontSize: size, lineHeight: size + 10, fontVariant: ["tabular-nums"] }}>
      {fmtCountdown(remaining)}
    </Text>
  );
}

/** شريط تقدّم الوقت نحو الصلاة القادمة (يتحرك كل ثانية) */
function LiveBar({ next, color, track }: { next: NextT; color: string; track: string }) {
  const now = useNow(1000);
  const remaining = next.time.getTime() - now.getTime();
  const span = next.time.getTime() - next.previous.getTime();
  const progress = Math.min(1, Math.max(0, 1 - remaining / span));
  return (
    <View style={{ height: 5, borderRadius: 3, backgroundColor: track, overflow: "hidden", marginTop: 10 }}>
      <View style={{ width: `${progress * 100}%`, height: 5, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

/** مفتاح تنبيه أخضر كالمرجع الليلي */
function Toggle({ on, onPress }: { on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel="تنبيه الصلاة القادمة" accessibilityRole="switch" accessibilityState={{ checked: on }}>
      <View style={{ width: 52, height: 30, borderRadius: 15, backgroundColor: on ? "#34C759" : "rgba(255,255,255,0.28)" }}>
        <View
          style={{
            position: "absolute",
            top: 3,
            ...(on ? { end: 3 } : { start: 3 }),
            width: 24,
            height: 24,
            borderRadius: 12,
            backgroundColor: Clr.surface,
          }}
        />
      </View>
    </Pressable>
  );
}

const ROW_H = 54;
const ICON_OF_PRAYER: Record<PrayerKey, string> = {
  fajr: "cloudy-night-outline",
  sunrise: "sunny-outline",
  dhuhr: "sunny",
  asr: "partly-sunny-outline",
  maghrib: "cloudy-outline",
  isha: "moon-outline",
};

export function PrayerScreenScenic() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // الشاشة تتجدد كل 15 ثانية (يكفي لتغيّر الصلاة والسماء)؛ العدّاد والمدار لهما ساعتهما الخاصة (LiveCountdown/LiveRing)
  // حتى لا تُعاد رسم الشاشة كلها كل ثانية فتتأخر الضغطات
  const now = useNow(15_000);
  const prayerMethod = useSettings((s) => s.prayerMethod);
  const madhab = useSettings((s) => s.madhab);
  const prayerAdjust = useSettings((s) => s.prayerAdjust);
  const prayerNotify = useSettings((s) => s.prayerNotify);
  const location = useSettings((s) => s.location);
  const mosque = useSettings((s) => s.mosque);
  const toggleNotify = useSettings((s) => s.toggleNotify);
  const doneLog = usePrayerLog((s) => s.done);
  const markDone = usePrayerLog((s) => s.markDone);
  const unmark = usePrayerLog((s) => s.unmark);

  // ضغط مطوّل على تبويب الصلاة يفتح نافذة الأدوات (حتى لو كانت الشاشة تُفتح للتو)
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsPending = usePrayerTools((s) => s.pending);
  const consumeTools = usePrayerTools((s) => s.consume);
  useEffect(() => {
    if (toolsPending) {
      setToolsOpen(true);
      consumeTools();
    }
  }, [toolsPending, consumeTools]);

  // الشاشة داكنة: نجعل أيقونات شريط الحالة فاتحة وهي ظاهرة فقط
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      // نجدّد الطقس المنتهي فقط (يُستخدم لسماء الصلاة)
      useWeather.getState().refreshAll().catch(() => {});
      return () => setFocused(false);
    }, []),
  );

  // طقس مدينتك الأولى يلوّن السماء ويحرّكها
  const wx = useWeather((s) => (s.cities[0] ? s.cache[s.cities[0].id] : undefined));
  const units = useWeather((s) => s.units);

  const [iso, setIso] = useState(todayISO());
  const isToday = iso === todayISO();

  const times = useMemo(
    () => getPrayerTimes(combine(iso, "12:00"), { prayerMethod, madhab, prayerAdjust }),
    [iso, prayerMethod, madhab, prayerAdjust, location],
  );

  const minuteKey = Math.floor(now.getTime() / 60000);
  const next = useMemo(
    () => nextPrayer(new Date(), { prayerMethod, madhab, prayerAdjust }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minuteKey, prayerMethod, madhab, prayerAdjust, location],
  );
  const sky = useMemo(
    () => skyKey2(new Date(), { prayerMethod, madhab, prayerAdjust }, next.key),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minuteKey, prayerMethod, madhab, prayerAdjust, location, next.key],
  );
  const theme = PRAYER_THEMES_2[sky];
  const lightInk = theme.ink === Clr.white || theme.ink === Clr.white;
  const chipBg = lightInk ? "rgba(255,255,255,0.2)" : "rgba(16,49,90,0.1)";

  const sw = useMemo(
    () => skyWeatherOf(wx, minuteKey * 60000),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wx, minuteKey],
  );
  const wKind = sw.kind;
  const wLevel = sw.level;
  const wWind = sw.wind;
  const skyColors = useMemo(() => tintSky(theme.sky, { kind: wKind, level: wLevel, wind: wWind }, theme.night), [theme, wKind, wLevel, wWind]);
  const dim = dimOf(wKind);
  const wxFresh = !!wx && minuteKey * 60000 - wx.fetchedAt < 3 * 60 * 60 * 1000;

  const openWeather = useCallback(() => {
    // نعرض مدينتك الأولى (التي تلوّن السماء) ونعود إلى الصلاة بزر الرجوع
    useWeather.getState().setIndex(0);
    setWeatherReturn("/prayer");
    router.push("/weather" as never);
  }, [router]);


  // اللوح السفلي يتحدد ارتفاعه بمحتواه، والمشهد يستند إليه ويدخل تحته قليلًا
  const [panelH, setPanelH] = useState(330);
  // ارتفاع الترويسة + العدّاد (يُقاس فعليًا)
  const [topH, setTopH] = useState(250);

  // المشهد يُحجَّم بحيث يبدأ مدار التقدّم دائمًا تحت العدّاد فلا يحجب الشمس أو القمر
  const SCENE_W = 360;
  const SCENE_H = 300;
  const RING_TOP = theme.discY - theme.discR - 10; // أعلى نقطة في القرص وتوهّجه (بوحدات المشهد)
  // الوضع الأفقي: السماء والعدّاد في جهة، ولوح الصلوات عمود جانبي قابل للتمرير في الجهة الأخرى
  const land = width > height;
  const side = Math.max(insets.left, insets.right); // هامش النتوء/الإيماءات
  const panelW = land ? Math.min(Math.round(width * 0.46), 440) : width;
  const skyW = land ? width - panelW : width;
  const sceneGap = land ? 16 : panelH - 40; // المسافة بين أسفل المشهد وأسفل الشاشة
  const sceneBottom = height - sceneGap; // الحافة السفلية للمشهد (إحداثي الشاشة)
  const fitScale = (sceneBottom - topH - 6) / (SCENE_H - RING_TOP);
  const scale = Math.max(0.5, Math.min(skyW / SCENE_W, fitScale));
  const sceneH = SCENE_H * scale;
  // حدود نطاق الغيوم: من أسفل العدّاد إلى خط الأفق (سطوح المباني)
  const sceneTop = height - sceneGap - sceneH;
  const zoneTop = Math.round(topH + 6);
  const zoneBottom = Math.max(zoneTop + 80, Math.round(sceneTop + 168 * scale));
  const sceneBox = land
    ? ({ position: "absolute", start: 0, width: skyW, bottom: sceneGap, height: sceneH } as const)
    : ({ position: "absolute", left: 0, right: 0, bottom: sceneGap, height: sceneH } as const);
  const layer = {
    kind: wKind,
    level: wLevel,
    wind: wWind,
    night: theme.night,
    width: Math.round(width),
    height: Math.round(height),
    zoneTop,
    zoneBottom,
  };

  // اللوح يفتح على الصلاة القادمة (صف قبلها ظاهر)
  const listRef = useRef<ScrollView>(null);
  const nextIdx = isToday ? PRAYER_ORDER.indexOf(next.key) : 0;
  useEffect(() => {
    listRef.current?.scrollTo({ y: Math.max(0, (nextIdx - 1) * ROW_H), animated: false });
  }, [nextIdx, iso]);

  const muted = "rgba(255,255,255,0.58)";
  const nextAccent = theme.night ? "#8FBBFF" : theme.accent;

  const rows = PRAYER_ORDER.map((k, i) => {
    const isNext = isToday && next.key === k && next.time.getTime() === times[k].getTime();
    const on = prayerNotify[k];
    const fard = k !== "sunrise";
    const prayed = fard && !!doneLog[iso]?.[k as FardKey];
    const past = iso < todayISO() || (isToday && times[k].getTime() < now.getTime());
    const status = isNext
      ? "التالية"
      : prayed
        ? "تمت الصلاة"
        : !fard
          ? "وقت الشروق"
          : past
            ? "لم تُسجَّل"
            : "قادمة";
    const iq = mosque?.iqama[k] as number | undefined;
    return (
      <View key={k} style={{ height: ROW_H, flexDirection: "row", alignItems: "center" }}>
        {/* خط الخطّ الزمني بين الدوائر */}
        <View
          style={{
            position: "absolute",
            start: 19,
            width: 2,
            top: i === 0 ? ROW_H / 2 : 0,
            bottom: i === PRAYER_ORDER.length - 1 ? ROW_H / 2 : 0,
            backgroundColor: "rgba(255,255,255,0.14)",
          }}
        />
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isNext ? theme.accent : prayed ? "rgba(52,199,89,0.3)" : "rgba(255,255,255,0.1)",
          }}
        >
          <Ionicons
            name={(prayed ? "checkmark" : ICON_OF_PRAYER[k]) as never}
            size={19}
            color={isNext ? Clr.white : prayed ? "#5EE08A" : "rgba(255,255,255,0.78)"}
          />
          {isNext ? (
            <View
              style={{
                position: "absolute",
                top: -1,
                end: -1,
                width: 11,
                height: 11,
                borderRadius: 6,
                backgroundColor: "#34C759",
                borderWidth: 2,
                borderColor: theme.ground,
              }}
            />
          ) : null}
        </View>

        <View style={{ flex: 1, marginStart: 12 }}>
          <Text w={isNext ? "bold" : "semi"} style={{ color: Clr.white, fontSize: 15, opacity: isNext || !past ? 1 : 0.75 }}>
            {PRAYER_LABELS[k]}
          </Text>
          <Text numberOfLines={1} style={{ color: isNext ? nextAccent : muted, fontSize: 11 }}>
            {status}
            {iq ? ` • إقامة ${fmtTimeDate(new Date(times[k].getTime() + iq * 60000))}` : ""}
          </Text>
        </View>

        <Text w="bold" style={{ color: Clr.white, fontSize: 15, fontVariant: ["tabular-nums"], opacity: isNext || !past ? 1 : 0.75 }}>
          {fmtTimeDate(times[k])}
        </Text>

        {fard ? (
          <Pressable
            onPress={() => (prayed ? unmark(iso, k as FardKey) : markDone(iso, k as FardKey))}
            hitSlop={10}
            accessibilityLabel="صليت"
            style={{ marginStart: 12 }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1.5,
                borderColor: prayed ? "#34C759" : "rgba(255,255,255,0.5)",
                backgroundColor: prayed ? "#34C759" : "transparent",
              }}
            >
              {prayed ? <Ionicons name="checkmark" size={14} color={Clr.white} /> : null}
            </View>
          </Pressable>
        ) : (
          <View style={{ width: 22, marginStart: 12 }} />
        )}
        <Pressable onPress={() => toggleNotify(k)} hitSlop={10} style={{ marginStart: 10 }}>
          <Ionicons
            name={on ? "notifications" : "notifications-off-outline"}
            size={19}
            color={Clr.white}
            style={{ opacity: on ? 1 : 0.5 }}
          />
        </Pressable>
      </View>
    );
  });

  const panelContent = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text w="bold" style={{ color: Clr.white, fontSize: 18, lineHeight: 26 }}>
            الصلوات
          </Text>
          <Pressable onPress={() => setIso(todayISO())}>
            <Text style={{ color: muted, fontSize: 11 }}>
              {fmtDateFull(iso)}
              {!isToday ? "  •  العودة لليوم" : ""}
            </Text>
          </Pressable>
        </View>
        <Pressable
          hitSlop={8}
          onPress={() => setIso(addDays(iso, -1))}
          accessibilityLabel="اليوم السابق"
          style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }}
        >
          <Ionicons name="chevron-forward" size={16} color={Clr.white} />
        </Pressable>
        <Pressable
          hitSlop={8}
          onPress={() => setIso(addDays(iso, 1))}
          accessibilityLabel="اليوم التالي"
          style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)", marginStart: 6 }}
        >
          <Ionicons name="chevron-back" size={16} color={Clr.white} />
        </Pressable>
        <Pressable
          onPress={() => router.push("/reminders-prayer" as never)}
          accessibilityLabel="تذكيرات الصلاة"
          style={{ width: 46, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.accent, marginStart: 10 }}
        >
          <Ionicons name="add" size={20} color={Clr.white} />
        </Pressable>
      </View>

      <ScrollView
        ref={listRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={land ? { flex: 1 } : { maxHeight: Math.round(ROW_H * 3.4) }}
        contentContainerStyle={{ paddingBottom: 4 }}
      >
        {rows}
      </ScrollView>

      <Text
        w="semi"
        className="text-center mt-1"
        style={{ color: muted, fontSize: 11 }}
        onPress={() => router.push("/prayer-settings" as never)}
      >
        قارن الأوقات بمسجدك، وعدّل طريقة الحساب من إعدادات الصلاة
      </Text>
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      {focused ? <StatusBar style={lightInk ? "light" : "dark"} /> : null}
      <CrossSky colors={skyColors} />
      {theme.night ? (
        <Animated.View
          key="stars"
          pointerEvents="none"
          entering={FadeIn.duration(1500)}
          exiting={FadeOut.duration(1500)}
          style={StyleSheet.absoluteFill}
        >
          <Fade to={dim.stars}>
            <StarField count={22} />
          </Fade>
        </Animated.View>
      ) : null}

      {/* الشمس/القمر وتوهّجهما (يخفتان بسلاسة خلف الغيوم) */}
      <View pointerEvents="none" style={sceneBox}>
        <Fade to={dim.glow}>
          <SceneGlow sky={sky} />
        </Fade>
        <Fade to={dim.disc}>
          <SceneDisc sky={sky} />
        </Fade>
      </View>

      {/* الغيوم: بين الشمس والجبال (الطيور مرسومة داخل المشهد) */}
      {focused ? <WeatherBehind {...layer} ambient={theme.clouds} birds={false} /> : null}

      {/* الجبال والتلال والنهر والأشجار */}
      <View pointerEvents="none" style={sceneBox}>
        <SceneFront sky={sky} />
      </View>

      {/* المطر والثلج والضباب والبرق: فوق كل شيء ما عدا النصوص */}
      {focused ? <WeatherFront {...layer} /> : null}

      {/* الترويسة */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 + side, marginEnd: land ? panelW : 0 }} onLayout={(e) => setTopH(e.nativeEvent.layout.height)}>
        <View className="flex-row items-center justify-between">
          <View style={{ width: 84, alignItems: "flex-start" }}>
            <Pressable
              onPress={() => setToolsOpen(true)}
              hitSlop={8}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: chipBg }}
              accessibilityLabel="أدوات الصلاة"
            >
              <Ionicons name="apps-outline" size={18} color={theme.ink} />
            </Pressable>
          </View>
          <View className="flex-row gap-2" style={{ width: 84, justifyContent: "flex-end" }}>
            <Pressable
              onPress={() => router.push({ pathname: "/reminders-prayer", params: { only: "dhikr" } } as never)}
              hitSlop={8}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: chipBg }}
              accessibilityLabel="الأذكار"
            >
              <Ionicons name="sparkles-outline" size={18} color={theme.ink} />
            </Pressable>
            <Pressable
              onPress={() => router.push("/prayer-settings" as never)}
              hitSlop={8}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: chipBg }}
              accessibilityLabel="إعدادات الصلاة"
            >
              <Ionicons name="settings-outline" size={18} color={theme.ink} />
            </Pressable>
          </View>
        </View>

        <Pressable onPress={openWeather} accessibilityLabel="فتح الطقس" style={{ marginTop: 6 }}>
          <Text w="bold" style={{ color: theme.ink, fontSize: 28, lineHeight: 40 }}>
            الصلاة القادمة
          </Text>
          <Text style={{ color: theme.ink, opacity: 0.75, fontSize: 12 }}>
            {fmtDateFull(todayISO())} • {location?.name ?? CITY.name} • {PRAYER_METHODS[prayerMethod].label}
          </Text>
        </Pressable>

        {theme.night ? (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 14, marginBottom: 8, gap: 14 }}>
            <Toggle on={!!prayerNotify[next.key]} onPress={() => toggleNotify(next.key)} />
            <Pressable onPress={openWeather} accessibilityLabel="فتح الطقس">
              <Text style={{ color: Clr.white, opacity: 0.85, fontSize: 12 }}>
                {PRAYER_LABELS[next.key]} • {fmtTimeDate(next.time)}
              </Text>
              <LiveCountdown next={next} color={Clr.white} size={24} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={openWeather}
            accessibilityLabel="فتح الطقس"
            style={{
              marginTop: 14,
              marginBottom: 8,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 14,
              backgroundColor: theme.card,
              shadowColor: "#000000",
              shadowOpacity: 0.12,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 3,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="flame" size={14} color={theme.accent} />
                <Text w="semi" style={{ color: theme.accent, fontSize: 12 }}>
                  {PRAYER_LABELS[next.key]}
                </Text>
              </View>
              <Text style={{ color: theme.cardInk, opacity: 0.6, fontSize: 12, fontVariant: ["tabular-nums"] }}>
                {fmtTimeDate(next.time)}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 2 }}>
              <Text style={{ color: theme.cardInk, opacity: 0.7, fontSize: 12 }}>المتبقي</Text>
              <LiveCountdown next={next} color={theme.cardInk} size={22} />
            </View>
            <LiveBar next={next} color={theme.accent} track="rgba(16,49,90,0.1)" />
          </Pressable>
        )}
      </View>

      {/* السماء نفسها: الضغط عليها يفتح الطقس */}
      <Pressable style={{ flex: 1 }} onPress={openWeather} accessibilityLabel="فتح الطقس" />

      {/* شارة الطقس: تلميح بصري بأن السماء تفتح الطقس */}
      <Pressable
        onPress={openWeather}
        hitSlop={8}
        accessibilityLabel="فتح الطقس"
        style={{
          position: "absolute",
          bottom: land ? 20 : panelH + 10,
          start: 16 + side,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 18,
          backgroundColor: "rgba(10,20,40,0.38)",
        }}
      >
        <Ionicons name={(wx ? ICON_OF[kindOf(wx.now.code)] : "partly-sunny") as never} size={16} color={Clr.white} />
        <Text w="semi" className="text-white text-xs">
          {wx && wxFresh ? `${fmtTemp(wx.now.temp, units)} • ${labelOf(wx.now.code, wx.now.isDay)}` : "الطقس"}
        </Text>
        <Ionicons name="chevron-back" size={14} color={Clr.white} style={{ opacity: 0.8 }} />
      </Pressable>

      {/* اللوح السفلي: قائمة الصلوات كخطّ زمني، بلون أرضية المشهد ليلتحم بالجبال */}
      <View
        onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
        style={
          land
            ? {
                position: "absolute",
                top: insets.top + 8,
                bottom: 8,
                end: 8 + side,
                width: panelW - 16 - side,
                backgroundColor: theme.ground,
                borderRadius: 28,
                paddingTop: 14,
                paddingHorizontal: 16,
                paddingBottom: 10,
              }
            : {
                backgroundColor: theme.ground,
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                paddingTop: 14,
                paddingHorizontal: 18,
                // مساحة للشريط السفلي العائم
                paddingBottom: 12 + 86 + insets.bottom,
              }
        }
      >
        {panelContent}
      </View>
      <PrayerToolsSheet visible={toolsOpen} onClose={() => setToolsOpen(false)} />
    </View>
  );
}
