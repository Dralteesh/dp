import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MedicalAlertBar } from "@/components/clinic/MedicalAlertBar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Text } from "@/components/ui/Text";
import { Clr } from "@/design/ui";
import { chairMinutes, fmtChair, overrunMin } from "@/lib/chairTime";
import { fmtTime } from "@/lib/dates";
import type { Appointment, Patient } from "@/types";

export type ChairRow = { appt: Appointment; patient?: Patient; teeth: string[] };

/** «على الكرسي الآن»: من بدأ علاجه ولم تنتهِ زيارته، مع المؤقت وتنبيهاته الطبية وزر الإنهاء */
export function ChairNow({ rows, now, canAppt, onFinish, onFile }: { rows: ChairRow[]; now: number; canAppt: boolean; onFinish: (id: string) => void; onFile: (patientId: string) => void }) {
  if (!rows.length) return null;
  return (
    <View className="mb-3">
      <View className="flex-row items-center mb-2">
        <Ionicons name="timer-outline" size={18} color={Clr.accent} />
        <Text w="semi" className="mx-1.5">على الكرسي الآن ({rows.length})</Text>
      </View>
      {rows.map(({ appt: a, patient: p, teeth }) => {
        const m = chairMinutes(a, now) ?? 0;
        const over = overrunMin(a, now);
        return (
          <Card key={a.id} accent="private" className="mb-2">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pe-2">
                <Text w="bold" className="text-base" numberOfLines={1}>{p?.name ?? "مريض محذوف"}</Text>
                <Text className="text-sm text-muted" numberOfLines={2}>
                  {a.procedure}
                  {teeth.length ? ` • سن ${teeth.join("،")}` : ""}
                  {` • حُجز ${fmtTime(a.startTime)}`}
                </Text>
              </View>
              <View className="items-end">
                <Text w="bold" className="text-xl" accessibilityLabel={`مضى ${fmtChair(m)} من ${a.durationMin} دقيقة`}>
                  {fmtChair(m)}
                </Text>
                <Text className="text-xs text-muted">من {a.durationMin} د</Text>
              </View>
            </View>
            {over > 0 ? (
              <Text w="semi" className="text-xs mt-1" style={{ color: Clr.warnInk }}>
                ⚠ تجاوز المدة المحجوزة بـ {fmtChair(over)}
              </Text>
            ) : null}
            {p ? <MedicalAlertBar patient={p} /> : null}
            <View className="flex-row items-center gap-2 mt-3">
              {canAppt ? (
                <View className="flex-1">
                  <Button small label="إنهاء" icon="checkmark-done" type="private" onPress={() => onFinish(a.id)} />
                </View>
              ) : null}
              {p ? (
                <View className="flex-1">
                  <Button small label="الملف" icon="person-outline" variant="soft" onPress={() => onFile(p.id)} />
                </View>
              ) : null}
            </View>
          </Card>
        );
      })}
    </View>
  );
}
