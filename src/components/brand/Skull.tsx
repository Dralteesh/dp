import { memo, useEffect, type ReactNode } from "react";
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
import Svg, { Ellipse, Path } from "react-native-svg";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { tap } from "@/lib/haptics";
import { SKULL, type Shape } from "./SkullArt";

/**
 * جمجمة العلامة (من svg.zip). الحالات:
 * idle | email | password | peek | busy | success | error | worried | happy | thinking | offline | celebrate
 * look: -1..1 اتجاه نظر العينين أفقيًا.
 */
export type SkullMood = "idle" | "email" | "password" | "peek" | "busy" | "success" | "error" | "worried" | "happy" | "thinking" | "offline" | "celebrate";

type Box = [number, number, number, number];
const VB = { x: 14000, y: 4000, w: 22800, h: 26500 };
const FULL: Box = [VB.x, VB.y, VB.x + VB.w, VB.y + VB.h];
const EYE_L: Box = [24353, 11629, 32352, 18700]; // عين يمين الشاشة
const EYE_R: Box = [15583, 11890, 23307, 19078]; // عين يسار الشاشة
const HAND_L: Box = [33202, 42995, 41221, 52400];
const HAND_R: Box = [8800, 43309, 16820, 52714];
const HAND_L_D = [-8859, -32497];
const HAND_R_D = [6690, -32500];
const NAVY = "#013A5D";

function Layer({ items, box = FULL, s, extra, shift = [0, 0] }: { items?: readonly Shape[]; box?: Box; s: number; extra?: ReactNode; shift?: number[] }) {
  const [x0, y0, x1, y1] = box;
  return (
    <Svg
      pointerEvents="none"
      style={{ position: "absolute", left: (x0 + shift[0] - VB.x) * s, top: (y0 + shift[1] - VB.y) * s }}
      width={(x1 - x0) * s}
      height={(y1 - y0) * s}
      viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
    >
      {items?.map(([fill, d], i) => <Path key={i} d={d} fill={fill} />)}
      {extra}
    </Svg>
  );
}

const jawTarget = (mood: SkullMood) => {
  switch (mood) {
    case "success":
    case "happy":
      return 1800;
    case "celebrate":
      return 2200;
    case "error":
      return 2000;
    case "worried":
      return 450;
    default:
      return 0;
  }
};

type Props = { mood?: SkullMood; look?: number; size?: number };

function SkullImpl({ mood = "idle", look = 0, size = 170 }: Props) {
  const reduce = useReduceMotion();
  const s = size / VB.w;
  const W = size;
  const H = Math.round(VB.h * s);
  const hidden = (VB.y + VB.h - (HAND_L[1] + HAND_L_D[1])) * s + 10;

  const hands = useSharedValue(0);
  const peek = useSharedValue(0);
  const jaw = useSharedValue(0);
  const px = useSharedValue(0);
  const py = useSharedValue(0);
  const orbit = useSharedValue(0);
  const busy = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const bounce = useSharedValue(0);
  const float = useSharedValue(0);
  const happyV = useSharedValue(0);
  const angryV = useSharedValue(0);
  const worriedV = useSharedValue(0);
  const thinkV = useSharedValue(0);
  const dots = useSharedValue(0);
  const sadV = useSharedValue(0);
  const confetti = useSharedValue(0);

  useEffect(() => {
    const d = reduce ? 0 : 260;
    const covering = mood === "password" || mood === "peek";
    hands.value = withTiming(covering ? 1 : 0, { duration: d, easing: Easing.out(Easing.cubic) });
    peek.value = withTiming(mood === "peek" ? 1 : 0, { duration: d });
    happyV.value = withTiming(mood === "success" || mood === "happy" || mood === "celebrate" ? 1 : 0, { duration: d });
    thinkV.value = withTiming(mood === "thinking" ? 1 : 0, { duration: d });
    sadV.value = withTiming(mood === "offline" ? 1 : 0, { duration: d });
    // نقاط التفكير تنبض، والقصاصات تتساقط (تُثبَّت بلا حركة مع «تقليل الحركة»)
    if (mood === "thinking") dots.value = reduce ? 1 : withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
    else dots.value = 0;
    if (mood === "celebrate") confetti.value = reduce ? 1 : withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), 3, false);
    else confetti.value = 0;
    if (mood === "celebrate" && !reduce) {
      bounce.value = withRepeat(withSequence(withTiming(-14, { duration: 200, easing: Easing.out(Easing.quad) }), withSpring(0, { damping: 6 })), 6);
    }
    angryV.value = withTiming(mood === "error" ? 1 : 0, { duration: d });
    worriedV.value = withTiming(mood === "worried" ? 1 : 0, { duration: d });
    busy.value = mood === "busy" ? 1 : 0;
    if (mood === "busy" && !reduce) {
      orbit.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
      jaw.value = withRepeat(withSequence(withTiming(1100 * s, { duration: 240 }), withTiming(0, { duration: 240 })), -1);
    } else {
      orbit.value = 0;
      jaw.value = withTiming(jawTarget(mood) * s, { duration: d });
    }
    if (mood === "error" && !reduce) {
      shakeX.value = withSequence(
        withTiming(-10, { duration: 60 }),
        withTiming(10, { duration: 90 }),
        withTiming(-8, { duration: 90 }),
        withTiming(8, { duration: 90 }),
        withTiming(0, { duration: 70 }),
      );
    }
    if (mood !== "celebrate" && mood !== "success") bounce.value = withTiming(0, { duration: d });
    if (mood === "success" && !reduce) {
      bounce.value = withSequence(withTiming(-18, { duration: 160, easing: Easing.out(Easing.quad) }), withSpring(0, { damping: 6 }));
    }
    if (!reduce && (mood === "idle" || mood === "email")) {
      float.value = withRepeat(withSequence(withTiming(-3, { duration: 1400 }), withTiming(0, { duration: 1400 })), -1);
    } else {
      float.value = withTiming(0, { duration: d });
    }
  }, [mood, reduce, s, hands, peek, jaw, busy, orbit, shakeX, bounce, float, happyV, angryV, worriedV, thinkV, dots, sadV, confetti]);

  useEffect(() => {
    const d = reduce ? 0 : 140;
    px.value = withTiming(mood === "email" ? Math.max(-1, Math.min(1, look)) * 6 : mood === "thinking" ? -5 : 0, { duration: d });
    py.value = withTiming(mood === "email" ? 4 : mood === "error" || mood === "offline" ? 3 : mood === "thinking" ? -5 : 0, { duration: d });
  }, [mood, look, reduce, px, py]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }, { translateY: bounce.value + float.value }],
  }));
  const jawStyle = useAnimatedStyle(() => ({ transform: [{ translateY: jaw.value }] }));
  const jawLine = useAnimatedStyle(() => ({ opacity: interpolate(jaw.value, [0, 500 * s], [0, 1], "clamp") }));
  const pupilStyle = useAnimatedStyle(() => {
    const a = orbit.value * Math.PI * 2;
    return {
      transform: [
        { translateX: px.value + Math.cos(a) * 5 * busy.value },
        { translateY: py.value + Math.sin(a) * 4 * busy.value },
      ],
    };
  });
  const happyStyle = useAnimatedStyle(() => ({ opacity: happyV.value }));
  const angryStyle = useAnimatedStyle(() => ({ opacity: angryV.value }));
  const worriedStyle = useAnimatedStyle(() => ({ opacity: worriedV.value }));
  const thinkStyle = useAnimatedStyle(() => ({ opacity: thinkV.value }));
  const sadStyle = useAnimatedStyle(() => ({ opacity: sadV.value }));
  const dot1 = useAnimatedStyle(() => ({ opacity: interpolate(dots.value, [0, 0.2, 0.4, 1], [0.2, 1, 0.2, 0.2], "clamp") }));
  const dot2 = useAnimatedStyle(() => ({ opacity: interpolate(dots.value, [0, 0.3, 0.55, 1], [0.2, 0.2, 1, 0.2], "clamp") }));
  const dot3 = useAnimatedStyle(() => ({ opacity: interpolate(dots.value, [0, 0.5, 0.75, 1], [0.2, 0.2, 1, 0.2], "clamp") }));
  const confettiStyle = useAnimatedStyle(() => ({
    opacity: confetti.value === 0 ? 0 : interpolate(confetti.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0], "clamp"),
    transform: [{ translateY: interpolate(confetti.value, [0, 1], [-6, 10]) }],
  }));
  const handLStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(peek.value, [0, 1], [0, 34]) },
      { translateY: interpolate(hands.value, [0, 1], [hidden, 0]) },
      { rotate: `${interpolate(peek.value, [0, 1], [0, 18])}deg` },
    ],
  }));
  const handRStyle = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(hands.value, [0, 1], [hidden, 0]) }] }));

  const poke = () => {
    tap();
    if (reduce) return;
    bounce.value = withSequence(withTiming(-10, { duration: 120 }), withSpring(0, { damping: 8 }));
    jaw.value = withSequence(withTiming(1400 * s, { duration: 110 }), withTiming(jawTarget(mood) * s, { duration: 160 }));
  };

  const fill = { position: "absolute" as const, left: 0, top: 0, width: W, height: H };
  const c = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const [elx, ely] = c(EYE_L);
  const [erx, ery] = c(EYE_R);
  const arc = (cx: number, cy: number) => `M${cx - 2800} ${cy + 700}Q${cx} ${cy - 2600} ${cx + 2800} ${cy + 700}`;

  const eye = (box: Box, base: Shape[], pupil: Shape[], cres: Shape[]) => (
    <>
      <Layer items={base} box={box} s={s} />
      <Animated.View pointerEvents="none" style={[fill, pupilStyle]}>
        <Layer items={pupil} box={box} s={s} />
      </Animated.View>
      <Layer items={cres} box={box} s={s} />
    </>
  );

  return (
    <Pressable onPress={poke} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.View style={[{ width: W, height: H, overflow: "hidden" }, bodyStyle]}>
        <View style={fill} pointerEvents="none">
          <Layer items={SKULL.outline} s={s} />
          {/* تجويف الفم */}
          <Animated.View style={[fill, jawLine]} pointerEvents="none">
            <Layer
              s={s}
              extra={<Path d="M20900 21800H28300V26000Q28300 26800 27500 26800H21700Q20900 26800 20900 26000Z" fill="#012A49" />}
            />
          </Animated.View>
          {/* الفك السفلي */}
          <Animated.View style={[fill, jawStyle]} pointerEvents="none">
            <Animated.View style={[fill, jawLine]} pointerEvents="none">
              <Layer
                s={s}
                extra={<Path d={SKULL.jawBase} fill={NAVY} stroke={NAVY} strokeWidth={900} strokeLinejoin="round" />}
              />
            </Animated.View>
            <Layer items={SKULL.jaw} s={s} />
          </Animated.View>
          <Layer items={SKULL.rest} s={s} />
          {eye(EYE_L, SKULL.eyeL.slice(0, 2), SKULL.eyeL.slice(2, 4), SKULL.eyeL.slice(4))}
          {eye(EYE_R, SKULL.eyeR.slice(0, 1), SKULL.eyeR.slice(1, 3), SKULL.eyeR.slice(3))}
          {/* عينان مبتسمتان */}
          <Animated.View style={[fill, happyStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Ellipse cx={elx} cy={ely} rx={4400} ry={4000} fill="#FDFAE8" />
                  <Ellipse cx={erx} cy={ery} rx={4400} ry={4000} fill="#FDFAE8" />
                  <Path d={arc(elx, ely)} stroke={NAVY} strokeWidth={800} strokeLinecap="round" fill="none" />
                  <Path d={arc(erx, ery)} stroke={NAVY} strokeWidth={800} strokeLinecap="round" fill="none" />
                </>
              }
            />
          </Animated.View>
          {/* حاجبا الغضب */}
          <Animated.View style={[fill, angryStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Path d="M15800 10800L22500 12900" stroke="#C0353A" strokeWidth={1100} strokeLinecap="round" />
                  <Path d="M32600 10800L25400 12900" stroke="#C0353A" strokeWidth={1100} strokeLinecap="round" />
                </>
              }
            />
          </Animated.View>
          {/* القلق: حاجبان مائلان وقطرة عرق */}
          <Animated.View style={[fill, worriedStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Path d="M15800 11400L22400 9800" stroke={NAVY} strokeWidth={900} strokeLinecap="round" />
                  <Path d="M32600 11400L25400 9800" stroke={NAVY} strokeWidth={900} strokeLinecap="round" />
                  <Path d="M35000 8800Q36000 10300 36000 11100A1000 1000 0 1 1 34000 11100Q34000 10300 35000 8800Z" fill="#8ACEE5" stroke={NAVY} strokeWidth={300} />
                </>
              }
            />
          </Animated.View>
          {/* التفكير: فقاعة بثلاث نقاط */}
          <Animated.View style={[fill, thinkStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Path d="M15800 10200L22400 9400" stroke={NAVY} strokeWidth={900} strokeLinecap="round" />
                </>
              }
            />
            {[dot1, dot2, dot3].map((st, i) => (
              <Animated.View key={i} style={[fill, st]} pointerEvents="none">
                <Layer s={s} extra={<Ellipse cx={33200 + i * 1700} cy={7600 - i * 500} rx={650 + i * 150} ry={650 + i * 150} fill={NAVY} />} />
              </Animated.View>
            ))}
          </Animated.View>
          {/* بلا اتصال: حاجبان هابطان ودمعة */}
          <Animated.View style={[fill, sadStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Path d="M15800 9800L22400 11800" stroke={NAVY} strokeWidth={900} strokeLinecap="round" />
                  <Path d="M32600 9800L25400 11800" stroke={NAVY} strokeWidth={900} strokeLinecap="round" />
                  <Path d="M19200 19800Q20200 21300 20200 22100A1000 1000 0 1 1 18200 22100Q18200 21300 19200 19800Z" fill="#8ACEE5" stroke={NAVY} strokeWidth={300} />
                </>
              }
            />
          </Animated.View>
          {/* الاحتفال: قصاصات ملوّنة */}
          <Animated.View style={[fill, confettiStyle]} pointerEvents="none">
            <Layer
              s={s}
              extra={
                <>
                  <Ellipse cx={16000} cy={6200} rx={700} ry={700} fill="#F59E0B" />
                  <Ellipse cx={34000} cy={7000} rx={700} ry={700} fill="#EC4899" />
                  <Ellipse cx={20500} cy={4800} rx={600} ry={600} fill="#10B981" />
                  <Ellipse cx={30500} cy={5200} rx={600} ry={600} fill="#6366F1" />
                  <Path d="M25000 4300l1200 1500M14800 9000l1500 800M35400 11000l-1500 800" stroke="#F59E0B" strokeWidth={600} strokeLinecap="round" />
                </>
              }
            />
          </Animated.View>
          {/* اليدان */}
          <Animated.View style={[fill, handLStyle]} pointerEvents="none">
            <Layer
              items={SKULL.handL}
              s={s}
              box={HAND_L}
              shift={HAND_L_D}
            />
          </Animated.View>
          <Animated.View style={[fill, handRStyle]} pointerEvents="none">
            <Layer
              items={SKULL.handR}
              s={s}
              box={HAND_R}
              shift={HAND_R_D}
            />
          </Animated.View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

export const Skull = memo(SkullImpl);
