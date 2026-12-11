import { Clr } from "@/design/ui";
import { useMemo, useState } from "react";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
import { MoneyField, useMoneyInput } from "@/components/MoneyField";
import { TodayMascot, type TodayMood } from "@/components/clinic/TodayMascot";
import { MedicalAlertBar } from "@/components/clinic/MedicalAlertBar";
import { VisitSheet, visitNeedsSheet } from "@/components/clinic/VisitSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Screen } from "@/components/ui/Screen";
import { SwipeRow, type SwipeAction } from "@/components/ui/SwipeRow";
import { success, warn } from "@/lib/haptics";
import { toast } from "@/store/useToast";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { STATUS_META } from "@/constants/clinic";
import { useRole } from "@/hooks/useRole";
import { TYPE_META } from "@/constants/shiftTypes";
import { itemTeeth } from "@/lib/clinicLink";
import { addDays, fmtTime, toISO, toMinutes } from "@/lib/dates";
import { whatsappLink } from "@/lib/phone";
import { fmtMoney } from "@/lib/format";
import { itemNet } from "@/lib/planFinance";
import { patientBalance, useClinic } from "@/store/useClinic";
import { useSettings } from "@/store/useSettings";
import { waText } from "@/lib/waText";

/** شاشة اليوم: مرضى اليوم بالترتيب، لكلٍّ أسنانه وإجراؤه وتنبيهاته ورصيده، وأزرار وصل ← إنهاء ← دفع */
export default function TodayScreen() {
  const router = useRouter();
  const { can } = useRole();
  const canAppt = can("clinic_appointments", true);
  const canPay = can("clinic_payments", true);
  const seesMoney = can("clinic_payments");
  const currency = useSettings((s) => s.currency);
  const patients = useClinic((s) => s.patients);
  const appointments = useClinic((s) => s.appointments);
  const plans = useClinic((s) => s.plans);
  const sessions = useClinic((s) => s.sessions);
  const payments = useClinic((s) => s.payments);
  const setStatus = useClinic((s) => s.setAppointmentStatus);
  const addPayment = useClinic((s) => s.addPayment);
  const clinicName = useSettings((s) => s.clinicName);
  const today = toISO(new Date());
  const tomorrow = addDays(today, 1);
  const green = TYPE_META.private.hex;

  const [visitFor, setVisitFor] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const money = useMoneyInput();

  const list = useMemo(
    () =>
      appointments
        .filter((a) => a.date === today && a.status !== "cancelled" && a.status !== "postponed")
        .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)),
    [appointments, today],
  );
  // مواعيد الغد لتأكيدها بواتساب
  const next = useMemo(
    () =>
      appointments
        .filter((a) => a.date === tomorrow && a.status === "scheduled")
        .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)),
    [appointments, tomorrow],
  );
  const byId = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const costOf = (ids: string[] | undefined) =>
    plans.flatMap((p) => p.items).filter((i) => ids?.includes(i.id) && !i.done).reduce((a, i) => a + itemNet(i), 0);
  const expected = list.reduce((a, x) => a + costOf(x.planItemIds), 0);
  const doneCount = list.filter((a) => a.status === "done").length;
  /** أول موعد لم ينتهِ: يُعلَّم «التالي» ليعرف الطبيب أين وصل */
  const nextId = list.find((a) => a.status !== "done")?.id;

  const firstAppt = list.find((a) => a.status === "scheduled" || a.status === "arrived");
  const mood: TodayMood | null =
    list.length === 0
      ? { kind: "empty" }
      : doneCount > 0 && !firstAppt
        ? { kind: "done", onClose: canPay ? () => router.push("/clinic/daily-close" as never) : undefined }
        : doneCount === 0 && firstAppt
          ? { kind: "first", who: byId.get(firstAppt.patientId)?.name ?? "مريض", time: fmtTime(firstAppt.startTime) }
          : null;

  const finish = (id: string) => {
    const a = appointments.find((x) => x.id === id);
    if (!a) return;
    if (visitNeedsSheet(a)) setVisitFor(id);
    else {
      setStatus(id, "done");
      success();
      toast("تم إنهاء الزيارة", "success");
    }
  };

  const pay = () => {
    const a = appointments.find((x) => x.id === payFor);
    const r = money.result();
    if (!a || !r) {
      warn();
      toast(money.cur === "usd" ? "اكتب مبلغًا وسعر الدولار" : "اكتب مبلغًا أكبر من صفر", "warn");
      return;
    }
    addPayment({ patientId: a.patientId, date: today, amount: r.amount, foreign: r.foreign, note: "دفعة عند الزيارة" });
    money.reset();
    setPayFor(null);
    success();
    toast("سُجّلت الدفعة", "success");
  };

  return (
    <Screen title="اليوم في العيادة" subtitle={`${doneCount}/${list.length} منتهٍ • متوقع ${fmtMoney(expected, currency)}`} back>
      {canAppt ? (
        <Button label="موعد جديد" icon="add" type="private" onPress={() => router.push({ pathname: "/clinic/appointment-form", params: { date: today } })} />
      ) : null}
      <View className="mt-3">
        {mood ? <TodayMascot mood={mood} /> : null}
        {list.length === 0 ? null : (
          list.map((a) => {
            const p = byId.get(a.patientId);
            const st = STATUS_META[a.status];
            const bal = patientBalance(a.patientId, sessions, payments).balance;
            const items = plans.flatMap((pl) => pl.items).filter((i) => a.planItemIds?.includes(i.id));
            const teeth = a.teeth?.length ? a.teeth : items.flatMap(itemTeeth);
            // سحب لليمين: الخطوة التالية (وصل ← إنهاء). سحب لليسار: اتصال بالمريض
            const nextStep: SwipeAction | undefined = !canAppt
              ? undefined
              : a.status === "scheduled"
                ? { label: "وصل", icon: "log-in-outline", color: STATUS_META.arrived.hex, onPress: () => setStatus(a.id, "arrived") }
                : a.status === "arrived"
                  ? { label: "إنهاء", icon: "checkmark-done", color: STATUS_META.done.hex, onPress: () => finish(a.id) }
                  : undefined;
            const callAct: SwipeAction | undefined = p?.phone
              ? { label: "اتصال", icon: "call-outline", color: Clr.accent, onPress: () => Linking.openURL(`tel:${p.phone}`) }
              : undefined;
            return (
              <View key={a.id} className="mb-3">
              <SwipeRow left={nextStep} right={callAct}>
              <Card accent="private">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text w="bold" className="text-base">
                      {p?.name ?? "مريض محذوف"}
                    </Text>
                    <Text className="text-sm text-muted">
                      {fmtTime(a.startTime)} • {a.procedure}
                      {teeth.length ? ` • سن ${[...new Set(teeth)].join("،")}` : ""}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    {a.id === nextId ? (
                      <View className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: green }}>
                        <Text w="bold" className="text-xs" style={{ color: Clr.white }}>
                          التالي
                        </Text>
                      </View>
                    ) : null}
                    <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: st.soft }}>
                      <Text w="semi" className="text-xs" style={{ color: st.hex }}>
                        {st.label}
                      </Text>
                    </View>
                  </View>
                </View>
                {p ? <MedicalAlertBar patient={p} compact /> : null}
                {seesMoney ? (
                  <Text className="text-xs mt-1.5" style={{ color: bal > 0 ? Clr.bad : Clr.good }}>
                    {bal > 0 ? `على المريض ${fmtMoney(bal, currency)}` : "حسابه مسدَّد"}
                    {costOf(a.planItemIds) ? ` • تكلفة اليوم ${fmtMoney(costOf(a.planItemIds), currency)}` : ""}
                  </Text>
                ) : null}
                <View className="flex-row flex-wrap gap-2 mt-3">
                  {canAppt && a.status === "scheduled" ? <Chip label="وصل" icon="log-in-outline" color={STATUS_META.arrived.hex} onPress={() => setStatus(a.id, "arrived")} /> : null}
                  {canAppt && (a.status === "scheduled" || a.status === "arrived") ? (
                    <>
                      <Chip label="إنهاء" icon="checkmark-done" color={STATUS_META.done.hex} selected onPress={() => finish(a.id)} />
                      <Chip label="لم يحضر" onPress={() => setStatus(a.id, "no_show")} />
                    </>
                  ) : null}
                  {canPay ? <Chip label="دفع" icon="cash-outline" color={green} onPress={() => { money.reset(); setPayFor(a.id); }} /> : null}
                  {p?.phone ? (
                    <Chip label="اتصال" icon="call-outline" onPress={() => Linking.openURL(`tel:${p.phone}`)} />
                  ) : null}
                  {p ? <Chip label="الملف" icon="person-outline" onPress={() => router.push({ pathname: "/clinic/patient/[id]", params: { id: p.id } })} /> : null}
                </View>
              </Card>
              </SwipeRow>
              </View>
            );
          })
        )}
      </View>

      {next.length > 0 ? (
        <View className="mt-4">
          <Text w="semi" className="mb-2">
            تأكيد مواعيد الغد ({next.length})
          </Text>
          {next.map((a) => {
            const p = byId.get(a.patientId);
            return (
              <Card key={a.id} className="mb-2">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text w="semi">{p?.name ?? "مريض"}</Text>
                    <Text className="text-xs text-muted">{fmtTime(a.startTime)} • {a.procedure}</Text>
                  </View>
                  {p?.phone ? (
                    <Chip label="واتساب" icon="logo-whatsapp" color={Clr.good} onPress={() => Linking.openURL(whatsappLink(p.phone!, waText("confirm", { name: p.name, date: a.date, time: a.startTime, clinic: clinicName })))} />
                  ) : (
                    <Text className="text-xs text-muted">لا رقم</Text>
                  )}
                </View>
              </Card>
            );
          })}
        </View>
      ) : null}

      <VisitSheet apptId={visitFor} onClose={() => setVisitFor(null)} />
      <Sheet visible={!!payFor} onClose={() => setPayFor(null)} title="دفعة">
        <MoneyField label="المبلغ" m={money} autoFocus />
        <Button label="تسجيل الدفعة" icon="checkmark" type="private" onPress={pay} />
      </Sheet>
    </Screen>
  );
}
