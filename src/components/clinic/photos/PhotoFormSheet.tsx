import { useEffect, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Field } from "@/components/ui/Field";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { DateField } from "@/components/pickers";
import { fmtDateShort, todayISO } from "@/lib/dates";
import { savePhoto } from "@/lib/patientPhotos";
import { PHOTO_KINDS, type PatientPhoto, type PhotoKind } from "@/lib/photoModel";
import { toast } from "@/store/useToast";
import { usePatientPhotos } from "@/store/usePatientPhotos";
import type { ClinicSession } from "@/types";

export type PendingPhoto = { uri: string; width: number; height: number; temp: boolean };

type Props = {
  visible: boolean;
  onClose: () => void;
  patientId: string;
  sessions: ClinicSession[];
  /** إضافة: الصورة الملتقطة. تعديل: وصف صورة موجودة */
  pending?: PendingPhoto | null;
  editing?: PatientPhoto | null;
  defaultKind?: PhotoKind;
};

/** نموذج وصف الصورة: النوع والتاريخ والسن والجلسة (اختيارية) والتعليق. يحفظ الجديدة مشفّرة أو يعدّل وصف الموجودة */
export function PhotoFormSheet({ visible, onClose, patientId, sessions, pending, editing, defaultKind = "before" }: Props) {
  const [kind, setKind] = useState<PhotoKind>(defaultKind);
  const [takenAt, setTakenAt] = useState(todayISO());
  const [tooth, setTooth] = useState("");
  const [caption, setCaption] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setKind(editing?.kind ?? defaultKind);
    setTakenAt(editing?.takenAt ?? todayISO());
    setTooth(editing?.tooth ?? "");
    setCaption(editing?.caption ?? "");
    setSessionId(editing?.sessionId);
    setBusy(false);
  }, [visible, editing, defaultKind]);

  const recent = [...sessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 15);

  const save = async () => {
    if (editing) {
      usePatientPhotos.getState().update(editing.id, { kind, takenAt, sessionId, tooth: tooth || undefined, caption: caption || undefined });
      toast("تم حفظ التعديل.", "success");
      onClose();
      return;
    }
    if (!pending) return;
    setBusy(true);
    try {
      await savePhoto(pending, { patientId, kind, takenAt, sessionId, tooth, caption });
      toast("حُفظت الصورة مشفّرة على هذا الهاتف.", "success");
      onClose();
    } catch (e) {
      Alert.alert("الصور", (e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={busy ? () => undefined : onClose} title={editing ? "تعديل وصف الصورة" : "حفظ الصورة"}>
      {pending && !editing ? <Image source={{ uri: pending.uri }} style={{ width: "100%", height: 180, borderRadius: 12, marginBottom: 12 }} contentFit="contain" /> : null}

      <Text w="semi" className="mb-2">النوع</Text>
      <View className="flex-row flex-wrap gap-2 mb-3">
        {PHOTO_KINDS.map((k) => (
          <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />
        ))}
      </View>

      <DateField label="تاريخ الصورة" value={takenAt} onChange={(v) => v && setTakenAt(v)} />
      <Field label="السن (اختياري)" value={tooth} onChangeText={(t) => setTooth(t.replace(/[^0-9]/g, "").slice(0, 2))} keyboardType="number-pad" placeholder="مثال: 16" />
      <Field label="تعليق (اختياري)" value={caption} onChangeText={setCaption} maxLength={200} placeholder="مثال: قبل الحشو" />

      <Text w="semi" className="mt-1 mb-2">ربط بجلسة (اختياري)</Text>
      {recent.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
          <Chip label="بلا ربط" selected={!sessionId} onPress={() => setSessionId(undefined)} />
          {recent.map((s) => (
            <Chip key={s.id} label={`${fmtDateShort(s.date)} · ${s.procedure}`} selected={sessionId === s.id} onPress={() => setSessionId(s.id)} />
          ))}
        </ScrollView>
      ) : (
        <Text className="text-xs text-muted">لا جلسات مسجّلة لهذا المريض بعد.</Text>
      )}

      <View className="mt-4 mb-2">
        <Button label={busy ? "جارٍ التشفير والحفظ..." : editing ? "حفظ التعديل" : "حفظ الصورة"} icon="checkmark" disabled={busy} loading={busy} onPress={save} />
      </View>
    </Sheet>
  );
}
