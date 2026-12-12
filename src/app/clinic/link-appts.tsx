import { actWithUndo } from "@/lib/undoDelete";
import { Clr } from "@/design/ui";
import { useMemo } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { useTheme } from "@/hooks/useTheme";
import { withAccess } from "@/hooks/useRole";
import { suggestApptLinks, type LinkSuggestion } from "@/lib/apptLinks";
import { itemTeeth, teethLabel } from "@/lib/clinicLink";
import { fmtDateShort, todayISO } from "@/lib/dates";
import { fmtMoney } from "@/lib/format";
import { itemNet } from "@/lib/planFinance";
import { useClinic } from "@/store/useClinic";
import { useSettings } from "@/store/useSettings";

/**
 * ربط المواعيد القادمة القديمة ببنود الخطة. الاقتراحات فقط؛ لا شيء يُربط دون ضغطة.
 * الربط يعدّل `planItemIds` في الموعد ولا يُنشئ جلسة ولا دفعة؛ لكن عند «إنهاء الزيارة» يُنجَز البند المربوط
 * ويُضاف صافيه لرصيد المريض (وهذا المقصود من الربط).
 */
function LinkApptsScreen() {
  useTheme();
  const currency = useSettings((s) => s.currency);
  const appointments = useClinic((s) => s.appointments);
  const plans = useClinic((s) => s.plans);
  const patients = useClinic((s) => s.patients);
  const updateAppointment = useClinic((s) => s.updateAppointment);
  const byId = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const today = todayISO();
  const list = useMemo(() => suggestApptLinks(appointments, plans, today), [appointments, plans, today]);
  const exact = useMemo(() => list.filter((x) => x.confidence === "exact"), [list]);

  const link = (sgs: LinkSuggestion[], message: string) => {
    const prev = sgs.map((x) => ({ id: x.appt.id, ids: x.appt.planItemIds }));
    actWithUndo(
      message,
      () => sgs.forEach((x) => updateAppointment(x.appt.id, { planItemIds: x.items.map((i) => i.id) })),
      () => prev.forEach((p) => updateAppointment(p.id, { planItemIds: p.ids })),
    );
  };

  return (
    <Screen title="ربط المواعيد بالخطة" subtitle={`${list.length} موعد قادم يحتاج مراجعة`} back>
      {list.length === 0 ? (
        <EmptyState
          icon="checkmark-done-outline"
          title="لا مواعيد تحتاج ربطًا"
          hint="المواعيد القادمة إما مربوطة ببنودها، أو لا يوجد بند مفتوح يطابقها"
        />
      ) : (
        <>
          <Text className="text-xs text-muted mb-3 leading-5">
            هذه مواعيد قادمة غير مربوطة ببنود الخطة، فتظهر بنودها في «يحتاجون موعدًا» رغم أن لها موعدًا. راجع كل اقتراح ثم اضغط «ربط».
            عند إنهاء زيارة موعد مربوط يُنجَز البند ويُضاف صافيه لرصيد المريض.
          </Text>
          {exact.length > 0 ? (
            <Button
              label={`ربط المطابقة بالسن (${exact.length})`}
              icon="git-merge-outline"
              type="private"
              onPress={() => link(exact, `رُبط ${exact.length} موعد ببنوده.`)}
            />
          ) : null}
          <View className="mt-3">
            {list.map((x) => {
              const isExact = x.confidence === "exact";
              return (
                <Card key={x.appt.id} className="mb-2">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 pe-2">
                      <Text w="semi" numberOfLines={1}>{byId.get(x.appt.patientId)?.name ?? "مريض"}</Text>
                      <Text className="text-xs text-muted">
                        {fmtDateShort(x.appt.date)} • {x.appt.startTime} • {x.appt.procedure}
                      </Text>
                    </View>
                    <Text className="text-xs" w="semi" style={{ color: isExact ? Clr.good : Clr.warnInk }}>
                      {isExact ? "✓ مطابق بالسن" : "؟ محتمل"}
                    </Text>
                  </View>
                  <View className="mt-2">
                    {x.items.map((it) => (
                      <View key={it.id} className="flex-row items-center justify-between py-0.5">
                        <Text className="text-sm flex-1 pe-2" numberOfLines={1}>
                          {it.procedure}
                          {itemTeeth(it).length ? ` • سن ${teethLabel(itemTeeth(it))}` : ""}
                        </Text>
                        <Text className="text-sm text-muted">{fmtMoney(itemNet(it), currency)}</Text>
                      </View>
                    ))}
                  </View>
                  {!isExact ? (
                    <Text className="text-xs mt-1" style={{ color: Clr.warnInk }}>
                      الموعد بلا أسنان، وهذا البند الوحيد المفتوح بنفس الإجراء. تأكد قبل الربط.
                    </Text>
                  ) : null}
                  {x.missingTeeth.length ? (
                    <Text className="text-xs mt-1" style={{ color: Clr.warnInk }}>
                      لا بند مفتوح للأسنان: {teethLabel(x.missingTeeth)}
                    </Text>
                  ) : null}
                  <View className="mt-2 self-start">
                    <Button small label="ربط" icon="link-outline" variant="soft" type="private" onPress={() => link([x], "رُبط الموعد ببنده.")} />
                  </View>
                </Card>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}

export default withAccess(LinkApptsScreen, "clinic_appointments", true);
