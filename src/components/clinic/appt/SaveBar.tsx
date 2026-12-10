import { Clr } from "@/design/ui";
import { addToPhoneCalendar } from "@/lib/nativeExtras";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import type { Patient } from "@/types";

type Props = {
  existing: boolean;
  patient: Patient | undefined;
  patientId: string | undefined;
  date: string | undefined;
  startTime: string | undefined;
  procedure: string;
  duration: number;
  notes: string;
  onSave: () => void;
  onWait: () => void;
  onDelete: () => void;
};

/** شريط الحفظ السفلي */
export function SaveBar({ existing, patient, patientId, date, startTime, procedure, duration, notes, onSave, onWait, onDelete }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: Clr.surface,
        borderTopWidth: 1,
        borderTopColor: Clr.line,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: Math.max(insets.bottom, 10),
      }}
    >
      {!existing && (!patientId || !date || !startTime) ? (
        <Text className="text-xs text-muted mb-2" numberOfLines={1}>
          {`ينقص: ${[!patientId ? "المريض" : null, !date || !startTime ? "اليوم والوقت" : null].filter(Boolean).join("، ")}`}
        </Text>
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button label="حفظ الموعد" icon="checkmark" type="private" onPress={onSave} />
        </View>
        {!existing ? <Button label="للانتظار" icon="hourglass-outline" variant="soft" onPress={onWait} /> : null}
        {patient && date && startTime ? (
          <Button
            label="للتقويم"
            icon="calendar-outline"
            variant="soft"
            onPress={() => addToPhoneCalendar({ title: `${patient.name} — ${procedure}`, date, startTime, durationMin: duration, notes: notes.trim() || undefined })}
          />
        ) : null}
        {existing ? <Button label="حذف" variant="danger" icon="trash-outline" onPress={onDelete} /> : null}
      </View>
    </View>
  );
}
