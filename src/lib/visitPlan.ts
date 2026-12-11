/**
 * تخطيط إنهاء الزيارة كدالة نقية: تأخذ لقطة من الحالة وتُرجع «ما يجب فعله» دون لمس أي مخزن.
 * visitFlow.completeVisit تنفّذ الخطة على المخازن. الفصل يسمح باختبار المنطق خارج التطبيق (scripts/test-visit.ts).
 */
import { isPlanProcedure, priceForProcedure } from "@/lib/clinicLink";
import { toISO } from "@/lib/dates";
import { uid } from "@/lib/id";
import type { NextStep } from "@/lib/workflows";
import type { Appointment, ForeignAmount, PlanItem, TreatmentPlan } from "@/types";
import type { OrthoCase, PriceItem } from "@/types/extras";

export type NextProposal = { fromItemId: string; step: NextStep; teeth: string[] };

export type VisitOptions = {
  /** بنود الخطة التي أُنجزت في هذه الزيارة */
  itemIds: string[];
  /** مبلغ مقبوض الآن: amount بعملة العيادة، وforeign إن أُدخل بالدولار */
  payment?: { amount: number; foreign?: ForeignAmount };
  paymentNote?: string;
  /** خطة العلاج التي تُسجَّل عليها الدفعة */
  paymentPlanId?: string;
  /** المراحل التالية المقبولة */
  accept?: NextProposal[];
  date?: string;
};

export type VisitResult = { completed: number; payment: number; nextAdded: number };

export type VisitState = {
  appointments: Appointment[];
  plans: TreatmentPlan[];
  orthoCases: OrthoCase[];
  priceList: PriceItem[];
  usdRate: number;
};

export type VisitPlan = {
  date: string;
  /** بنود تُنجَز (كل بند مرة واحدة ولم يكن منجزًا) */
  complete: { planId: string; itemId: string }[];
  /** زيارة تقويم تُضاف لملف الحالة (visits الكاملة بعد الإضافة) */
  ortho?: { patientId: string; visits: NonNullable<OrthoCase["visits"]> };
  /** جلسة بلا تكلفة عند غياب بنود وتوفر إعدادات نوع */
  session?: { patientId: string; date: string; procedure: string; tooth?: string; notes: string; cost: number };
  payment?: { patientId: string; date: string; amount: number; foreign?: ForeignAmount; note: string; planId?: string; apptId: string };
  nextItems?: { patientId: string; items: Omit<PlanItem, "id" | "done" | "sessionId">[] };
  apptPatch: Partial<Appointment>;
  result: VisitResult;
};

export function planVisit(state: VisitState, apptId: string, opt: VisitOptions, genId: () => string = uid, today: () => string = () => toISO(new Date())): VisitPlan | null {
  const appt = state.appointments.find((a) => a.id === apptId);
  if (!appt) return null;
  // زيارة أُنهيت سابقًا (ضغطة مزدوجة مثلًا): لا شيء يتكرر، فالدفعة والجلسة والمراحل ليست آمنة التكرار
  if (appt.visitDone) return null;
  const date = opt.date ?? appt.date ?? today();

  // 1) بنود الخطة: كل معرّف مرة واحدة، ولا يُنجَز ما أُنجز سابقًا
  const complete: VisitPlan["complete"] = [];
  const seen = new Set<string>();
  for (const id of opt.itemIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const plan = state.plans.find((p) => p.items.some((i) => i.id === id));
    const item = plan?.items.find((i) => i.id === id);
    if (plan && item && !item.done) complete.push({ planId: plan.id, itemId: id });
  }

  // 2) إعدادات النوع
  const ex = appt.extra;
  let ortho: VisitPlan["ortho"];
  if (ex?.ortho?.work) {
    const cur = state.orthoCases.find((o) => o.patientId === appt.patientId);
    const done = [ex.ortho.work, ex.ortho.wire && `سلك ${ex.ortho.wire}`, ex.ortho.elastics && `مطاطات ${ex.ortho.elastics}`].filter(Boolean).join(" • ");
    const next = ex.ortho.nextWeeks ? `بعد ${ex.ortho.nextWeeks} أسابيع` : undefined;
    ortho = { patientId: appt.patientId, visits: [...(cur?.visits ?? []), { id: genId(), date, done, next }] };
  }
  let session: VisitPlan["session"];
  const hasExtra = !!(ex?.implant?.stage || ex?.endo?.stage || ex?.crowns?.stage || ex?.pedo?.work || ex?.ortho?.work);
  if (complete.length === 0 && hasExtra && isPlanProcedure(appt.procedure)) {
    const detail = [ex?.implant?.stage, ex?.implant?.system, ex?.implant?.size, ex?.endo?.stage, ex?.crowns?.stage, ex?.pedo?.work].filter(Boolean).join(" • ");
    session = {
      patientId: appt.patientId,
      date,
      procedure: appt.procedure,
      tooth: appt.teeth?.length ? appt.teeth.join("،") : undefined,
      notes: detail ? `من الموعد: ${detail}` : "من الموعد",
      cost: 0,
    };
  }

  // 3) الدفعة
  let payment: VisitPlan["payment"];
  if (opt.payment && opt.payment.amount > 0) {
    payment = {
      patientId: appt.patientId,
      date,
      amount: opt.payment.amount,
      foreign: opt.payment.foreign,
      note: opt.paymentNote?.trim() || "دفعة عند الزيارة",
      planId: opt.paymentPlanId,
      apptId: appt.id,
    };
  }

  // 4) المراحل التالية المقبولة
  let nextItems: VisitPlan["nextItems"];
  if (opt.accept?.length) {
    const items: Omit<PlanItem, "id" | "done" | "sessionId">[] = [];
    for (const p of opt.accept) {
      const cost = priceForProcedure(p.step.label, state.priceList, state.usdRate);
      if (p.teeth.length) for (const t of p.teeth) items.push({ procedure: p.step.label, tooth: t, teeth: [t], cost, dueOn: p.step.dueOn, flow: p.step.flow });
      else items.push({ procedure: p.step.label, cost, dueOn: p.step.dueOn, flow: p.step.flow });
    }
    nextItems = { patientId: appt.patientId, items };
  }

  return {
    date,
    complete,
    ortho,
    session,
    payment,
    nextItems,
    apptPatch: { status: "done", visitDone: true },
    result: { completed: complete.length, payment: payment?.amount ?? 0, nextAdded: nextItems?.items.length ?? 0 },
  };
}
