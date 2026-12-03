import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { supabase } from "@/lib/supabase";

export type ClinicRole = "owner" | "doctor" | "secretary" | "assistant";
export type ClinicInfo = { id: string; name: string; role: ClinicRole; ownerId: string };
export type Member = { uid: string; role: ClinicRole; name: string; email: string | null };

export const ROLE_LABEL: Record<ClinicRole, string> = {
  owner: "المالك",
  doctor: "طبيب",
  secretary: "سكرتارية",
  assistant: "مساعد",
};

// مؤشرات فقط (لا بيانات مرضى): العيادة النشطة، والعيادة التي تخصّها بيانات العيادة المخزّنة على هذا الجهاز
const ACTIVE_KEY = "dp.cloud.clinic.active";
const LOCAL_KEY = "dp.cloud.clinic.local";
const STALE_MS = 60_000;

type OrgState = {
  clinics: ClinicInfo[];
  activeId: string | null;
  loadedAt: number;
  load: (userId: string, force?: boolean) => Promise<void>;
  setActive: (id: string) => Promise<void>;
  active: () => ClinicInfo | null;
  reset: () => void;
};

export const useOrg = create<OrgState>((set, get) => ({
  clinics: [],
  activeId: null,
  loadedAt: 0,
  active: () => get().clinics.find((c) => c.id === get().activeId) ?? null,
  reset: () => set({ clinics: [], activeId: null, loadedAt: 0 }),
  setActive: async (id) => {
    await AsyncStorage.setItem(ACTIVE_KEY, id);
    set({ activeId: id });
  },
  load: async (userId, force = false) => {
    if (!force && get().loadedAt && Date.now() - get().loadedAt < STALE_MS) return;
    const q = () => supabase.from("clinic_members").select("clinic_id, role, clinics(id, name, owner_id)").eq("user_id", userId);
    let { data, error } = await q();
    if (error) throw error;
    // حساب بلا أي عيادة (لم يعمل مشغّل التسجيل): ننشئ عيادته الشخصية
    if (!data?.length) {
      const r = await supabase.rpc("create_clinic", { clinic_name: "العيادة" });
      if (r.error) throw r.error;
      ({ data, error } = await q());
      if (error) throw error;
    }
    const clinics: ClinicInfo[] = (data ?? [])
      .map((m: any) => {
        const c = Array.isArray(m.clinics) ? m.clinics[0] : m.clinics;
        return c ? { id: m.clinic_id as string, name: (c.name as string) || "العيادة", role: m.role as ClinicRole, ownerId: c.owner_id as string } : null;
      })
      .filter(Boolean) as ClinicInfo[];
    const stored = await AsyncStorage.getItem(ACTIVE_KEY);
    const activeId =
      clinics.find((c) => c.id === stored)?.id ?? clinics.find((c) => c.ownerId === userId && c.role === "owner")?.id ?? clinics[0]?.id ?? null;
    set({ clinics, activeId, loadedAt: Date.now() });
    if (activeId && activeId !== stored) await AsyncStorage.setItem(ACTIVE_KEY, activeId);
  },
}));

export const getLocalClinic = () => AsyncStorage.getItem(LOCAL_KEY);
export const clearLocalClinic = () => AsyncStorage.removeItem(LOCAL_KEY);
export const setLocalClinic = (id: string) => AsyncStorage.setItem(LOCAL_KEY, id);

// ── دوال الخادم (RPC) ──
export async function listMembers(clinicId: string): Promise<Member[]> {
  const { data, error } = await supabase.rpc("clinic_member_list", { cid: clinicId });
  if (error) throw error;
  return ((data as any[]) ?? []).map((m) => ({ uid: m.member_uid, role: m.member_role, name: m.display_name || "", email: m.email ?? null }));
}

export async function createInvite(clinicId: string, role: Exclude<ClinicRole, "owner">, days = 7): Promise<string> {
  const { data, error } = await supabase.rpc("create_invite", { cid: clinicId, member_role: role, valid_days: days });
  if (error) throw error;
  return data as string;
}

export async function joinClinic(code: string): Promise<string> {
  const { data, error } = await supabase.rpc("join_clinic", { invite_code: code.trim() });
  if (error) throw error;
  return data as string;
}

export async function removeMember(clinicId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_member", { cid: clinicId, target: userId });
  if (error) throw error;
}

/** رسالة عربية لأخطاء الدوال */
export function orgError(e: any): string {
  const m = String(e?.message ?? e ?? "");
  if (/invalid or expired invite/i.test(m)) return "رمز الدعوة غير صحيح أو منتهٍ أو مستعمل.";
  if (/owner only/i.test(m)) return "هذه العملية للمالك فقط.";
  if (/cannot remove the owner/i.test(m)) return "لا يمكن إزالة مالك العيادة.";
  if (/not a member/i.test(m)) return "لم تعد عضوًا في هذه العيادة.";
  return m || "حدث خطأ غير متوقع";
}
