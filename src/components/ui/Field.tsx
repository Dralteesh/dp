import { Clr } from "@/design/ui";
import { useState, type ReactNode } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { Text } from "@/components/ui/Text";
import { PL } from "@/design/planner";
import { inputAlign } from "@/lib/rtl";
import { useSettings } from "@/store/useSettings";

type Props = TextInputProps & {
  label?: string;
  hint?: string;
  /** رسالة خطأ تحت الحقل مع إطار أحمر */
  error?: string;
};

/** حقل إدخال بعنوان */
export function Field({ label, hint, error, style, onFocus, onBlur, ...rest }: Props) {
  const [focused, setFocused] = useState(false);
  const pl = useSettings((s) => s.uiMode) === "planner";
  return (
    <View className="mb-3">
      {label ? (
        <Text w="semi" className="text-sm text-slate-600 mb-1.5">
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={pl ? PL.muted : Clr.faint}
        accessibilityLabel={label}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          {
            fontFamily: "Cairo_400Regular",
            fontSize: 16,
            color: pl ? PL.navy : Clr.ink,
            backgroundColor: pl ? PL.white : Clr.surface2,
            borderWidth: focused || error ? 2 : 1,
            borderColor: error ? Clr.bad : focused ? (pl ? PL.blue : "#6366F1") : pl ? PL.border : Clr.line,
            borderRadius: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            textAlign: inputAlign(),
            minHeight: rest.multiline ? 90 : undefined,
            textAlignVertical: rest.multiline ? "top" : "center",
          },
          style,
        ]}
      />
      {error ? (
        <Text accessibilityRole="alert" className="text-xs text-danger mt-1">
          {error}
        </Text>
      ) : hint ? (
        <Text className="text-xs text-muted mt-1">{hint}</Text>
      ) : null}
    </View>
  );
}

/** صف بعنوان لأي محتوى (مثل مجموعة Chips) */
export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="mb-3">
      <Text w="semi" className="text-sm text-slate-600 mb-1.5">
        {label}
      </Text>
      {children}
    </View>
  );
}
