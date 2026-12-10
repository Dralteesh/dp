import { Pressable } from "@/components/ui/Press";
import { TYPE_META } from "@/constants/shiftTypes";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Chip } from "@/components/ui/Chip";
import { Section } from "@/components/ui/Section";
import { Field, FieldRow } from "@/components/ui/Field";
import { Text } from "@/components/ui/Text";
import { useProcedures } from "@/hooks/useProcedures";

export function ProcedureSection({ existing, procedure, setProcedure, setDuration }: { existing: boolean; procedure: string; setProcedure: (v: string) => void; setDuration: (m: number) => void }) {
  const router = useRouter();
  const procedures = useProcedures();
  return (
    <Section title="٢. نوع الإجراء" badge={procedure.trim() || "لم يُحدَّد"} defaultOpen={!existing || !procedure.trim()}>
      <FieldRow label="الإجراء">
        <View className="flex-row flex-wrap gap-2">
          {procedures.map((p) => (
            <Chip
              key={p.name}
              label={p.name}
              selected={procedure === p.name}
              color={TYPE_META.private.hex}
              onPress={() => {
                setProcedure(p.name);
                setDuration(p.minutes);
              }}
            />
          ))}
        </View>
      </FieldRow>
      <Field label="أو اكتب إجراءً آخر" value={procedure} onChangeText={setProcedure} />
      <Pressable onPress={() => router.push("/clinic/procedures" as never)} className="self-start mb-2" hitSlop={8}>
        <Text w="semi" className="text-xs" style={{ color: TYPE_META.private.hex }}>
          تعديل الإجراءات ›
        </Text>
      </Pressable>
    </Section>
  );
}
