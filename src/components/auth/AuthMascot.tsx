import { memo, useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, Line, Path, Rect } from "react-native-svg";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { tap } from "@/lib/haptics";

/**
 * شخصية شاشة الدخول (هيكل عظمي مؤقت يُستبدل بتصميمك).
 *
 * العقد الذي يجب أن يحترمه أي تصميم بديل (الواجهة الخارجية ثابتة):
 *   <AuthMascot mood look />
 *   mood: idle | email | password | peek | busy | success | error | worried | happy
 *   look: -1..1 اتجاه نظر العينين أفقيًا (يتبع المؤشر أثناء كتابة البريد)
 * الطبقات المطلوبة في الرسم: الرأس، العينان (بؤبؤان يتحرّكان منفصلين)، اليدان (تغطيان العينين)،
 * ووجه لكل حالة: عادي، عينان مبتسمتان (success/happy)، حاجبان غاضبان (error)، قلق (worried).
 */
export type MascotMood = "idle" | "email" | "password" | "peek" | "busy" | "success" | "error" | "worried" | "happy";

const W = 170;
const H = 160;
const EYE_L = { x: 62, y: 68 };
const EYE_R = { x: 108, y: 68 };

function palette(mood: MascotMood) {
  switch (mood) {
    case "success":
    case "happy":
      return { bone: "#D4F5E0", edge: "#49B67C" };
    case "error":
      return { bone: "#FBD0CB", edge: "#D9534F" };
    case "worried":
      return { bone: "#F5ECD2", edge: "#C4A95F" };
    default:
      return { bone: "#F4F1E6", edge: "#B8B096" };
  }
}

type Props = { mood: MascotMood; look?: number };

function MascotImpl({ mood, look = 0 }: Props) {
  const reduce = useReduceMotion();
  const hands = useSharedValue(0);
  const peek = useSharedValue(0);
  const px = useSharedValue(0);
  const py = useSharedValue(0);
  const orbit = useSharedValue(0);
  const busy = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const bounce = useSharedValue(0);
  const float = useSharedValue(0);

  // الحالة: اليدان، الاهتزاز، القفز، الدوران أثناء الانتظار، والطفو الخفيف
  useEffect(() => {
    const d = reduce ? 0 : 260;
    const covering = mood === "password" || mood === "peek";
    hands.value = withTiming(covering ? 1 : 0, { duration: d, easing: Easing.out(Easing.cubic) });
    peek.value = withTiming(mood === "peek" ? 1 : 0, { duration: d });
    busy.value = mood === "busy" ? 1 : 0;
    if (mood === "busy" && !reduce) orbit.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    else orbit.value = 0;
    if (mood === "error" && !reduce) {
      shakeX.value = withSequence(
        withTiming(-10, { duration: 60 }),
        withTiming(10, { duration: 90 }),
        withTiming(-8, { duration: 90 }),
        withTiming(8, { duration: 90 }),
        withTiming(0, { duration: 70 }),
      );
    }
    if (mood === "success" && !reduce) {
      bounce.value = withSequence(withTiming(-18, { duration: 160, easing: Easing.out(Easing.quad) }), withSpring(0, { damping: 6 }));
    }
    if (!reduce && (mood === "idle" || mood === "email")) {
      float.value = withRepeat(withSequence(withTiming(-3, { duration: 1400 }), withTiming(0, { duration: 1400 })), -1);
    } else {
      float.value = withTiming(0, { duration: d });
    }
  }, [mood, reduce, hands, peek, busy, orbit, shakeX, bounce, float]);

  // اتجاه النظر: يتبع المؤشر أثناء كتابة البريد (ينظر للأسفل قليلًا نحو الحقل)
  useEffect(() => {
    const d = reduce ? 0 : 140;
    px.value = withTiming(mood === "email" ? Math.max(-1, Math.min(1, look)) * 7 : 0, { duration: d });
    py.value = withTiming(mood === "email" ? 5 : mood === "error" ? 3 : 0, { duration: d });
  }, [mood, look, reduce, px, py]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }, { translateY: bounce.value + float.value }],
  }));
  const pupilStyle = useAnimatedStyle(() => {
    const a = orbit.value * Math.PI * 2;
    return {
      transform: [
        { translateX: px.value + Math.cos(a) * 5 * busy.value },
        { translateY: py.value + Math.sin(a) * 5 * busy.value },
      ],
    };
  });
  const handL = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(hands.value, [0, 1], [110, 0]) }] }));
  const handR = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(peek.value, [0, 1], [0, 30]) },
      { translateY: interpolate(hands.value, [0, 1], [110, 0]) + interpolate(peek.value, [0, 1], [0, -6]) },
      { rotate: `${interpolate(peek.value, [0, 1], [0, 14])}deg` },
    ],
  }));

  const poke = () => {
    tap();
    if (!reduce) bounce.value = withSequence(withTiming(-10, { duration: 120 }), withSpring(0, { damping: 8 }));
  };

  const p = palette(mood);
  const happyEyes = mood === "success" || mood === "happy";
  const angry = mood === "error";
  const worried = mood === "worried";
  const eye = (c: { x: number; y: number }) => (
    <View
      key={c.x}
      pointerEvents="none"
      style={{ position: "absolute", left: c.x - 6, top: c.y - 6, width: 12, height: 12, opacity: happyEyes ? 0 : 1 }}
    >
      <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: "#FFFFFF" }, pupilStyle]} />
    </View>
  );
  const hand = (left: number, style: object) => (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", left, top: 50, width: 48, height: 36, borderRadius: 18, backgroundColor: p.bone, borderWidth: 3, borderColor: p.edge },
        style,
      ]}
    >
      {[12, 22, 32].map((x) => (
        <View key={x} style={{ position: "absolute", left: x, top: 4, width: 2, height: 12, borderRadius: 1, backgroundColor: p.edge }} />
      ))}
    </Animated.View>
  );

  return (
    <Pressable
      onPress={poke}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Animated.View style={[{ width: W, height: H, overflow: "hidden" }, bodyStyle]}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* الكتفان والأضلاع */}
          <Path d="M22 160 Q38 128 85 126 Q132 128 148 160 Z" fill={p.bone} stroke={p.edge} strokeWidth={3} />
          <Line x1={66} y1={142} x2={104} y2={142} stroke={p.edge} strokeWidth={3} strokeLinecap="round" />
          <Line x1={60} y1={152} x2={110} y2={152} stroke={p.edge} strokeWidth={3} strokeLinecap="round" />
          {/* الرأس */}
          <Ellipse cx={85} cy={70} rx={60} ry={54} fill={p.bone} stroke={p.edge} strokeWidth={3} />
          {/* الحدقتان */}
          {happyEyes ? (
            <>
              <Path d={`M${EYE_L.x - 15} ${EYE_L.y + 4} Q${EYE_L.x} ${EYE_L.y - 14} ${EYE_L.x + 15} ${EYE_L.y + 4}`} stroke="#1E293B" strokeWidth={5} fill="none" strokeLinecap="round" />
              <Path d={`M${EYE_R.x - 15} ${EYE_R.y + 4} Q${EYE_R.x} ${EYE_R.y - 14} ${EYE_R.x + 15} ${EYE_R.y + 4}`} stroke="#1E293B" strokeWidth={5} fill="none" strokeLinecap="round" />
            </>
          ) : (
            <>
              <Circle cx={EYE_L.x} cy={EYE_L.y} r={18} fill="#1E293B" />
              <Circle cx={EYE_R.x} cy={EYE_R.y} r={18} fill="#1E293B" />
            </>
          )}
          {angry ? (
            <>
              <Line x1={38} y1={40} x2={76} y2={54} stroke="#B91C1C" strokeWidth={6} strokeLinecap="round" />
              <Line x1={132} y1={40} x2={94} y2={54} stroke="#B91C1C" strokeWidth={6} strokeLinecap="round" />
            </>
          ) : null}
          {worried ? (
            <>
              <Line x1={42} y1={50} x2={76} y2={40} stroke={p.edge} strokeWidth={5} strokeLinecap="round" />
              <Line x1={128} y1={50} x2={94} y2={40} stroke={p.edge} strokeWidth={5} strokeLinecap="round" />
            </>
          ) : null}
          {happyEyes ? (
            <>
              <Ellipse cx={42} cy={88} rx={9} ry={5} fill="#FCA5A5" opacity={0.7} />
              <Ellipse cx={128} cy={88} rx={9} ry={5} fill="#FCA5A5" opacity={0.7} />
            </>
          ) : null}
          {/* الأنف */}
          <Path d="M85 88 L79 100 L91 100 Z" fill="#1E293B" />
          {/* الفك والأسنان */}
          <Rect x={50} y={108} width={70} height={30} rx={10} fill={p.bone} stroke={p.edge} strokeWidth={3} />
          {[62, 73.5, 85, 96.5, 108].map((x) => (
            <Line key={x} x1={x} y1={110} x2={x} y2={136} stroke={p.edge} strokeWidth={2} />
          ))}
        </Svg>
        {eye(EYE_L)}
        {eye(EYE_R)}
        {hand(38, handL)}
        {hand(84, handR)}
      </Animated.View>
    </Pressable>
  );
}

export const AuthMascot = memo(MascotImpl);
