import type { ComponentType } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { useOrg } from "@/lib/clinicOrg";
import { canAccess } from "@/lib/permissions";

/** دور المستخدم في العيادة النشطة (null = وضع محلي بلا قيود) */
export function useRole() {
  const role = useOrg((s) => s.clinics.find((c) => c.id === s.activeId)?.role ?? null);
  return {
    role,
    can: (table: string, write = false) => canAccess(role, table, write),
    /** دور قراءة فقط في العمليات السريرية (المساعد): تُخفى أزرار الإضافة والتعديل والحذف. الخادم يرفض كتابته أصلًا */
    readOnly: !canAccess(role, "clinic_patients", true),
  };
}

/** يحجب الشاشة عمّن لا دور له فيها (الخادم يمنع البيانات أصلًا؛ هذا لتجربة واضحة). write=true: شاشة نموذج كتابة تُحجب عن القراءة فقط */
export function withAccess<P extends object>(Comp: ComponentType<P>, table: string, write = false) {
  function Guarded(props: P) {
    const { can } = useRole();
    if (!can(table, write)) {
      return (
        <Screen title="غير متاح" back>
          <View className="items-center py-10">
            <Text w="semi" className="text-lg mb-2">
              هذه الشاشة غير متاحة لدورك في العيادة
            </Text>
            <Text className="text-muted text-sm mb-4">اطلب من مالك العيادة تغيير دورك إن احتجتها.</Text>
            <Button label="رجوع" variant="outline" onPress={() => router.back()} />
          </View>
        </Screen>
      );
    }
    return <Comp {...props} />;
  }
  Guarded.displayName = `withAccess(${Comp.displayName || Comp.name || "Screen"})`;
  return Guarded;
}
