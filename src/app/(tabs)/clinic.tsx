import { Clr } from "@/design/ui";
import { select } from "@/lib/haptics";
import { Pressable } from "@/components/ui/Press";
import { TagPills } from "@/components/clinic/TagPills";
import { Logo } from "@/components/Logo";
import { FreeSlotBanner } from "@/components/clinic/FreeSlotBanner";
import { MedicalAlertBar } from "@/components/clinic/MedicalAlertBar";
import { useTheme } from "@/hooks/useTheme";
import { TYPE_META } from "@/constants/shiftTypes";
import { useEffect, useMemo, useState, useDeferredValue } from "react";
import { Linking, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip, Segmented } from "@/components/ui/Chip";
import { EmptyState, SectionHeader } from "@/components/ui/EmptyState";
import { Fab } from "@/components/ui/Fab";
import { PressableScale } from "@/components/ui/PressableScale";
import { Screen } from "@/components/ui/Screen";
import { Sheet } from "@/components/ui/Sheet";
import { useRole } from "@/hooks/useRole";
import { ClinicToolsSheet } from "@/components/clinic/ClinicToolsSheet";
import { DaySchedule } from "@/components/clinic/DaySchedule";
import { NeedsList } from "@/components/clinic/NeedsList";
import { VisitSheet, visitNeedsSheet } from "@/components/clinic/VisitSheet";
import { useNeeds } from "@/hooks/useNeeds";
import { useAgendaInput } from "@/hooks/useAgenda";
import { Text } from "@/components/ui/Text";
import { STATUS_META } from "@/constants/clinic";
import { doubleBookings } from "@/lib/conflicts";
import { addDays, fmtDateFull, fmtDateShort, fmtTime, minutesToTime, relativeDay, toISO, toMinutes } from "@/lib/dates";
import { initial } from "@/lib/format";
import { fmtMoneyP, useHideMoney } from "@/lib/privacy";
import { inputAlign } from "@/lib/rtl";
import { telLink, whatsappLink } from "@/lib/phone";
import { SwipeRow, type SwipeAction } from "@/components/ui/SwipeRow";
import { IconButton } from "@/components/ui/Button";
import { patientBalance, useClinic } from "@/store/useClinic";
import { useClinicTools } from "@/store/useClinicTools";
import { usePlanDebts } from "@/hooks/usePlanDebts";
import { MoneyAddSheet } from "@/components/clinic/MoneyAddSheet";
import { PrivacyToggle } from "@/components/clinic/PrivacyToggle";
import { GoalBar } from "@/components/clinic/GoalBar";
import { EditMoneySheet, type MoneyTarget } from "@/components/clinic/EditMoneySheet";
import { useSettings } from "@/store/useSettings";
import type { Appointment, AppointmentStatus, Patient, ShiftType } from "@/types";

type Tab = "day" | "patients" | "money";
type PFilter = "active" | "finished" | "all";


export default function ClinicScreen() {
  useHideMoney();
  useTheme();
  const clinicName = useSettings((x) => x.clinicName);
  const clinicLogo = useSettings((x) => x.clinicLogo);
  const router = useRouter();
  const currency = useSettings((s) => s.currency);

  const patients = useClinic((s) => s.patients);
  const appointments = useClinic((s) => s.appointments);
  const sessions = useClinic((s) => s.sessions);
  const payments = useClinic((s) => s.payments);
  const setStatus = useClinic((s) => s.setAppointmentStatus);

  const [tab, setTab] = useState<Tab>("day");
  // الأدوار: المساعد يقرأ فقط (الخادم يرفض كتابته)، ولا يرى المالية. تُخفى الأزرار التي لا تنفع دوره
  const { can } = useRole();
  const rwAppt = can("clinic_appointments", true);
  const rwPat = can("clinic_patients", true);
  const canPay = can("clinic_payments");
  const tabOptions: { value: Tab; label: string }[] = [
    { value: "day", label: "اليوم" },
    { value: "patients", label: "المرضى" },
    ...(canPay ? [{ value: "money" as Tab, label: "المالية" }] : []),
  ];
  useEffect(() => {
    if (tab === "money" && !canPay) setTab("day");
  }, [tab, canPay]);
  // فتح قسم محدّد من الرئيسية (اليوم / المرضى / المالية)
  const params = useLocalSearchParams<{ tab?: string; t?: string }>();
  useEffect(() => {
    if (params.tab === "day" || params.tab === "patients" || params.tab === "money") setTab(params.tab);
  }, [params.tab, params.t]);
  const [date, setDate] = useState(toISO(new Date()));
  const [query, setQuery] = useState("");
  const [pFilter, setPFilter] = useState<PFilter>("active");
  const [fabOpen, setFabOpen] = useState(false);
  // تسجيل دفعة سريعة من صف الذمة (MoneyAddSheet بوضع «دفعة» ومريض محدّد)
  const [payFor, setPayFor] = useState<string | null>(null);
  // عرض المرضى تدريجيًا (40 في كل مرة) حتى لا تُرسم مئات الصفوف دفعة واحدة
  const [shown, setShown] = useState(40);
  const [moneyOpen, setMoneyOpen] = useState(false);
  const [editMoney, setEditMoney] = useState<MoneyTarget>(null);
  const [visitFor, setVisitFor] = useState<string | null>(null);
  const needs = useNeeds(7);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsPending = useClinicTools((s) => s.pending);
  const consumeTools = useClinicTools((s) => s.consume);

  // ضغط مطوّل على شعار العيادة في الشريط السفلي يفتح درج الأدوات (حتى لو كانت الشاشة تُفتح للتو)
  useEffect(() => {
    if (toolsPending) {
      setToolsOpen(true);
      consumeTools();
    }
  }, [toolsPending, consumeTools]);

  const agendaInput = useAgendaInput();
  const today = toISO(new Date());
  const byId = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const clashes = useMemo(() => doubleBookings(appointments, today), [appointments, today]);

  const dayAppts = useMemo(
    () =>
      appointments
        .filter((a) => a.date === date)
        .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)),
    [appointments, date],
  );

  const todayCount = appointments.filter(
    (a) => a.date === today && a.status !== "cancelled" && a.status !== "postponed",
  ).length;
  const activeCount = patients.filter((p) => p.status === "active").length;

  // الموعد القادم (من الآن فصاعدًا) لبطاقة الرأس
  const nextAppt = useMemo(() => {
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    return (
      appointments
        .filter(
          (a) =>
            (a.status === "scheduled" || a.status === "arrived") &&
            (a.date > today || (a.date === today && toMinutes(a.startTime) + a.durationMin > nowMin)),
        )
        .sort((a, b) => (a.date === b.date ? toMinutes(a.startTime) - toMinutes(b.startTime) : a.date < b.date ? -1 : 1))[0] ?? null
    );
  }, [appointments, today]);

  // نقاط الأيام في شريط الأسبوع
  const apptDays = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of appointments) if (a.status !== "cancelled" && a.status !== "postponed") m.set(a.date, (m.get(a.date) ?? 0) + 1);
    return m;
  }, [appointments]);

  const balances = useMemo(
    () =>
      patients.map((p) => ({ patient: p, ...patientBalance(p.id, sessions, payments) })),
    [patients, sessions, payments],
  );
  const totalDebt = balances.reduce((a, b) => a + Math.max(0, b.balance), 0);

  const balanceById = useMemo(() => new Map(balances.map((b) => [b.patient.id, b.balance])), [balances]);
  // البحث يتأخر قليلًا عن الكتابة فلا تُعاد تصفية القائمة مع كل حرف
  const deferredQuery = useDeferredValue(query);
  const filteredPatients = useMemo(() => {
    const q = deferredQuery.trim();
    return patients.filter((p) => {
      if (pFilter !== "all" && p.status !== pFilter) return false;
      if (!q) return true;
      return p.name.includes(q) || (p.phone ?? "").includes(q) || (p.tags ?? []).some((t) => t.includes(q));
    });
  }, [patients, deferredQuery, pFilter]);
  useEffect(() => setShown(40), [deferredQuery, pFilter]);

  const monthPrefix = today.slice(0, 7);
  const monthCollected = payments.filter((p) => p.date.startsWith(monthPrefix)).reduce((a, p) => a + p.amount, 0);
  const monthCharged = sessions.filter((s) => s.date.startsWith(monthPrefix)).reduce((a, s) => a + s.cost, 0);
  const debtors = balances.filter((b) => b.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 8);
  const recentPayments = payments.slice(0, 8);
  const planDebts = usePlanDebts();

  const remind = (a: Appointment, p?: Patient) => {
    if (!p?.phone) return;
    const text = `السلام عليكم ${p.name}، تذكير بموعدك في العيادة ${fmtDateFull(a.date)} الساعة ${fmtTime(
      a.startTime,
    )} (${a.procedure}). نرجو التأكيد. شكرًا.`;
    Linking.openURL(whatsappLink(p.phone, text));
  };

  const postpone = (a: Appointment) => {
    setStatus(a.id, "postponed");
    router.push({
      pathname: "/clinic/appointment-form",
      params: { patientId: a.patientId, procedure: a.procedure, date: addDays(a.date, 1) },
    });
  };

  const actions: { status: AppointmentStatus; label: string }[] = [
    { status: "arrived", label: "وصل" },
    { status: "done", label: "تم" },
    { status: "no_show", label: "لم يحضر" },
  ];

  return (
    <Screen
      title={clinicName || "العيادة الخاصة"}
      subtitle="مرضى • مواعيد • حسابات"
      logo={
        <Pressable onPress={() => router.push("/clinic/settings" as never)} hitSlop={8} accessibilityLabel="إعدادات العيادة">
          <Logo uri={clinicLogo} size={46} clinic />
        </Pressable>
      }
      right={
        <Pressable
          onPress={() => router.push("/clinic/followups" as never)}
          className="w-10 h-10 rounded-full bg-surface border border-line items-center justify-center"
          accessibilityLabel="المتابعات"
        >
          <Ionicons name="notifications-outline" size={20} color={Clr.ink} />
          {needs.length + todayCount > 0 ? (
            <View style={{ position: "absolute", top: 7, end: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: "#F97316", borderWidth: 1.5, borderColor: Clr.white }} />
          ) : null}
        </Pressable>
      }
      overlay={
        <>
          {(tab === "money" ? can("clinic_payments", true) : rwAppt || rwPat) ? <Fab onPress={() => (tab === "money" ? setMoneyOpen(true) : setFabOpen(true))} color={TYPE_META.private.hex} /> : null}
        </>
      }
    >
      {/* بطاقة الموعد القادم */}
      {nextAppt ? (
        <PressableScale
          onPress={() => router.push({ pathname: "/clinic/patient/[id]", params: { id: nextAppt.patientId } })}
          className="rounded-[28px] p-5 mb-4"
          style={{ backgroundColor: TYPE_META.private.hex, overflow: "hidden" }}
        >
          <View style={{ position: "absolute", end: -30, top: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: Clr.surface, opacity: 0.08 }} />
          <Text className="text-xs" style={{ color: TYPE_META.private.onSolid, opacity: 0.8 }}>
            الموعد القادم • {relativeDay(nextAppt.date)}
          </Text>
          <Text w="bold" style={{ fontSize: 24, lineHeight: 34, color: TYPE_META.private.onSolid }} numberOfLines={1}>
            {byId.get(nextAppt.patientId)?.name ?? "مريض"}
          </Text>
          <View className="flex-row items-end justify-between mt-3">
            <View className="flex-1">
              <Text w="semi" style={{ color: TYPE_META.private.onSolid, opacity: 0.9 }} numberOfLines={1}>
                {nextAppt.procedure}
              </Text>
              <Text w="bold" style={{ fontSize: 20, color: TYPE_META.private.onSolid, fontVariant: ["tabular-nums"] }}>
                {fmtTime(nextAppt.startTime)}
              </Text>
            </View>
            <View className="w-12 h-12 rounded-full items-center justify-center" style={{ backgroundColor: Clr.surface }}>
              <Ionicons name="arrow-back" size={22} color={TYPE_META.private.hex} />
            </View>
          </View>
        </PressableScale>
      ) : null}

      {/* ملخص */}
      <View className="flex-row gap-2.5 mb-4">
        {[
          { label: "مواعيد اليوم", value: String(todayCount), hex: TYPE_META.private.inkHex, soft: TYPE_META.private.soft },
          { label: "قيد المعالجة", value: String(activeCount), hex: "#2563EB", soft: Clr.blueSoft },
          { label: "ذمم المرضى", value: fmtMoneyP(totalDebt, currency), hex: Clr.bad, soft: Clr.badBg, small: true },
        ].map((c) => (
          <View key={c.label} className="flex-1 rounded-2xl p-3" style={{ backgroundColor: c.soft }}>
            <Text className="text-xs" style={{ color: c.hex }}>
              {c.label}
            </Text>
            <Text w="bold" className={c.small ? "text-base" : "text-2xl"} style={{ color: c.hex }} numberOfLines={1} adjustsFontSizeToFit>
              {c.value}
            </Text>
          </View>
        ))}
      </View>

      <Segmented
        value={tab}
        onChange={setTab}
        options={tabOptions}
      />

      {/* ---------------- اليوم ---------------- */}
      {tab === "day" && (
        <View className="mt-4">
          {clashes.length ? (
            <View className="rounded-2xl p-3 mb-3" style={{ backgroundColor: Clr.tint("#FEF2F2"), borderWidth: 1, borderColor: Clr.tint("#FECACA") }}>
              <Text w="semi" style={{ color: "#B91C1C" }}>
                تعارض حجز ({clashes.length})
              </Text>
              {clashes.slice(0, 3).map((c, i) => (
                <Text key={i} className="text-sm mt-1" onPress={() => setDate(c.date)}>
                  {fmtDateShort(c.date)} · {fmtTime(c.a.startTime)}: {byId.get(c.a.patientId)?.name ?? "مريض"} و{byId.get(c.b.patientId)?.name ?? "مريض"}
                </Text>
              ))}
            </View>
          ) : null}
          <DaySchedule
            date={date}
            onDate={setDate}
            today={today}
            appts={dayAppts.filter((a) => a.status !== "cancelled" && a.status !== "postponed")}
            patients={byId}
            input={agendaInput}
            dotDays={apptDays}
            onOpenPatient={(id) => router.push({ pathname: "/clinic/patient/[id]", params: { id } })}
          />

          {dayAppts.length === 0 ? (
            <Card>
              <EmptyState icon="calendar-clear-outline" title="لا مواعيد في هذا اليوم" hint="اضغط + لحجز موعد" />
            </Card>
          ) : (
            dayAppts.map((a) => {
              const p = byId.get(a.patientId);
              const st = STATUS_META[a.status];
              const end = minutesToTime(toMinutes(a.startTime) + a.durationMin);
              return (
                <Card key={a.id} accent="private" className="mb-3">
                  <Pressable onPress={() => p && router.push({ pathname: "/clinic/patient/[id]", params: { id: p.id } })}>
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1">
                        <Text w="bold" className="text-base">
                          {p?.name ?? "مريض محذوف"}
                        </Text>
                        <Text className="text-sm text-muted">
                          {fmtTime(a.startTime)} – {fmtTime(end)} • {a.procedure}
                        </Text>
                        {p ? <MedicalAlertBar patient={p} compact /> : null}
                      </View>
                      <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: st.soft }}>
                        <Text w="semi" className="text-xs" style={{ color: st.hex }}>
                          {st.label}
                        </Text>
                      </View>
                    </View>
                  </Pressable>

                  <View className="flex-row flex-wrap gap-2 mt-3">
                    {rwAppt && actions.map((x) => (
                      <Chip
                        key={x.status}
                        label={x.label}
                        selected={a.status === x.status}
                        color={STATUS_META[x.status].hex}
                        onPress={() => {
                          if (x.status === "done" && a.status !== "done" && visitNeedsSheet(a)) return setVisitFor(a.id);
                          select();
                          setStatus(a.id, a.status === x.status ? "scheduled" : x.status);
                        }}
                      />
                    ))}
                    {rwAppt ? <Chip label="تأجيل" icon="time-outline" onPress={() => postpone(a)} /> : null}
                    {p?.phone ? (
                      <Chip label="واتساب" icon="logo-whatsapp" color={Clr.good} onPress={() => remind(a, p)} />
                    ) : null}
                  </View>
                  <FreeSlotBanner appt={a} />
                </Card>
              );
            })
          )}

          {needs.length > 0 && (
            <>
              <SectionHeader title={`يحتاجون موعدًا (${needs.length})`} action="عرض الكل" onAction={() => router.push("/clinic/waitlist" as never)} />
              <NeedsList rows={needs.slice(0, 4)} />
            </>
          )}
        </View>
      )}

      {/* ---------------- المرضى ---------------- */}
      {tab === "patients" && (
        <View className="mt-4">
          <View className="flex-row items-center gap-2 bg-surface border border-line rounded-2xl px-3 mb-3">
            <Ionicons name="search" size={20} color={Clr.faint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="ابحث بالاسم أو الهاتف"
              placeholderTextColor={Clr.faint}
              style={{
                flex: 1,
                fontFamily: "Cairo_400Regular",
                fontSize: 15,
                paddingVertical: 11,
                textAlign: inputAlign(),
                color: Clr.ink,
              }}
            />
          </View>
          <View className="flex-row gap-2 mb-3">
            <Chip label="قيد المعالجة" selected={pFilter === "active"} color={TYPE_META.private.hex} onPress={() => setPFilter("active")} />
            <Chip label="أنهى العلاج" selected={pFilter === "finished"} color={TYPE_META.private.hex} onPress={() => setPFilter("finished")} />
            <Chip label="الكل" selected={pFilter === "all"} color={TYPE_META.private.hex} onPress={() => setPFilter("all")} />
          </View>

          {filteredPatients.length > 0 ? (
            <Text className="text-xs text-muted mb-2">{`${filteredPatients.length} مريض • اسحب الصف للاتصال أو واتساب`}</Text>
          ) : null}
          {filteredPatients.length === 0 ? (
            query.trim() ? (
              <EmptyState icon="search-outline" title="لا نتائج" hint={`لا مريض يطابق «${query.trim()}»`} actionLabel="مسح البحث" onAction={() => setQuery("")} />
            ) : (
              <EmptyState
                icon="people-outline"
                title="لا يوجد مرضى"
                hint="أضف أول مريض لتبدأ"
                actionLabel={rwPat ? "مريض جديد" : undefined}
                onAction={rwPat ? () => router.push("/clinic/patient-form") : undefined}
              />
            )
          ) : (
            filteredPatients.slice(0, shown).map((p) => {
              const bal = balanceById.get(p.id) ?? 0;
              const callAct: SwipeAction | undefined = p.phone
                ? { label: "اتصال", icon: "call-outline", color: Clr.accent, onPress: () => Linking.openURL(telLink(p.phone!)) }
                : undefined;
              const waAct: SwipeAction | undefined = p.phone
                ? { label: "واتساب", icon: "logo-whatsapp", color: "#25A244", onPress: () => Linking.openURL(whatsappLink(p.phone!, "")) }
                : undefined;
              return (
                <View key={p.id} className="mb-2">
                <SwipeRow left={callAct} right={waAct}>
                <PressableScale
                  className="flex-row items-center gap-3 bg-surface border border-line rounded-2xl px-3 py-3"
                  onPress={() => router.push({ pathname: "/clinic/patient/[id]", params: { id: p.id } })}
                >
                  <View className="w-11 h-11 rounded-full bg-private-soft items-center justify-center">
                    <Text w="bold" className="text-private-ink text-lg">
                      {initial(p.name)}
                    </Text>
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center gap-1.5">
                      <Text w="bold" numberOfLines={1} className="flex-shrink">
                        {p.name}
                      </Text>
                      {p.medicalAlerts ? <Ionicons name="warning" size={15} color={Clr.bad} /> : null}
                    </View>
                    <Text className="text-xs text-muted">{p.phone || "بدون هاتف"}</Text>
                    {p.tags?.length ? <View className="mt-1"><TagPills tags={p.tags} /></View> : null}
                  </View>
                  {bal > 0 ? (
                    <View className="rounded-full bg-red-50 px-2.5 py-1">
                      <Text w="semi" className="text-xs text-danger">
                        {fmtMoneyP(bal, currency)}
                      </Text>
                    </View>
                  ) : null}
                </PressableScale>
                </SwipeRow>
                </View>
              );
            })
          )}
          {filteredPatients.length > shown ? (
            <View className="mt-1">
              <Button small variant="soft" label={`عرض المزيد (${filteredPatients.length - shown})`} icon="chevron-down" onPress={() => setShown((n) => n + 40)} />
            </View>
          ) : null}
        </View>
      )}

      {/* ---------------- المالية ---------------- */}
      {tab === "money" && (
        <View className="mt-4">
          <View className="flex-row gap-2.5">
            <View className="flex-1 rounded-2xl bg-private-soft p-3">
              <Text className="text-xs text-private-ink">المقبوض هذا الشهر</Text>
              <Text w="bold" className="text-private-ink text-lg">
                {fmtMoneyP(monthCollected, currency)}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-hospital-soft p-3">
              <Text className="text-xs text-hospital-ink">قيمة العلاج هذا الشهر</Text>
              <Text w="bold" className="text-hospital-ink text-lg">
                {fmtMoneyP(monthCharged, currency)}
              </Text>
            </View>
          </View>
          <View className="rounded-2xl bg-red-50 border border-red-200 p-3 mt-2.5 flex-row items-center justify-between">
            <Text className="text-xs text-danger">إجمالي الذمم المستحقة</Text>
            <Text w="bold" className="text-danger text-xl">
              {fmtMoneyP(totalDebt, currency)}
            </Text>
          </View>

          <SectionHeader title="أعلى الذمم" />
          {debtors.length === 0 ? (
            <Card>
              <EmptyState icon="happy-outline" title="لا ذمم مستحقة" />
            </Card>
          ) : (
            debtors.map((d) => (
              <View
                key={d.patient.id}
                className="flex-row items-center bg-surface border border-line rounded-2xl ps-4 pe-2 py-2 mb-2"
              >
                <PressableScale
                  className="flex-1 flex-row items-center justify-between pe-2"
                  onPress={() => router.push({ pathname: "/clinic/patient/[id]", params: { id: d.patient.id } })}
                >
                  <Text w="semi" numberOfLines={1} className="flex-1 pe-2">
                    {d.patient.name}
                  </Text>
                  <Text w="bold" className="text-danger text-lg" style={{ minWidth: 96, textAlign: "right" }}>
                    {fmtMoneyP(d.balance, currency)}
                  </Text>
                </PressableScale>
                {d.patient.phone ? (
                  <IconButton
                    icon="logo-whatsapp"
                    label="تذكير واتساب بالمتبقي"
                    onPress={() =>
                      Linking.openURL(
                        whatsappLink(
                          d.patient.phone!,
                          `السلام عليكم ${d.patient.name}، تذكير بالمبلغ المتبقي في حسابكم ${fmtMoneyP(d.balance, currency)}. شكرًا لكم.`,
                        ),
                      )
                    }
                  />
                ) : null}
                <IconButton icon="cash-outline" label="تسجيل دفعة" onPress={() => setPayFor(d.patient.id)} />
              </View>
            ))
          )}

          <View className="flex-row justify-end mb-1.5">
            <PrivacyToggle />
          </View>
          <GoalBar showEmpty />
          <SectionHeader title="خطط العلاج (المتبقي)" />
          {planDebts.length === 0 ? (
            <Card>
              <EmptyState icon="happy-outline" title="لا متبقٍ على أي خطة" />
            </Card>
          ) : (
            planDebts.slice(0, 8).map(({ patient, fin }) => (
              <PressableScale
                key={fin.plan.id}
                className="bg-surface border border-line rounded-2xl px-4 py-3 mb-2"
                onPress={() => router.push({ pathname: "/clinic/plan", params: { patientId: patient.id } })}
              >
                <View className="flex-row items-center justify-between">
                  <View className="flex-1 pe-2">
                    <Text w="semi" numberOfLines={1}>{patient.name}</Text>
                    <Text className="text-xs text-muted" numberOfLines={1}>
                      {fin.plan.title} • مدفوع {fmtMoneyP(fin.paid, currency)} من {fmtMoneyP(fin.net, currency)}
                    </Text>
                  </View>
                  <Text w="bold" className="text-danger">{fmtMoneyP(fin.remaining, currency)}</Text>
                </View>
                <View className="h-1.5 rounded-full bg-slate-100 mt-2 overflow-hidden">
                  <View style={{ width: `${Math.min(100, Math.round((fin.paid / Math.max(1, fin.net)) * 100))}%`, height: 6, backgroundColor: Clr.good }} />
                </View>
              </PressableScale>
            ))
          )}

          <SectionHeader title="آخر الدفعات" />
          {recentPayments.length === 0 ? (
            <Card>
              <EmptyState icon="cash-outline" title="لا دفعات بعد" />
            </Card>
          ) : (
            recentPayments.map((p) => (
              <PressableScale
                key={p.id}
                onPress={() => setEditMoney({ kind: "payment", id: p.id })}
                className="flex-row items-center justify-between bg-surface border border-line rounded-2xl px-4 py-3 mb-2"
              >
                <View>
                  <Text w="semi">{byId.get(p.patientId)?.name ?? "مريض محذوف"}</Text>
                  <Text className="text-xs text-muted">{fmtDateShort(p.date)}</Text>
                </View>
                <Text w="bold" className="text-private-ink">
                  {p.amount < 0 ? "−" : "+"}{fmtMoneyP(Math.abs(p.amount), currency)}
                </Text>
              </PressableScale>
            ))
          )}
        </View>
      )}

      <Sheet visible={fabOpen} onClose={() => setFabOpen(false)} title="إضافة">
        <View className="gap-3">
          {rwAppt ? (
            <Button
              label="موعد جديد"
              icon="calendar"
              type="private"
              onPress={() => {
                setFabOpen(false);
                router.push({ pathname: "/clinic/appointment-form", params: { date } });
              }}
            />
          ) : null}
          {rwPat ? (
            <Button
              label="مريض جديد"
              icon="person-add"
              variant="soft"
              type="private"
              onPress={() => {
                setFabOpen(false);
                router.push("/clinic/patient-form");
              }}
            />
          ) : null}
        </View>
      </Sheet>

      <EditMoneySheet target={editMoney} onClose={() => setEditMoney(null)} />
      <MoneyAddSheet visible={moneyOpen} onClose={() => setMoneyOpen(false)} />
      <MoneyAddSheet visible={!!payFor} mode="payment" patientId={payFor ?? undefined} onClose={() => setPayFor(null)} />
      <VisitSheet apptId={visitFor} onClose={() => setVisitFor(null)} />
      <ClinicToolsSheet visible={toolsOpen} onClose={() => setToolsOpen(false)} />
    </Screen>
  );
}
