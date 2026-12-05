/** حالة الوضع الليلي على مستوى الوحدة (بلا اعتماديات): تقرؤها ألوان Clr أثناء الرسم */
let dark = false;
export const isDark = () => dark;
export const setDark = (v: boolean) => {
  dark = v;
};
