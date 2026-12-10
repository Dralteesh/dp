import { Section } from "@/components/ui/Section";
import { MoneyField } from "@/components/MoneyField";
import { Text } from "@/components/ui/Text";
import type { MoneyInput } from "@/components/MoneyField";

export function AdvanceSection({ advance }: { advance: MoneyInput }) {
  return (
    <Section title="دفعة مقدّمة (اختياري)" badge={advance.value > 0 ? "مُدخلة" : "بلا دفعة"} defaultOpen={advance.value > 0}>
      <Text className="text-xs text-muted mb-2">تُسجَّل في حساب المريض وتُربط بخطة العلاج أعلاه.</Text>
      <MoneyField label="المبلغ" m={advance} />
    </Section>
  );
}
