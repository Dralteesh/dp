import { create } from "zustand";
import { persist } from "zustand/middleware";
import { storage } from "@/lib/storage";

/** إعدادات خاصة بهذا الجهاز فقط (لا تُزامَن مع السحابة): قفل التطبيق وآخر نسخة احتياطية */
type DeviceState = {
  lockEnabled: boolean;
  lastBackupAt?: number;
  /** آخر نسخة صور مستقلة ناجحة (lib/patientPhotos.ts) */
  lastPhotoBackupAt?: number;
  /** وضع الخصوصية: إخفاء الأرقام المالية في الرئيسية والمالية والخطط (لهذا الجهاز فقط) */
  hideMoney?: boolean;
  /** منع لقطات الشاشة في شاشات العيادة والمال (الافتراضي: مفعّل) */
  secureScreens?: boolean;
  /** إخفاء أسماء المرضى والذمم من إشعارات العيادة على شاشة القفل (الافتراضي: مفعّل) */
  hideClinicOnLock?: boolean;
  /** مدة الغياب بالثواني قبل أن يُطلب القفل ثانية (0 = فورًا). الافتراضي 30 */
  lockDelaySec?: number;
  set: (patch: Partial<Pick<DeviceState, "lockEnabled" | "lockDelaySec" | "lastBackupAt" | "lastPhotoBackupAt" | "hideMoney" | "secureScreens" | "hideClinicOnLock">>) => void;
};

export const useDevice = create<DeviceState>()(
  persist(
    (set) => ({
      lockEnabled: false,
      set: (patch) => set(patch),
    }),
    {
      name: "dp.device.v1",
      storage,
      partialize: (s) => ({ lockEnabled: s.lockEnabled, lockDelaySec: s.lockDelaySec, lastBackupAt: s.lastBackupAt, lastPhotoBackupAt: s.lastPhotoBackupAt, hideMoney: s.hideMoney, secureScreens: s.secureScreens, hideClinicOnLock: s.hideClinicOnLock }),
    },
  ),
);
