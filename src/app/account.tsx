import { toast } from "@/store/useToast";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { AccountExtras } from "@/components/settings/AccountExtras";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { getOwner, setOwner, wipeLocal } from "@/lib/cloudSync";
import { clearLocalClinic, useOrg } from "@/lib/clinicOrg";
import { runSync } from "@/lib/syncRunner";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/store/useAuth";

const STATUS_LABEL = {
  idle: "جاهز",
  syncing: "جارٍ المزامنة…",
  ok: "تمت المزامنة",
  error: "فشلت المزامنة",
} as const;

export default function AccountScreen() {
  const session = useAuth((s) => s.session);
  const status = useAuth((s) => s.syncStatus);
  const lastSyncAt = useAuth((s) => s.lastSyncAt);
  const syncError = useAuth((s) => s.syncError);
  const setSync = useAuth((s) => s.setSync);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // استعادة كلمة المرور برمز يصل بالبريد: none → أدخل البريد → أدخل الرمز وكلمة المرور الجديدة
  const [reset, setReset] = useState<"none" | "email" | "code">("none");
  const [code, setCode] = useState("");

  const claimDevice = async (userId: string) => {
    const owner = await getOwner();
    if (owner && owner !== userId) {
      Alert.alert(
        "حساب مختلف",
        "هذا الجهاز يحتوي بيانات حساب آخر. للمتابعة ستُحذف بيانات الجهاز المحلية ويُحمَّل محتوى هذا الحساب.",
        [
          { text: "إلغاء", style: "cancel", onPress: () => supabase.auth.signOut() },
          {
            text: "متابعة",
            style: "destructive",
            onPress: async () => {
              wipeLocal();
              useOrg.getState().reset();
              await clearLocalClinic();
              await setOwner(userId);
              syncNow(userId);
            },
          },
        ],
      );
      return;
    }
    await setOwner(userId);
    syncNow(userId);
  };

  const syncNow = async (userId: string) => {
    setSync({ syncStatus: "syncing", syncError: null });
    try {
      await runSync(userId, true);
      setSync({ syncStatus: "ok", lastSyncAt: Date.now() });
    } catch (e: any) {
      setSync({ syncStatus: "error", syncError: e?.message ?? "تعذّرت المزامنة" });
    }
  };

  const submit = async (mode: "in" | "up") => {
    if (!email.trim() || password.length < 8) {
      toast("أدخل بريدًا صحيحًا وكلمة مرور من 8 أحرف على الأقل (بيانات المرضى حساسة).", "warn");
      return;
    }
    setBusy(true);
    try {
      const creds = { email: email.trim(), password };
      const res =
        mode === "in"
          ? await supabase.auth.signInWithPassword(creds)
          : await supabase.auth.signUp(creds);
      if (res.error) throw res.error;
      if (!res.data.session) {
        toast("أرسلنا رابط تأكيد. افتحه ثم سجّل الدخول.", "warn");
        return;
      }
      setPassword("");
      await claimDevice(res.data.session.user.id);
    } catch (e: any) {
      Alert.alert("تعذّر الدخول", e?.message ?? "حدث خطأ غير متوقع");
    } finally {
      setBusy(false);
    }
  };

  const sendResetCode = async () => {
    if (!email.trim()) {
      toast("أدخل بريد حسابك أولًا.", "warn");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) throw error;
      setReset("code");
      toast("أرسلنا رمز استعادة إلى بريدك. أدخله مع كلمة المرور الجديدة.", "warn");
    } catch (e: any) {
      Alert.alert("تعذّر الإرسال", e?.message ?? "حدث خطأ غير متوقع");
    } finally {
      setBusy(false);
    }
  };

  const confirmReset = async () => {
    if (code.trim().length < 6 || password.length < 8) {
      toast("أدخل الرمز المكوّن من أرقام وكلمة مرور جديدة من 8 أحرف على الأقل.", "warn");
      return;
    }
    setBusy(true);
    try {
      const v = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "recovery" });
      if (v.error) throw v.error;
      const u = await supabase.auth.updateUser({ password });
      if (u.error) throw u.error;
      const userId = v.data.session?.user.id;
      setPassword("");
      setCode("");
      setReset("none");
      if (userId) await claimDevice(userId);
    } catch (e: any) {
      Alert.alert("تعذّر التغيير", e?.message ?? "الرمز غير صحيح أو منتهٍ");
    } finally {
      setBusy(false);
    }
  };

  if (!session && reset !== "none") {
    return (
      <Screen title="استعادة كلمة المرور" back>
        <Card>
          <Field
            label="البريد الإلكتروني"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={reset === "email"}
          />
          {reset === "code" ? (
            <>
              <Field label="الرمز المرسل إلى بريدك" value={code} onChangeText={setCode} keyboardType="number-pad" autoCapitalize="none" />
              <Field label="كلمة المرور الجديدة" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
              <Button label="تغيير كلمة المرور" icon="key" disabled={busy} onPress={confirmReset} />
              <View className="h-2" />
              <Button label="إعادة إرسال الرمز" variant="outline" disabled={busy} onPress={sendResetCode} />
            </>
          ) : (
            <Button label="إرسال الرمز" icon="mail" disabled={busy} onPress={sendResetCode} />
          )}
          <View className="h-2" />
          <Button label="رجوع" variant="ghost" onPress={() => setReset("none")} />
        </Card>
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen title="الحساب والأمان" subtitle="تسجيل الدخول، المزامنة، القفل، النسخ الاحتياطي" back>
        <Card>
          <Text className="text-muted mb-3">
            سجّل الدخول لحفظ بياناتك في السحابة ومزامنتها بين أجهزتك. التطبيق يعمل بدون حساب أيضًا.
          </Text>
          <Field
            label="البريد الإلكتروني"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
          />
          <Field
            label="كلمة المرور"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            textContentType="password"
          />
          <Button label="تسجيل الدخول" icon="log-in" disabled={busy} onPress={() => submit("in")} />
          <View className="h-2" />
          <Button label="إنشاء حساب جديد" variant="outline" disabled={busy} onPress={() => submit("up")} />
          <View className="h-2" />
          <Button label="نسيت كلمة المرور؟" variant="ghost" onPress={() => setReset("email")} />
        </Card>
        <AccountExtras />
      </Screen>
    );
  }

  return (
    <Screen title="الحساب والأمان" subtitle="تسجيل الدخول، المزامنة، القفل، النسخ الاحتياطي" back>
      <Card>
        <Text w="semi">{session.user.email}</Text>
        <Text className="text-muted text-sm mt-1">
          {STATUS_LABEL[status]}
          {lastSyncAt ? ` • ${new Date(lastSyncAt).toLocaleTimeString("ar")}` : ""}
        </Text>
        {syncError ? <Text className="text-danger text-sm mt-1">{syncError}</Text> : null}
        <View className="h-3" />
        <Button
          label="مزامنة الآن"
          icon="sync"
          disabled={status === "syncing"}
          onPress={() => syncNow(session.user.id)}
        />
        <View className="h-2" />
        <Button label="العيادة والأعضاء" icon="people" variant="outline" onPress={() => router.push("/clinic-members" as never)} />
        <View className="h-2" />
        <Button
          label="تسجيل الخروج"
          variant="danger"
          icon="log-out"
          onPress={() => supabase.auth.signOut()}
        />
      </Card>
      <Text className="text-muted text-xs mt-3">
        بعد الخروج تبقى بيانات هذا الجهاز كما هي. إن دخل حساب آخر سيُطلب تأكيد استبدالها.
      </Text>
      <AccountExtras />
    </Screen>
  );
}
