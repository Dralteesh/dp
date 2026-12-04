import { create } from "zustand";
import { persist } from "zustand/middleware";
import { storage } from "@/lib/storage";

export type Recent = { href: string; title: string; icon: string };
const MAX = 6;

type State = {
  items: Recent[];
  push: (r: Recent) => void;
  clear: () => void;
};

/** آخر الوجهات التي فتحها المستخدم (من البحث أو قائمة الأدوات) لاختصار الوصول */
export const useRecents = create<State>()(
  persist(
    (set) => ({
      items: [],
      push: (r) => set((s) => ({ items: [r, ...s.items.filter((x) => x.href !== r.href)].slice(0, MAX) })),
      clear: () => set({ items: [] }),
    }),
    { name: "dp.recents.v1", storage },
  ),
);
