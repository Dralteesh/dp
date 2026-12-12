import { useMemo } from "react";
import { ToolsSheet, type Tool } from "@/components/ui/ToolsSheet";
import { useRole } from "@/hooks/useRole";
import { PATH_TABLE } from "@/lib/permissions";
import { useSettings } from "@/store/useSettings";

export const CLINIC_TOOLS: Tool[] = [
  { id: "today", label: "اليوم في العيادة", icon: "today", path: "/clinic/today" },
  { id: "followups", label: "المتابعة الدورية والاستدعاء", icon: "logo-whatsapp", path: "/clinic/followups" },
  { id: "drugs", label: "دليل الأدوية", icon: "medkit", path: "/clinic/drugs" },
  { id: "expenses", label: "المصاريف", icon: "wallet", path: "/clinic/expenses" },
  { id: "reports", label: "التقارير", icon: "stats-chart", path: "/clinic/reports" },
  { id: "inventory", label: "المخزون", icon: "cube", path: "/clinic/inventory" },
  { id: "prices", label: "قائمة الأسعار", icon: "pricetags", path: "/clinic/prices" },
  { id: "waitlist", label: "يحتاجون موعدًا", icon: "hourglass", path: "/clinic/waitlist" },
  { id: "sterilization", label: "سجل التعقيم", icon: "flask", path: "/clinic/sterilization" },
  { id: "installments", label: "الأقساط", icon: "calendar", path: "/clinic/installments" },
  { id: "invoices", label: "الفواتير", icon: "receipt", path: "/clinic/invoices" },
  { id: "profit", label: "الربح الشهري", icon: "trending-up", path: "/clinic/profit" },
  { id: "search", label: "بحث شامل", icon: "search", path: "/clinic/search" },
  { id: "dailyclose", label: "الإغلاق اليومي", icon: "checkmark-done", path: "/clinic/daily-close" },
  { id: "linkpay", label: "ربط الدفعات بالخطط", icon: "git-merge", path: "/clinic/link-payments" },
  { id: "linkappt", label: "ربط المواعيد بالخطة", icon: "link", path: "/clinic/link-appts" },
  { id: "templates", label: "قوالب الجلسات والوصفات", icon: "bookmark", path: "/clinic/templates" },
  { id: "insights", label: "إحصاءات", icon: "pie-chart", path: "/clinic/insights" },
  { id: "lab", label: "المخبر", icon: "construct-outline", path: "/clinic/lab" },
  { id: "procedures", label: "تعديل الإجراءات", icon: "construct", path: "/clinic/procedures" },
  { id: "clinicsettings", label: "إعدادات العيادة", icon: "settings", path: "/clinic/settings" },
];
const DEFAULT_IDS = CLINIC_TOOLS.map((t) => t.id);

/** الأدوات المسموحة لدور المستخدم في العيادة النشطة */
export function useAllowedTools(): Tool[] {
  const { can } = useRole();
  return useMemo(() => CLINIC_TOOLS.filter((t) => !PATH_TABLE[t.path] || can(PATH_TABLE[t.path])), [can]);
}

/** أدوات العيادة المحفوظة بترتيب المستخدم (للصف الأفقي في الرئيسية) */
export function useClinicToolList(): Tool[] {
  const saved = useSettings((s) => s.clinicTools);
  const allowed = useAllowedTools();
  return useMemo(() => {
    const known = new Set(allowed.map((t) => t.id));
    const base = saved && Array.isArray(saved) ? saved.filter((i) => known.has(i)) : DEFAULT_IDS;
    return [...new Set(base)].map((id) => allowed.find((t) => t.id === id)!);
  }, [saved, allowed]);
}

/** أدوات العيادة (ضغط مطوّل على تبويب العيادة): قابلة للإضافة والإزالة والترتيب */
export function ClinicToolsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const saved = useSettings((s) => s.clinicTools);
  const update = useSettings((s) => s.update);
  const allowed = useAllowedTools();
  return (
    <ToolsSheet
      visible={visible}
      onClose={onClose}
      title="أدوات العيادة"
      tools={allowed}
      defaultIds={DEFAULT_IDS}
      saved={saved}
      onSave={(ids) => update({ clinicTools: ids })}
    />
  );
}
