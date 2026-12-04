import { Clr } from "@/design/ui";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/Text";
import type { IconName } from "@/constants/shiftTypes";
import { Button } from "@/components/ui/Button";

export function EmptyState({
  icon = "file-tray-outline",
  title,
  hint,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  hint?: string;
  /** زر إجراء اختياري يوجّه المستخدم للخطوة التالية */
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View className="items-center py-8 px-6 gap-2">
      <View className="w-14 h-14 rounded-full bg-slate-100 items-center justify-center">
        <Ionicons name={icon} size={26} color={Clr.faint} />
      </View>
      <Text w="semi" className="text-slate-600 text-center">
        {title}
      </Text>
      {hint ? <Text className="text-muted text-sm text-center">{hint}</Text> : null}
      {actionLabel && onAction ? (
        <View className="mt-3">
          <Button label={actionLabel} onPress={onAction} small />
        </View>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="flex-row items-center justify-between mt-5 mb-2">
      <Text w="bold" className="text-lg">
        {title}
      </Text>
      {action ? (
        <Text
          w="semi"
          accessibilityRole="button"
          className="text-hospital text-sm py-2 pl-3"
          onPress={onAction}
        >
          {action}
        </Text>
      ) : null}
    </View>
  );
}
