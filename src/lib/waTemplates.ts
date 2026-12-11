import { fmtDateFull, fmtTime } from "@/lib/dates";

/**
 * قوالب رسائل واتساب للمرضى (منطق نقي). الصيغة:
 *  - {الاسم} {التاريخ} {الوقت} {الإجراء} {المبلغ} {العيادة}: متغيّرات تُستبدل.
 *  - [ نص {المتغيّر} ]: مقطع اختياري، يُحذف كله إن كان أحد متغيّراته فارغًا (مثل اسم العيادة غير المعبّأ).
 * النصوص الافتراضية مطابقة حرفيًا لما كان مكتوبًا في الكود، فلا يتغيّر شيء حتى يعدّل المستخدم قالبًا.
 */
export type WaTemplateId = "reminder" | "confirm" | "balance" | "recall" | "installment" | "slot" | "waitlist";

export const WA_VARS = ["الاسم", "التاريخ", "الوقت", "الإجراء", "المبلغ", "العيادة"] as const;
export type WaVarName = (typeof WA_VARS)[number];

export type WaTemplateDef = { label: string; hint: string; vars: WaVarName[]; text: string };

export const WA_TEMPLATES: Record<WaTemplateId, WaTemplateDef> = {
  reminder: {
    label: "تذكير بموعد",
    hint: "من تبويب اليوم ومتابعات المرضى",
    vars: ["الاسم", "التاريخ", "الوقت", "الإجراء", "العيادة"],
    text: "السلام عليكم {الاسم}، تذكير بموعدك في العيادة {التاريخ} الساعة {الوقت} ({الإجراء}). نرجو التأكيد. شكرًا[ — {العيادة}].",
  },
  confirm: {
    label: "تأكيد حضور",
    hint: "من شاشة اليوم في العيادة",
    vars: ["الاسم", "التاريخ", "الوقت", "العيادة"],
    text: "السلام عليكم {الاسم}، نذكّرك بموعدك[ في {العيادة}] {التاريخ} الساعة {الوقت}. نرجو تأكيد حضورك بالرد على هذه الرسالة.",
  },
  slot: {
    label: "عرض موعد شاغر",
    hint: "لمن في قائمة الانتظار عند توفّر موعد",
    vars: ["الاسم", "التاريخ", "الوقت", "العيادة"],
    text: "السلام عليكم {الاسم}، توفّر موعد[ في {العيادة}] {التاريخ} الساعة {الوقت}. هل يناسبك؟ نرجو الرد بالتأكيد ليُحجز لك.",
  },
  waitlist: {
    label: "قائمة الانتظار",
    hint: "إشعار المريض أنه في الانتظار",
    vars: ["الاسم", "العيادة"],
    text: "السلام عليكم {الاسم}، عند توفّر موعد أبكر[ في {العيادة}] سنتواصل معك إن شاء الله.",
  },
  balance: {
    label: "تذكير بالمتبقي",
    hint: "رصيد المريض غير المسدَّد",
    vars: ["الاسم", "المبلغ", "العيادة"],
    text: "السلام عليكم {الاسم}، المتبقي لك من حساب العلاج {المبلغ}[ لدى {العيادة}]. شكرًا لك.",
  },
  installment: {
    label: "قسط مستحق",
    hint: "من شاشة الأقساط",
    vars: ["الاسم", "المبلغ", "العيادة"],
    text: "السلام عليكم {الاسم}، تذكير بقسط مستحق بقيمة {المبلغ}[ لدى {العيادة}]. شكرًا لك.",
  },
  recall: {
    label: "استدعاء فحص دوري",
    hint: "من متابعات المرضى",
    vars: ["الاسم", "العيادة"],
    text: "السلام عليكم {الاسم}، نطمئن عليك ونذكّرك أن موعد فحصك الدوري قد حان. يسعدنا ترتيب موعد يناسبك. شكرًا[ — {العيادة}].",
  },
};

export const WA_TEMPLATE_IDS = Object.keys(WA_TEMPLATES) as WaTemplateId[];
export const WA_MAX_LEN = 1000;

/** قيم المتغيّرات الخام (التاريخ ISO والوقت HH:mm يُنسَّقان هنا) */
export type WaVars = { name?: string; date?: string; time?: string; procedure?: string; amount?: string; clinic?: string };

export function waVarValues(v: WaVars): Record<WaVarName, string> {
  return {
    الاسم: v.name ?? "",
    التاريخ: v.date ? fmtDateFull(v.date) : "",
    الوقت: v.time ? fmtTime(v.time) : "",
    الإجراء: v.procedure ?? "",
    المبلغ: v.amount ?? "",
    العيادة: v.clinic ?? "",
  };
}

/** يملأ قالبًا: المقاطع الاختيارية ثم المتغيّرات. متغيّر مجهول يبقى كما كُتب ليظهر الخطأ في المعاينة */
export function fillTemplate(tpl: string, values: Partial<Record<string, string>>): string {
  const valueOf = (name: string) => values[name] ?? undefined;
  const withOptional = tpl.replace(/\[([^\[\]]*)\]/g, (_m, inner: string) => {
    const names = [...inner.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]);
    return names.some((n) => !valueOf(n)) ? "" : inner;
  });
  return withOptional.replace(/\{([^{}]+)\}/g, (m, n: string) => (n in values ? (values[n] ?? "") : m));
}

/** القالب الفعلي: تعديل المستخدم إن وُجد وغير فارغ، وإلا الافتراضي */
export function templateText(id: WaTemplateId, overrides?: Partial<Record<string, string>>): string {
  const o = overrides?.[id];
  return typeof o === "string" && o.trim() ? o.slice(0, WA_MAX_LEN) : WA_TEMPLATES[id].text;
}

export function renderWa(id: WaTemplateId, overrides: Partial<Record<string, string>> | undefined, vars: WaVars): string {
  return fillTemplate(templateText(id, overrides), waVarValues(vars));
}

/** متغيّرات في النص ليست من المتغيّرات المعروفة (غالبًا خطأ إملائي) */
export function unknownVars(tpl: string): string[] {
  const known = new Set<string>(WA_VARS);
  return [...new Set([...tpl.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]).filter((n) => !known.has(n)))];
}

/** أمثلة للمعاينة في شاشة التعديل */
export const WA_SAMPLE: WaVars = { name: "أحمد", date: "2026-12-14", time: "10:30", procedure: "حشوة", amount: "150,000 ل.س", clinic: "عيادة النور" };
