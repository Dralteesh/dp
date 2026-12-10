import { Clr } from "@/design/ui";
import { select } from "@/lib/haptics";
import { Pressable } from "@/components/ui/Press";
import { FreeSlotBanner } from "@/components/clinic/FreeSlotBanner";
import { MedicalAlertBar } from "@/components/clinic/MedicalAlertBar";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { EmptyState, SectionHeader } from "@/components/ui/EmptyState";
import { DaySchedule } from "@/components/clinic/DaySchedule";
import { NeedsList } from "@/components/clinic/NeedsList";
import { visitNeedsSheet } from "@/components/clinic/VisitSheet";
import { useAgendaInput } from "@/hooks/useAgenda";
import { Text } from "@/components/ui/Text";
import { STATUS_META } from "@/constants/clinic";
import { addDays, fmtDateFull, fmtDateShort, fmtTime, minutesToTime, toMinutes } from "@/lib/dates";
import { whatsappLink } from "@/lib/phone";
import { useClinic } from "@/store/useClinic";
import { type Appointment, type AppointmentStatus, type Patient } from "@/types";
import type { DoubleBooking } from "@/lib/conflicts";
import type { NeedRow } from "@/lib/needs";

type Props = {
  date: string;
  onDate: (d: string) => void;
  today: string;
  dayAppts: Appointment[];
  byId: Map<string, Patient>;
  clashes: DoubleBooking[];
  apptDays: Map<string, number>;
  needs: NeedRow[];
  rwAppt: boolean;
  onVisit: (apptId: string) => void;
};

const actions: { status: AppointmentStatus; label: string }[] = [
  { status: "arrived", label: "وصل" },
  { status: "done", label: "تم" },
  { status: "no_show", label: "لم يحضر" },
];

export function DayTab({ date, onDate, today, dayAppts, byId, clashes, apptDays, needs, rwAppt, onVisit }: Props) {
  const router = useRouter();
  const setStatus = useClinic((s) => s.setAppointmentStatus);
  const agendaInput = useAgendaInput();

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

  return (
    <View className="mt-4">
      {clashes.length ? (
        <View className="rounded-2xl p-3 mb-3" style={{ backgroundColor: Clr.tint("#FEF2F2"), borderWidth: 1, borderColor: Clr.tint("#FECACA") }}>
          <Text w="semi" style={{ color: "#B91C1C" }}>
            تعارض حجز ({clashes.length})
          </Text>
          {clashes.slice(0, 3).map((c, i) => (
            <Text key={i} className="text-sm mt-1" onPress={() => onDate(c.date)}>
              {fmtDateShort(c.date)} · {fmtTime(c.a.startTime)}: {byId.get(c.a.patientId)?.name ?? "مريض"} و{byId.get(c.b.patientId)?.name ?? "مريض"}
            </Text>
          ))}
        </View>
      ) : null}
      <DaySchedule
        date={date}
        onDate={onDate}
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
                      if (x.status === "done" && a.status !== "done" && visitNeedsSheet(a)) return onVisit(a.id);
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
  );
}
