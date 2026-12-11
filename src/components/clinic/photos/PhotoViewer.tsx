import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Clr } from "@/design/ui";
import { Pressable } from "@/components/ui/Press";
import { Sheet } from "@/components/ui/Sheet";
import { Text } from "@/components/ui/Text";
import { PhotoThumb } from "@/components/clinic/photos/PhotoThumb";
import { fmtDateLong } from "@/lib/dates";
import { readPhotoUri } from "@/lib/patientPhotos";
import { photoKindLabel, type PatientPhoto } from "@/lib/photoModel";
import type { ClinicSession } from "@/types";

/** صورة كاملة مفكوكة التشفير: تُحمَّل عند الظهور */
function FullImage({ photo }: { photo: PatientPhoto }) {
  const [uri, setUri] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setUri(undefined);
    readPhotoUri(photo.id, "full").then((u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [photo.id]);
  if (uri === undefined) return <ActivityIndicator color="#fff" />;
  if (uri === null) return <Text style={{ color: "#fff" }}>تعذّر فتح الصورة (الملف مفقود أو تالف).</Text>;
  return <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="contain" />;
}

const darkBtn = { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" } as const;

function TopBar({ title, onClose }: { title: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق" style={darkBtn}>
        <Ionicons name="close" size={24} color="#fff" />
      </Pressable>
      <Text w="semi" style={{ color: "#fff", flex: 1 }} numberOfLines={1}>{title}</Text>
    </View>
  );
}

type ViewerProps = {
  list: PatientPhoto[];
  index: number | null;
  sessions: ClinicSession[];
  canWrite: boolean;
  onIndex: (i: number | null) => void;
  onCompare: (p: PatientPhoto) => void;
  onEdit: (p: PatientPhoto) => void;
  onDelete: (p: PatientPhoto) => void;
};

/** عارض ملء الشاشة: تنقّل بين صور القائمة المعروضة، ومقارنة وتعديل وحذف */
export function PhotoViewer({ list, index, sessions, canWrite, onIndex, onCompare, onEdit, onDelete }: ViewerProps) {
  const insets = useSafeAreaInsets();
  const photo = index !== null ? list[index] : undefined;
  const session = photo?.sessionId ? sessions.find((s) => s.id === photo.sessionId) : undefined;
  const at = index ?? 0;
  return (
    <Modal visible={!!photo} animationType="fade" onRequestClose={() => onIndex(null)} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {photo ? (
          <>
            <TopBar title={`${photoKindLabel(photo.kind)} · ${fmtDateLong(photo.takenAt)}`} onClose={() => onIndex(null)} />
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <FullImage photo={photo} />
            </View>
            <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 8, gap: 10 }}>
              <Text style={{ color: "#cbd5e1" }} numberOfLines={3}>
                {[photo.tooth ? `السن ${photo.tooth}` : null, session ? `جلسة: ${session.procedure}` : null, photo.caption].filter(Boolean).join(" · ") || "بلا وصف"}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable onPress={() => onIndex(at + 1)} disabled={at >= list.length - 1} accessibilityLabel="الأقدم" style={[darkBtn, { opacity: at >= list.length - 1 ? 0.3 : 1 }]}>
                  <Ionicons name="chevron-forward" size={22} color="#fff" />
                </Pressable>
                <Text style={{ color: "#94a3b8" }}>{at + 1} / {list.length}</Text>
                <Pressable onPress={() => onIndex(at - 1)} disabled={at <= 0} accessibilityLabel="الأحدث" style={[darkBtn, { opacity: at <= 0 ? 0.3 : 1 }]}>
                  <Ionicons name="chevron-back" size={22} color="#fff" />
                </Pressable>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => onCompare(photo)} accessibilityLabel="مقارنة" style={darkBtn}>
                  <Ionicons name="git-compare-outline" size={22} color="#fff" />
                </Pressable>
                {canWrite ? (
                  <>
                    <Pressable onPress={() => onEdit(photo)} accessibilityLabel="تعديل الوصف" style={darkBtn}>
                      <Ionicons name="create-outline" size={22} color="#fff" />
                    </Pressable>
                    <Pressable onPress={() => onDelete(photo)} accessibilityLabel="حذف" style={darkBtn}>
                      <Ionicons name="trash-outline" size={22} color="#fca5a5" />
                    </Pressable>
                  </>
                ) : null}
              </View>
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

type CompareProps = {
  /** [اليمين/الأول، اليسار/الثاني] */
  pair: [PatientPhoto, PatientPhoto] | null;
  all: PatientPhoto[];
  onClose: () => void;
  onChange: (pair: [PatientPhoto, PatientPhoto]) => void;
};

/** مقارنة صورتين جنبًا إلى جنب؛ الضغط على إحدى الصورتين لاستبدالها، وزر لتبديل الجهتين */
export function PhotoCompare({ pair, all, onClose, onChange }: CompareProps) {
  const { width, height } = useWindowDimensions();
  const [pickSlot, setPickSlot] = useState<0 | 1 | null>(null);
  const insets = useSafeAreaInsets();
  const landscape = width > height;
  useEffect(() => {
    if (!pair) setPickSlot(null);
  }, [pair]);
  const cell = Math.floor((Math.min(width, 640) - 40) / 3);

  return (
    <Modal visible={!!pair} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        <TopBar title="مقارنة" onClose={onClose} />
        {pair ? (
          <>
            <View style={{ flex: 1, flexDirection: landscape ? "row" : "column", gap: 8, paddingHorizontal: 8 }}>
              {pair.map((p, i) => (
                <Pressable key={`${i}-${p.id}`} onPress={() => setPickSlot(i as 0 | 1)} style={{ flex: 1 }} accessibilityLabel={`استبدال الصورة ${i + 1}`}>
                  <View style={{ flex: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "#0b1220", alignItems: "center", justifyContent: "center" }}>
                    <FullImage photo={p} />
                  </View>
                  <Text style={{ color: "#e2e8f0", textAlign: "center", paddingVertical: 6 }}>
                    {photoKindLabel(p.kind)} · {fmtDateLong(p.takenAt)}{p.tooth ? ` · سن ${p.tooth}` : ""}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 12, paddingBottom: insets.bottom + 12, paddingTop: 4 }}>
              <Pressable onPress={() => onChange([pair[1], pair[0]])} accessibilityLabel="تبديل الجهتين" style={[darkBtn, { width: "auto", paddingHorizontal: 18, flexDirection: "row", gap: 8 }]}>
                <Ionicons name="swap-horizontal" size={20} color="#fff" />
                <Text style={{ color: "#fff" }}>تبديل</Text>
              </Pressable>
            </View>
            <Sheet visible={pickSlot !== null} onClose={() => setPickSlot(null)} title="اختر صورة بديلة">
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {all
                  .filter((p) => p.id !== pair[0].id && p.id !== pair[1].id)
                  .map((p) => (
                    <PhotoThumb
                      key={p.id}
                      photo={p}
                      size={cell}
                      onPress={() => {
                        const next: [PatientPhoto, PatientPhoto] = pickSlot === 0 ? [p, pair[1]] : [pair[0], p];
                        setPickSlot(null);
                        onChange(next);
                      }}
                    />
                  ))}
              </View>
              {all.length <= 2 ? <Text className="text-muted text-sm">لا صور أخرى لهذا المريض.</Text> : null}
            </Sheet>
          </>
        ) : null}
      </View>
    </Modal>
  );
}
