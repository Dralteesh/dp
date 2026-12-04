/**
 * قيم التصميم الموحّدة للواجهة (مصدر واحد للزوايا والمسافات والظلال والحركة).
 * الألوان تبقى في tailwind/global.css (الأنواع) وDS/PL (المنبّه/الواجهة الجديدة)؛ استعمل هذا الملف لما عداها.
 */
export const UI = {
  /** الزوايا: بطاقة كبيرة / بطاقة عادية / عنصر داخلي / حقل وزر / كبسولة */
  r: { card: 26, tile: 24, inner: 18, control: 14, pill: 999 },
  /** مسافات (مضاعفات 4) */
  sp: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  /** أصغر منطقة لمس موصى بها (Android 48dp / iOS 44pt) */
  touch: 44,
  /** ظل خفيف موحّد للبطاقات المرتفعة والإشعارات */
  shadow: {
    soft: { shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
    lift: { shadowColor: "#0F172A", shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  },
  /** حركة: مدد قصيرة ثابتة */
  motion: { fast: 140, base: 220 },
  /** ألوان دلالية للحالة (نجاح/تنبيه/خطأ) */
  status: { good: "#16A34A", warn: "#D97706", bad: "#DC2626", info: "#2563EB" },
} as const;

/** ألوان مشتركة بأسماء دلالية (بدل تكرار الرموز السداسية في الشاشات). faint أغمق من الأصل لتباين أفضل. */
export const Clr = {
  white: "#FFFFFF",
  faint: "#6B7A90",
  ink: "#0F172A",
  bad: "#DC2626",
  good: "#16A34A",
  accent: "#0E6FA5",
  line: "#E3E6EB",
  mute: "#64748B",
  soft: "#475569",
  line2: "#CBD5E1",
  navy: "#0F1B3D",
  warnInk: "#92400E",
  badBg: "#FEE2E2",
  bgSoft: "#F1F5F9",
  warnBg: "#FEF3C7",
  goodBg: "#DCFCE7",
} as const;
