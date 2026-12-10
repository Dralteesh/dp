import { Alert, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { conflictCurrent, resolveConflict } from "@/lib/cloudSync";
import { useVisibleConflicts } from "@/hooks/useVisibleConflicts";
import { stable } from "@/lib/syncMerge";
import { fieldLabel, valueText, type SyncConflict } from "@/lib/syncConflictLog";
import { toast } from "@/store/useToast";

function Row({ c }: { c: SyncConflict }) {
  const cur = conflictCurrent(c);
  const stale = cur.exists && stable(cur.value) !== stable(c.mine);
  const useTheirs = () => {
    const go = () => {
      if (!resolveConflict(c, true)) toast("السجل لم يعد موجودًا.", "warn");
      else toast("طُبّقت القيمة الأخرى وستُرفع في المزامنة التالية.", "ok");
    };
    if (!stale) return go();
    Alert.alert("تغيّرت القيمة منذ ذلك الوقت", `القيمة الحالية عندك: ${valueText(cur.value)}\nهل تستبدلها بقيمة الجهاز الآخر؟`, [
      { text: "إلغاء", style: "cancel" },
      { text: "استبدل", style: "destructive", onPress: go },
    ]);
  };
  return (
    <Card className="mb-3">
      <Text w="semi">{c.label}</Text>
      <Text className="text-muted text-sm mb-2">الحقل: {fieldLabel(c.field)}</Text>
      <Text className="text-sm">قيمتك (المحفوظة): {valueText(c.mine)}</Text>
      <Text className="text-sm">قيمة الجهاز الآخر: {valueText(c.theirs)}</Text>
      {!cur.exists ? <Text className="text-danger text-sm mt-1">السجل محذوف محليًا.</Text> : null}
      {stale ? <Text className="text-sm mt-1" style={{ color: "#B45309" }}>تغيّرت قيمتك بعد التعارض: الآن {valueText(cur.value)}</Text> : null}
      <View className="flex-row gap-2 mt-3">
        <View className="flex-1">
          <Button label="أبقِ قيمتي" variant="outline" small onPress={() => resolveConflict(c, false)} />
        </View>
        <View className="flex-1">
          <Button label="استعمل الأخرى" small disabled={!cur.exists} onPress={useTheirs} />
        </View>
      </View>
    </Card>
  );
}

export default function SyncConflictsScreen() {
  const list = useVisibleConflicts();
  return (
    <Screen title="تعارضات المزامنة" subtitle="حقول عُدّلت على جهازين فبقيت قيمة هذا الجهاز" back>
      {list.length === 0 ? (
        <Card>
          <Text className="text-muted">لا تعارضات.</Text>
        </Card>
      ) : (
        list.map((c) => <Row key={c.key} c={c} />)
      )}
      <Text className="text-xs text-muted mt-2">تُحفظ آخر 100 تعارض أو 30 يومًا، على هذا الهاتف فقط ومشفّرة، ولا تدخل النسخ الاحتياطي.</Text>
    </Screen>
  );
}
