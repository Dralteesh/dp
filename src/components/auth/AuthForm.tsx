import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Alert, Keyboard, TextInput, View, type TextInputProps } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AuthMascot, type MascotMood } from "@/components/auth/AuthMascot";
import { SHOW_MASCOTS } from "@/components/brand/mascotFlag";
import { Button } from "@/components/ui/Button";
import { Pressable } from "@/components/ui/Press";
import { Text } from "@/components/ui/Text";
import { Clr, UI } from "@/design/ui";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { friendlyAuthError } from "@/lib/authErrors";
import { success as hapticSuccess, warn as hapticWarn } from "@/lib/haptics";
import { disableQuick, enableQuick, quickState, readQuick, setDeclined, wasDeclined, type QuickState } from "@/lib/quickLogin";
import { inputAlign } from "@/lib/rtl";
import { supabase } from "@/lib/supabase";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

type InputProps = Pick<
  TextInputProps,
  "value" | "onChangeText" | "placeholder" | "keyboardType" | "autoCapitalize" | "textContentType" | "returnKeyType" | "onSubmitEditing" | "autoCorrect"
> & {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  secure?: boolean;
  trailing?: ReactNode;
  invalid?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  inputRef?: RefObject<TextInput | null>;
};

/** حقل على شكل كبسولة بأيقونة (مثل شاشة الدب) مع إطار عند التركيز والخطأ */
function AuthInput({ icon, label, secure, trailing, invalid, onFocus, onBlur, inputRef, ...rest }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        height: 54,
        borderRadius: 27,
        paddingHorizontal: 16,
        marginBottom: 12,
        backgroundColor: Clr.surface2,
        borderWidth: 2,
        borderColor: invalid ? Clr.bad : focused ? Clr.accent : Clr.line,
      }}
    >
      <Ionicons name={icon} size={20} color={focused ? Clr.accent : Clr.faint} />
      <TextInput
        ref={inputRef}
        {...rest}
        accessibilityLabel={label}
        secureTextEntry={secure}
        autoCapitalize={rest.autoCapitalize ?? "none"}
        autoCorrect={false}
        placeholderTextColor={Clr.faint}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        style={{ flex: 1, fontFamily: "Cairo_400Regular", fontSize: 16, color: Clr.ink, textAlign: inputAlign(), paddingVertical: 0 }}
      />
      {trailing}
    </View>
  );
}

/** قوة كلمة المرور 0..3 (للمؤشر وتعبير الشخصية؛ الحدّ الأدنى المقبول يبقى 8 أحرف) */
function strengthOf(pw: string): 0 | 1 | 2 | 3 {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.max(1, Math.min(3, s)) as 1 | 2 | 3;
}
const STRENGTH = [
  { label: "", color: Clr.line },
  { label: "ضعيفة", color: "#DC2626" },
  { label: "متوسطة", color: "#D97706" },
  { label: "قوية", color: "#16A34A" },
] as const;

type Props = {
  /** يُستدعى بعد نجاح الدخول/إنشاء الحساب بجلسة فعّالة */
  onAuthenticated: (userId: string) => void | Promise<void>;
  /** «نسيت كلمة المرور؟» (يُمرَّر البريد المكتوب) */
  onForgot: (email: string) => void;
  subtitle?: string;
  footer?: ReactNode;
};

/**
 * نموذج الدخول التفاعلي: شخصية تتابع الكتابة وتغطي عينيها عند كلمة المرور وتتفاعل مع النجاح والخطأ.
 * الدخول في شاشة واحدة مضغوطة، وإنشاء الحساب في خطوتين (البريد ثم كلمة المرور بمؤشر قوة).
 * بعد أول دخول ناجح يُعرض تفعيل الدخول بالبصمة (اختياري).
 */
export function AuthForm({ onAuthenticated, onForgot, subtitle, footer }: Props) {
  const reduce = useReduceMotion();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [focus, setFocus] = useState<"email" | "password" | "confirm" | null>(null);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fails, setFails] = useState(0);
  const [quick, setQuick] = useState<QuickState>({ available: false, enabled: false, email: null });
  const pwRef = useRef<TextInput | null>(null);
  const confirmRef = useRef<TextInput | null>(null);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  const refreshQuick = async () => {
    const q = await quickState();
    if (!alive.current) return;
    setQuick(q);
    if (q.enabled && q.email) setEmail((cur) => cur || q.email!);
  };
  useEffect(() => void refreshQuick(), []);

  const clearError = () => error && setError(null);
  const fail = (msg: string) => {
    setError(msg);
    setFails((n) => n + 1);
    hapticWarn();
  };

  /** تفعيل البصمة بعد أول دخول ناجح (مرة واحدة؛ «لاحقًا» لا يُسأل عنها ثانية، ويمكن تفعيلها لاحقًا من الأمان) */
  const offerQuick = (em: string, pw: string) =>
    new Promise<void>((resolve) => {
      Alert.alert(
        "الدخول بالبصمة؟",
        "هل تريد تسجيل الدخول لاحقًا ببصمتك بدل كتابة كلمة المرور؟ تُحفظ كلمة المرور مشفّرة في مخزن الأمان بالهاتف ولا تُفتح إلا ببصمتك.",
        [
          { text: "لاحقًا", style: "cancel", onPress: () => void setDeclined().then(() => resolve()) },
          {
            text: "تفعيل",
            onPress: () =>
              void enableQuick(em, pw).then((done) => {
                if (!done) Alert.alert("تعذّر التفعيل", "لم نتمكن من حفظ الدخول بالبصمة على هذا الهاتف.");
                resolve();
              }),
          },
        ],
        { cancelable: false },
      );
    });

  const afterSuccess = async (userId: string, em: string, pw: string, viaQuick: boolean) => {
    setOk(true);
    hapticSuccess();
    await new Promise((r) => setTimeout(r, reduce ? 0 : 750));
    if (!viaQuick && quick.available && !quick.enabled && !(await wasDeclined())) await offerQuick(em, pw);
    if (alive.current) {
      setPassword("");
      setConfirm("");
    }
    await onAuthenticated(userId);
    if (alive.current) setOk(false);
  };

  const login = async (em = email, pw = password, viaQuick = false) => {
    if (busy) return;
    const e = em.trim();
    if (!EMAIL_RE.test(e) || pw.length < 8) {
      fail("أدخل بريدًا صحيحًا وكلمة مرور من 8 أحرف على الأقل.");
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    let uid: string | null = null;
    try {
      const res = await supabase.auth.signInWithPassword({ email: e, password: pw });
      if (res.error) throw res.error;
      uid = res.data.session?.user.id ?? null;
      if (!uid) throw new Error("no session");
    } catch (err) {
      if (viaQuick) {
        await disableQuick();
        await refreshQuick();
        fail("كلمة المرور المحفوظة لم تعد صحيحة. سجّل الدخول يدويًا ثم فعّل البصمة من جديد.");
      } else {
        fail(friendlyAuthError(err));
      }
      if (alive.current) setBusy(false);
      return;
    }
    try {
      await afterSuccess(uid, e, pw, viaQuick);
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const loginWithFingerprint = async () => {
    if (busy || !quick.email) return;
    const pw = await readQuick();
    if (!pw) {
      fail("تعذّر التحقق بالبصمة. سجّل الدخول بكلمة المرور.");
      return;
    }
    await login(quick.email, pw, true);
  };

  const create = async () => {
    if (busy) return;
    if (password.length < 8) return fail("كلمة المرور 8 أحرف على الأقل (بيانات المرضى حساسة).");
    if (password !== confirm) return fail("كلمتا المرور غير متطابقتين.");
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    const e = email.trim();
    let uid: string | null = null;
    try {
      const res = await supabase.auth.signUp({ email: e, password });
      if (res.error) throw res.error;
      uid = res.data.session?.user.id ?? null;
    } catch (err) {
      fail(friendlyAuthError(err));
      setBusy(false);
      return;
    }
    if (!uid) {
      // التأكيد بالبريد مفعّل: لا جلسة حتى يفتح المستخدم الرابط
      setBusy(false);
      setMode("login");
      setStep(1);
      setPassword("");
      setConfirm("");
      Alert.alert("تحقق من بريدك", "أرسلنا رابط تأكيد. افتحه ثم عُد وسجّل الدخول.");
      return;
    }
    try {
      await afterSuccess(uid, e, password, false);
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const nextStep = () => {
    if (!EMAIL_RE.test(email.trim())) return fail("صيغة البريد غير صحيحة.");
    setError(null);
    setStep(2);
    setTimeout(() => pwRef.current?.focus(), 150);
  };

  const strength = strengthOf(password);
  const look = Math.max(-1, Math.min(1, (email.length / 22) * 2 - 1));
  const mood: MascotMood = ok
    ? "success"
    : busy
      ? "busy"
      : error
        ? "error"
        : mode === "login"
          ? focus === "password"
            ? showPw
              ? "peek"
              : "password"
            : focus === "email"
              ? "email"
              : "idle"
          : step === 1
            ? focus === "email"
              ? "email"
              : "idle"
            : !password
              ? "idle"
              : strength <= 1
                ? "worried"
                : "happy";

  const welcomeBack = mode === "login" && quick.enabled && !!quick.email;
  const title = mode === "login" ? (welcomeBack ? "مرحبًا من جديد" : "أهلًا بك") : step === 1 ? "حساب جديد" : "اختر كلمة مرور قوية";
  const sub =
    mode === "login"
      ? welcomeBack
        ? quick.email!
        : (subtitle ?? "سجّل الدخول لحفظ بياناتك ومزامنتها بين أجهزتك. التطبيق يعمل بدون حساب أيضًا.")
      : step === 1
        ? "ما بريدك الإلكتروني؟"
        : "بيانات المرضى حساسة، فاختر كلمة يصعب تخمينها.";

  const eyeToggle = (
    <Pressable onPress={() => setShowPw((v) => !v)} hitSlop={10} accessibilityLabel={showPw ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>
      <Ionicons name={showPw ? "eye-off-outline" : "eye-outline"} size={22} color={Clr.mute} />
    </Pressable>
  );

  return (
    <View>
      <View style={{ alignItems: "center", marginBottom: 12 }}>
        {SHOW_MASCOTS ? <AuthMascot mood={mood} look={look} /> : null}
        <Text w="bold" className="text-2xl mt-2" accessibilityRole="header">
          {title}
        </Text>
        <Text className="text-muted text-center mt-1 px-4" numberOfLines={3}>
          {sub}
        </Text>
      </View>

      <View style={[{ backgroundColor: Clr.surface, borderRadius: 26, padding: 16, borderWidth: 1, borderColor: Clr.line }, UI.shadow.soft]}>
        {mode === "signup" ? (
          <View className="flex-row justify-center gap-2 mb-4" accessibilityLabel={`الخطوة ${step} من 2`}>
            {[1, 2].map((n) => (
              <View key={n} style={{ width: n === step ? 26 : 8, height: 8, borderRadius: 4, backgroundColor: n <= step ? Clr.accent : Clr.line2 }} />
            ))}
          </View>
        ) : null}

        {mode === "login" || step === 1 ? (
          <AuthInput
            icon="mail-outline"
            label="البريد الإلكتروني"
            placeholder="البريد الإلكتروني"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              clearError();
            }}
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => (mode === "login" ? pwRef.current?.focus() : nextStep())}
            onFocus={() => setFocus("email")}
            onBlur={() => setFocus(null)}
            invalid={!!error && mode === "login"}
          />
        ) : null}

        {mode === "login" ? (
          <AuthInput
            icon="key-outline"
            label="كلمة المرور"
            placeholder="كلمة المرور"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              clearError();
            }}
            secure={!showPw}
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void login()}
            onFocus={() => setFocus("password")}
            onBlur={() => setFocus(null)}
            inputRef={pwRef}
            trailing={eyeToggle}
            invalid={!!error}
          />
        ) : null}

        {mode === "signup" && step === 2 ? (
          <>
            <AuthInput
              icon="key-outline"
              label="كلمة المرور"
              placeholder="كلمة المرور (8 أحرف على الأقل)"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                clearError();
              }}
              secure={!showPw}
              textContentType="newPassword"
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
              onFocus={() => setFocus("password")}
              onBlur={() => setFocus(null)}
              inputRef={pwRef}
              trailing={eyeToggle}
            />
            <View className="flex-row items-center gap-2 mb-3 -mt-1" accessibilityLabel={`قوة كلمة المرور: ${STRENGTH[strength].label || "فارغة"}`}>
              {[1, 2, 3].map((n) => (
                <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= strength ? STRENGTH[strength].color : Clr.line }} />
              ))}
              <Text className="text-xs" style={{ minWidth: 48, color: STRENGTH[strength].color }}>
                {STRENGTH[strength].label}
              </Text>
            </View>
            <AuthInput
              icon="shield-checkmark-outline"
              label="تأكيد كلمة المرور"
              placeholder="أعد كتابة كلمة المرور"
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                clearError();
              }}
              secure={!showPw}
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void create()}
              onFocus={() => setFocus("confirm")}
              onBlur={() => setFocus(null)}
              inputRef={confirmRef}
              invalid={!!confirm && confirm !== password}
            />
          </>
        ) : null}

        {error ? (
          <Text accessibilityRole="alert" className="text-sm text-danger mb-3 text-center">
            {error}
          </Text>
        ) : null}

        {mode === "login" ? (
          <>
            <Button label="دخول" icon="log-in" loading={busy} disabled={busy} onPress={() => void login()} />
            {quick.enabled ? (
              <View className="mt-2">
                <Button label="الدخول بالبصمة" icon="finger-print" variant="soft" disabled={busy} onPress={() => void loginWithFingerprint()} />
              </View>
            ) : null}
            <View className="flex-row items-center justify-between mt-3">
              <Pressable onPress={() => onForgot(email.trim())} hitSlop={8} accessibilityRole="button" className="py-1">
                <Text w={fails > 0 ? "bold" : "regular"} className="text-sm" style={{ color: fails > 0 ? Clr.accent : Clr.mute }}>
                  نسيت كلمة المرور؟
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMode("signup");
                  setStep(1);
                  setError(null);
                  setPassword("");
                }}
                hitSlop={8}
                accessibilityRole="button"
                className="py-1"
              >
                <Text w="semi" className="text-sm" style={{ color: Clr.accent }}>
                  إنشاء حساب جديد
                </Text>
              </Pressable>
            </View>
          </>
        ) : step === 1 ? (
          <>
            <Button label="التالي" icon="arrow-back" onPress={nextStep} />
            <View className="mt-2">
              <Button
                label="لدي حساب"
                variant="ghost"
                onPress={() => {
                  setMode("login");
                  setError(null);
                }}
              />
            </View>
          </>
        ) : (
          <>
            <Button label="إنشاء الحساب" icon="person-add" loading={busy} disabled={busy} onPress={() => void create()} />
            <View className="mt-2">
              <Button
                label="رجوع"
                variant="ghost"
                onPress={() => {
                  setStep(1);
                  setError(null);
                }}
              />
            </View>
          </>
        )}
      </View>
      {footer}
    </View>
  );
}
