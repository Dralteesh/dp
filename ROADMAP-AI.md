# خارطة التطوير (للذكاء الاصطناعي والمطوّرين)

اقرأ `AGENTS.md` و`ARCHITECTURE.md` أولًا. نفّذ بندًا واحدًا في كل دفعة، وحدّث «الحالة» هنا بعد الإنجاز، وسلّم zip باسم يبدأ بـ `dp-main`.

**قاعدة عامة:** لا تغيّر شكل التطبيق في بنود 1 و2 و3. أي تغيير في سلوك البيانات (مزامنة، تشفير، ترحيل) يسبقه اختبار يثبت عدم فقد بيانات.

**ملاحظة بيئية:** `tsconfig.json` يرث من `expo/tsconfig.base`، فلا يعمل `tsc` ولا مسار `@/` في `tsx` إلا بعد `npm install`. للتجربة بدونه استعمل tsconfig مؤقتًا فيه `paths` فقط: `tsx --tsconfig /tmp/tsconfig.test.json scripts/test-xxx.ts`.

| # | المحور | الحالة |
|---|--------|--------|
| 1 | الاستقرار والجودة | جزئي (انظر أدناه) |
| 2 | تقسيم الملفات الكبيرة | جزئي (weather وonboarding وpatient/[id] وnotifications و(tabs)/clinic وclinic/plan وclinic/appointment-form و(tabs)/alarms وprayer/screens/PrayerScreenScenic وalarm/ChallengeView وprayer/WeatherSky وauth/AuthForm وlib/smartParse أُنجزت) |
| 3 | الأداء | تدقيق ساكن + خط أساس (القياس على جهاز بانتظارك) |
| 4 | المزامنة والحسابات | شبه مكتمل (بنود 1–6 أُنجزت) |
| 5 | ميزات جديدة | بانتظار طلب المستخدم |
| 6 | الأمان | لم يبدأ |

---

## 1) الاستقرار والجودة

**أُنجز:**
- `scripts/test-sync-backup.ts`: اختبارات لـ `syncMerge` (دمج ثلاثي) و`backupFormat` (ذهاب وإياب، نسخ قديمة، ملفات فاسدة) و`authErrors`. مربوط بـ CI وبـ `npm test`.
- `clinicOrg.ts`: إزالة `as any[]` بأنواع صفوف RPC (`MemberRow`, `AuditDbRow`).
- `scripts/test-conflicts.ts`: 49 فحصًا لـ`conflicts` (`findClashes`, `eventClashes`, `eventDates`, `doubleBookings`, `itemInterval`, `summarizeClashes`) ودوال `dates` (عبور الشهر والسنة والكبيسة، منتصف الليل، مناوبات 24 و48 ساعة، الملغى والمؤجل ولم يحضر). نجحت تحت `TZ` = UTC وNew_York وBerlin وBaghdad وAuckland (التوقيت الصيفي). مربوط بـ CI وبـ `npm test`.
- `scripts/test-permissions.ts`: يستخرج `private.clinic_can` من أحدث ترحيل SQL ويقارنها بـ`canAccess` في 216 خلية (دور × جدول × قراءة/كتابة) + قواعد ثابتة (المساعد لا يكتب، السكرتارية لا ترى السجل الطبي، `@analytics`). يفشل إن اختلفت الواجهة عن الخادم. مربوط بـ CI وبـ `npm test`.
- الاختبارات القائمة كلها تنجح (finance, clinic, visit, sync-backup, conflicts, permissions).

**أُنجز (2026-12-10، بعد `npm install --no-package-lock`):** شُغّل `tsc` الكامل لأول مرة: 53 خطأ ← 10. أُصلحت كلها دون تغيير سلوك: `cloudSync.ts` (32: أنواع `singletonSlice`، وإزالة `as any` من `listSlice(...)` فاشتغل الاستنتاج)، `DateField` غير القابل للمسح (4 شاشات)، `FardKey`، `toast "ok"`←`"success"` (كان نوعًا غير موجود)، `patient-docs`. **ثم أُصلح الباقي (10 ← 0):** `TimeGrid` (`hourFormat` خاصية `CalendarBody` لا المزوّد، وقيمتها الافتراضية نفسها فحُذفت)، الودجتات (`flex` على `TextWidget` و`marginStart` غير مدعومتين في المكتبة فكانتا تُهملان أصلًا؛ حُذفتا بلا أثر وقت التشغيل، **ولن يتمدد النص ولن يظهر الهامش حتى تُعالَج لاحقًا بـ`marginLeft/Right`**)، و`JSX` العام لـ`vendor` عبر `src/types/jsx-global.d.ts` بلا لمس vendor. الآن `npx tsc --noEmit` = 0 أخطاء. **بقي:** تحويل `scripts/check-types.sh` ليفشل عند أي خطأ (قرارك: قد يوقف بناء APK عند اختلاف نسخ الحزم). **تنبيه:** `package-lock.json` غير متزامن مع `package.json` (`npm ci` يفشل: crypto-js وexpo-crypto وغيرها غير موجودة فيه)؛ CI يستعمل `npm install` فلا يظهر.

**المتبقي:**
1. ~~تشغيل `npx tsc --noEmit` وإصلاح الأخطاء كلها~~ **أُنجز**، و`scripts/check-types.sh` يفشل الآن عند أي خطأ (الخطوة في CI ما زالت `continue-on-error`: احذفه حين تخضرّ).
2. ~~`src/lib/cloudSync.ts` (~30 موضع `as any`)~~ **أُنجز (تحقّقتُ 2026-12-11):** لا `as any` في كود التطبيق كله، والسبعة الباقية داخل مكتبة التقويم الجاهزة `src/vendor/calendar-kit` (كود طرف ثالث منسوخ، لا تُعدَّل عمدًا). الوصف القديم: `src/lib/cloudSync.ts` (~30 موضع `as any`): نمط `listSlice("t", useX as any, "key" as any)`. الحل: جعل `listSlice` عامًّا بنوع المتجر (`StoreApi<S>`) و`key: keyof S` دون تحويلات، وإن تعذّر فنوع واحد مشترك `StoreLike` يُعرَّف مرة واحدة. تحقق بـ tsc ثم بتشغيل التطبيق ومزامنة جدولين على الأقل.
3. ~~`as any` في فك AES~~ **أُنجز كله (لا `as any` في `countdown/backup.ts` أيضًا).** التفصيل القديم: **أُزيل من `cryptoText.ts` و`vault.ts`** (النسخ المجمّدة ما زالت تُفتح)؛ **المتبقي** `countdown/backup.ts` (نفس التعبير حرفيًا). كان البديل المطبوع `CryptoJS.lib.CipherParams.create({ ciphertext })`. **أُنجز الاختبار** `scripts/test-countdown-backup.ts` (ذهاب وإياب، رفض التعديل/الكلمة الخاطئة، ملف مجمّد مولَّد بـ node:crypto، `applyDecrypted`؛ بوحدات expo وهمية) ومربوط بـ CI وبـ `npm test`. **الخطوة التالية:** بعد أن ينجح في CI، أزل `as any` (استبدله بـ `CipherParams.create`) وأعد التشغيل؛ لم يُشغَّل الاختبار بعد (لا `crypto-js` في بيئة الكتابة).
4. ~~`rows.push(...(data as any))` في `cloudSync.ts`~~ **أُنجز:** صار `rows: PullRow[]` و`(data ?? []) as PullRow[]` (النوع من `syncPlan.ts`). لم يُشغَّل `tsc` ولا الجهاز.
5. ~~اختبارات ناقصة~~ **أُنجزت كلها:** `scripts/test-slot-closed.ts` (28 فحصًا لـ`autoSlot` و`closedDays` بمحاكاة `useSettings`/`Alert`، تحت 4 نطاقات زمنية)، و`scripts/test-visit-stores.ts` (`completeVisit` على متاجر zustand الحقيقية بتخزين في الذاكرة: الرصيد والجلسات والدفعات والمراحل). كشف الثاني ثغرة: إنهاء زيارة منتهية مرة ثانية (ضغطة مزدوجة على «تأكيد») كان يكرّر الدفعة والجلسة والمراحل؛ أُضيف حارس `visitDone` في `planVisit` (يعيد null فتكون النتيجة صفرية) وفحص في `test-visit.ts`.
6. `src/lib/countdown/entitlements.ts`: `TODO(RevenueCat)` ما زال مفتوحًا.

**معيار الإنجاز:** `npm run typecheck` بلا أخطاء، و`npm test` أخضر، و`npx expo export --platform android` ينجح.

---

## 2) تقسيم الملفات الكبيرة (بلا تغيير سلوك)

**أُنجز:** `src/app/(tabs)/weather.tsx` (892 ← 260 سطرًا). الشاشة تحمل الحالة فقط، والعرض في `src/components/weather/`: `NowPage` (الصفحة 1: `HeroCard` + `HourPanel` + `AlertBanners`، وكانت مكرّرة نصًّا للوضعين الأفقي والعمودي فصارت مرة واحدة)، `WeekPage` (3)، `DetailsPage` (4)، `WeatherHeader`، `OptionsSheet`، `CitiesSheet`، `TempDial`، و`weatherBits.tsx` (`stat`/`tile`/`roundBtn`)، و`weatherUtils.ts` (`skyOf`, `isDayAt`, `DARK`...). الصفحة 2 بقيت `PurpleToday` كما هي. لم تُفحص بصريًا على جهاز: افتح الطقس أفقيًا وعموديًا وقارن قبل الدمج النهائي.

**أُنجز أيضًا:** `src/app/onboarding.tsx` (787 ← 411). الخطوات الثماني في `src/components/onboarding/` (`AccountStep`, `JoinStep`, `MeStep`, `ClinicStep`, `WorkStep`, `PrayerStep`, `UiStep`, `AppStep` + `Dots` + `constants.ts`) عرض صِرف بخصائص؛ ومنطق ربط الجهاز والدخول والموقع والقفل في `src/lib/onboardingActions.ts`. الشاشة تحمل الحالة والانتقالات فقط. فُحصت الصياغة وحلّ الاستيرادات فقط، لم يُشغَّل `tsc` ولا جُرّب على جهاز: مرّ بمسار الحساب والانضمام بدعوة والخطوات كلها قبل الدمج.

**أُنجز أيضًا:** `src/app/clinic/patient/[id].tsx` (780 ← 264). الأقسام في `src/components/clinic/patient/`: `OverviewSection`, `TeethSection`, `SessionsSection`, `PaymentsSection` (كل قسم يقرأ متاجره ويحمل كشف الحساب/مشاركة الوصفة الخاصة به)، و`SessionSheet` و`PaymentSheet` (تملكان حالة النموذج وحفظه)، و`AddFileSheet`، و`types.ts`. الشاشة تحمل الأقسام والصلاحيات والقيم المشتقة. تعبئة رقم السن من لوحة السن إلى نافذة الجلسة صارت بمفتاح `prefill.n`. فُحصت الصياغة وحلّ الاستيرادات فقط: جرّب الأقسام الأربعة وتسجيل جلسة بدفعة وبسن من لوحة السن قبل الدمج.

**أُنجز أيضًا:** `src/lib/notifications.ts` (747) صار مجلد `src/lib/notifications/` بواجهة `index.ts` نفسها (كل الاستيرادات `@/lib/notifications` تعمل دون تعديل): `core` (القنوات والثوابت والجدولة والإلغاء والميزانية وطابور واحد)، `setup`، `prayerItems`، `clinicWeekly`، `sync` (`syncNotifications` و`refreshPrayerSchedule`)، `response`، `testNotifications`. الأسطر منقولة حرفيًا (تحقّقت بمقارنة سطر بسطر مع الأصل). لم يُشغَّل `tsc` ولا جُرّب على جهاز: بعد الدمج جرّب إشعار الأذان وزري «صليت/ذكّرني» وإشعارًا تجريبيًا وموعدًا قريبًا.

**أُنجز أيضًا:** `src/app/(tabs)/clinic.tsx` (619 ← 229). التبويبات الثلاثة في `src/components/clinic/hub/`: `DayTab` (جدول اليوم والتعارضات وأزرار الحالة والتذكير والتأجيل)، `PatientsTab` (البحث والتصفية والصفوف)، `MoneyTab` (الذمم وخطط العلاج وآخر الدفعات)، و`NextApptCard` و`SummaryRow`، و`usePatientList` (حالة البحث والتصفية والعرض التدريجي؛ تبقى في الشاشة فلا تضيع عند تبديل التبويب). الشاشة تحمل الحالة والصلاحيات والقيم المشتقة والنوافذ فقط. فُحصت الصياغة والأسماء غير المعرَّفة بمُصرِّف TypeScript، ووُجد كل سطر أصلي (عدا المعاد تسميته عمدًا)؛ لم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب التبويبات الثلاثة، البحث ثم تبديل التبويب والعودة، «وصل/تم/لم يحضر/تأجيل/واتساب»، وتسجيل دفعة من صف الذمة.

**أُنجز أيضًا:** `src/app/clinic/plan.tsx` (606 ← 131). في `src/components/clinic/plan/`: `PlanSummaryCard` (حساب المريض وكشف PDF وتذكير واتساب)، `PlanCard` و`PlanItemRow`، ونوافذ تملك كل منها حالة نموذجها وتعيدها عند الفتح: `NewPlanSheet`, `ItemSheet`, `DoneSheet`, `PlanPaySheet`, `PackageSheet`, `DiscountSheet`, `ExpenseSheet`, `CostEditSheet`، و`notify.ts` و`types.ts`. الشاشة تحمل أي نافذة مفتوحة وعلى أي خطة، وبند «المزيد» المفتوح (واحد في كل مرة كما كان). حُذف `removePayment` غير المستعمل. فُحصت الصياغة والأسماء غير المعرَّفة والاستيرادات غير المستعملة بمُصرِّف TypeScript، ولم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب خطة جديدة ثم إضافة بند بأسنان، إنجاز بند والتراجع عنه، دفعة لخطة، خصم، مصروف، حزمة، تعديل تكلفة بند، وكشف الحساب.

**أُنجز أيضًا:** `src/app/clinic/appointment-form.tsx` (567 ← 359). في `src/components/clinic/appt/`: `PatientCard`, `PatientPickSheet` (بحث المريض يملك حالته)، `ProcedureSection`, `WhenSection`, `NotesSection`, `AdvanceSection`, `SaveBar`، و`useApptDraftSync` (حفظ المسودة واستعادتها)، و`planItems.ts` (`resolvePlanItems` لبنود الخطة المرتبطة بالموعد و`addAdvancePayment` للدفعة المقدّمة)، و`warnings.ts` (`apptWarnings`: تعارض الوقت والمخبر). الشاشة تحمل الحالة وتسلسل الحفظ (`doSave`/`save`/قائمة الانتظار/الحذف). فُحصت الصياغة والأسماء غير المعرَّفة والاستيرادات غير المستعملة بمُصرِّف TypeScript ولم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب موعدًا جديدًا بسن وبند خطة جديد، موعدًا من «يحتاجون موعدًا» (`planItemIds`)، دفعة مقدّمة بالدولار، استعادة المسودة وتجاهلها، تحذير التعارض والمخبر، التعديل والحذف، «للانتظار» و«للتقويم».

**أُنجز أيضًا:** `src/app/(tabs)/alarms.tsx` (550 ← 142). في `src/components/alarm/list/`: `AlarmsHeader` (بطاقات التنبيه وشريط الأسبوع والمنبّه القادم)، `WeekStrip` (مع `DayCircle`)، `NextWakeupCard` (مع `OptionTile`)، `AlarmRow` (مع `Tag`)، `BigTime`, `SectionTitle`, `FadeBottom`، و`theme.ts` (الألوان) و`styles.ts` و`alarmText.ts` (`describe`, `timeParts`, `nextOnceDate`). الشاشة تحمل الحالة والحسابات (الأسبوع والعدّادات والأقرب) والـFlatList. فُحصت الصياغة والأسماء غير المعرَّفة والاستيرادات غير المستعملة بمُصرِّف TypeScript ولم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: افتح المنبّهات عموديًا وأفقيًا، اضغط يومًا في الشريط ثم مطوّلًا، شغّل منبّهًا مرة واحدة وأطفئه، وجرّب «تجربة منبّه بعد دقيقة».

**أُنجز أيضًا:** `src/components/prayer/screens/PrayerScreenScenic.tsx` (586 ← 196). في `src/components/prayer/scenic/`: `SceneLayers` (السماء والنجوم والشمس/القمر والغيوم والجبال والطقس)، `ScenicHeader` (الأزرار والعنوان وبطاقة العدّاد)، `WeatherBadge`، `PrayerPanel` (ترويسة اليوم والقائمة والتذييل ويملك التمرير لأقرب صلاة)، `PrayerRow`، `LiveBits` (`LiveCountdown`, `LiveBar`, `Toggle`)، و`constants.ts`. الأسطر منقولة حرفيًا. الشاشة تحمل الحالة وحسابات المشهد والتخطيط (أفقي/عمودي). فُحصت الصياغة والاستيرادات غير المستعملة فقط، ولم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: افتح الصلاة ليلًا ونهارًا، أفقيًا وعموديًا، غيّر اليوم بالأسهم، علّم «صليت»، بدّل التنبيه، افتح الطقس من السماء والشارة، وافتح الأدوات بالضغط المطوّل.

**أُنجز أيضًا:** `src/components/alarm/ChallengeView.tsx` (521 ← 23). كل تحدٍّ في ملف داخل `src/components/alarm/challenges/` (`MathChallenge`, `HoldChallenge`, `PhraseChallenge`, `MemoryChallenge`, `ShakeChallenge`, `StepsChallenge`, `LocationChallenge`, `CameraKind`) والملف الأصلي موزّع فقط بنفس الواجهة `ChallengeView`. الأسطر منقولة حرفيًا (تحقّقت بمقارنة سطر بسطر) عدا الاستيرادات ومسار `require` للكاميرا. لم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب كل أنواع التحدّي من معاينة المنبّه ومن شاشة الرنين.

**أُنجز أيضًا:** `src/components/prayer/WeatherSky.tsx` (516 ← 60) و`src/components/auth/AuthForm.tsx` (485 ← 260).
- `WeatherSky.tsx` صار واجهة (`WeatherBehind`, `WeatherFront`, `SkyLayerProps` بنفس الأسماء) والتنفيذ في `src/components/prayer/sky/`: `shared.ts` (الثوابت والمولّد العشوائي)، `Clouds`, `Birds`, `Precip` (المطر والثلج)، `FogFlash` (الضباب والبرق).
- `AuthForm.tsx`: الحالة والإجراءات في `useAuthFlow.ts`، والحقل `AuthInput.tsx`، وقوة كلمة المرور `passwordStrength.ts`. الأسطر منقولة حرفيًا (تحقّقت بمقارنة سطر بسطر). لم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب الصلاة بكل حالات الطقس، والدخول والبصمة وإنشاء الحساب بخطوتيه.

**أُنجز أيضًا:** `src/lib/smartParse.ts` (503) صار مجلد `src/lib/smartParse/` بواجهة `index.ts` نفسها (`parseSmart`, `matchPatient`, `smartKindLabel`, `normAr`, والنوعان `SmartKind`/`SmartIntent`؛ كل الاستيرادات `@/lib/smartParse` تعمل دون تعديل): `types`, `text` (التطبيع والأدوات)، `tables` (الأيام والشهور والإجراءات والكلمات الموقوفة)، `time`, `date`. الأسطر منقولة حرفيًا، وشغّلت النسختين القديمة والجديدة على 10 جمل فتطابقت النتائج. لم يُشغَّل `tsc` الكامل ولا جُرّب على جهاز: جرّب الإدخال الذكي (موعد، منبّه، مهمة، ملاحظة، حدث).

الملفات المتبقية: `types/index.ts` (573، أنواع فقط، لا يلزم تقسيمه).

**الطريقة:** لكل ملف: استخراج الأقسام البصرية إلى مكوّنات في مجلد مجاور (مثل `src/components/weather/`)، واستخراج المنطق إلى hooks أو دوال نقية في `src/lib` مع اختبار عند الإمكان. اترك الملف الأصلي مجرد تجميع. لا تلمس `src/vendor/calendar-kit`.

**معيار الإنجاز:** لا ملف شاشة فوق ~400 سطر، والواجهة مطابقة بصريًا قبل/بعد، والاختبارات خضراء.

---

## 3) الأداء

**تدقيق ساكن (2026-12-10، بلا جهاز) — خط الأساس:**
- حزمة Hermes لأندرويد (`npx expo export --platform android`): **12.2 MB**، 84 أصلًا. (ملفات `src/data/quran-*.json` في هذا الـzip فارغة تقريبًا؛ القياس الحقيقي أكبر. كلها تُحمَّل بـ`require` كسول داخل `lib/quran.ts`.)
- **المتاجر:** 555 استخدامًا بـselector مقابل 9 فقط للمتجر كاملًا (كلها شاشات إعدادات، ليست مسارًا ساخنًا)، ولا تفكيك للمتجر كاملًا. لا شيء يحتاج إصلاحًا.
- **القوائم:** `PatientsTab` مقسّمة (`slice(0, shown)`) والمالية تقتصر على 8 صفوف؛ `FlatList` في المرضى (planner) والمنبهات والعدّادات والقرآن. 35 ملفًا فيها `ScrollView` + `map` لكنها قصيرة أو مقسّمة.
- **الثقيل كسول أصلًا:** `xlsx` (`require` داخل الدالة)، `expo-location` (`import()` ديناميكي).
- **الخلاصة:** لا تحسين مجدٍ بلا قياس على جهاز. **المطلوب منك:** زمن الإقلاع (splash ← أول شاشة) وسلاسة التمرير في قائمة مرضى كبيرة (500+) على جهازك؛ ثم نقرر هل يلزم `FlashList` أو تقليل `shown`.

- قوائم المرضى والمواعيد: بعضها داخل `ScrollView` فلا يمكن `FlatList` مباشرة. الخيار: `FlashList` مع `ListHeaderComponent` بدل `ScrollView` خارجي، ثم قياس الفرق.
- قياس زمن الإقلاع (splash إلى أول شاشة) على جهاز متوسط، وتأجيل ما لا يلزم عند الإقلاع (خرائط، قرآن، بيانات pdf.js).
- منع إعادة الرسم: `useStore(selector)` بدل أخذ المتجر كاملًا، وتثبيت المراجع (`useMemo`/`React.memo`) في الصفوف الثقيلة.
- التقويم (`vendor/calendar-kit`): تجنّب إعادة حساب الأحداث عند كل سحب.
- لا تحسّن قبل القياس: أضف ملاحظة قبل/بعد في `CHANGES-AR.md`.

**معيار الإنجاز:** أرقام قياس مسجّلة، وتحسّن واضح بلا تغيير سلوك.

---

## 4) المزامنة والحسابات (Supabase)

الوضع الحالي: «محليًا أولًا»، لكل جدول `data jsonb + deleted + updated_at`، دمج ثلاثي حقلًا بحقل (`syncMerge.ts`)، المحلي يفوز عند تعارض نفس الحقل. الملفات: `lib/cloudSync.ts`, `lib/syncMerge.ts`, `lib/clinicOrg.ts`, `supabase/`.

مقترحات:
1. ~~واجهة تعارضات الدمج~~ **أُنجزت:** `/sync-conflicts` و`syncConflictLog.ts` و`useSyncConflicts` و`scripts/test-conflict-log.ts`. **أُنجزت أيضًا حالة «حذف مقابل تعديل»** (`DELETE_FIELD` و`SyncConflict.kind` و`resolutionPlan` في `syncConflictLog.ts`، وكشفها في `planPull`، وصف مخصّص في `/sync-conflicts`): نتيجة الدمج **لم تتغيّر** (التعديل يغلب الحذف إن حذفه الآخر، والحذف يُرفع إن حذفته أنت)، لكنها تُسجَّل ويستطيع المستخدم عكسها: «احذفه» أو «استرجعه» (من نسخة الآخر المحفوظة). 21 فحصًا في `scripts/test-conflict-log.ts` (7أ–7ز). **لم يُجرَّب على جهاز.** **ملاحظة سلوكية قائمة:** حذفك المحلي غير المرفوع يغلب تعديل الآخر المرفوع، بينما تعديلك يغلب حذفه؛ التسجيل الجديد يكشف الأول بدل أن يضيع بصمت.
2. ~~مؤشر حالة المزامنة~~ **أُنجز:** آخر نجاح وأخطاء وعدد المعلّق (`countPending`) في «الحساب والأمان».
3. ~~إعادة محاولة تلقائية مع تراجع أسّي~~ **أُنجزت** في `sendRows` (3 إعادات: 0.5/1/2 ثانية، سقف 8، للأخطاء العابرة فقط). (~~اختبار الانقطاع في منتصف الرفع~~ **أُنجز:** `sendRows` في `lib/syncPlan.ts` و`scripts/test-push-interrupt.ts`، 23 فحصًا.)
4. ~~اختبارات سيناريو جهازين~~ **أُنجز:** `lib/syncPlan.ts` (`planPull`/`planPush` استُخرجتا حرفيًا من `cloudSync.pull/push`) و`scripts/test-two-devices.ts` (خادم وهمي: جهاز جديد، تعديل حقلين، نفس الحقل، حذف مقابل تعديل بالاتجاهين، نفس `id` جديد، عدم إحياء المحذوف، حقل محلي فقط، و3 أجهزة × 40 عملية عشوائية تتقارب). مربوط بـ CI وبـ `npm test`. 
5. ~~ترحيل مخطط (migrations) موثّق في `supabase/` مع نسخة احتياطية قبل أي ترحيل~~ **أُنجز:** `supabase/README-AR.md` (فهرس + قائمة النسخ والتراجع) و`scripts/test-migrations.ts`.
6. ~~الحقول المحلية فقط (`signature`) خارج الرفع~~ **أُنجز:** `lib/listSlice.ts` (استُخرجت من `cloudSync.ts` بلا تغيير) و`scripts/test-local-only.ts` (رفع بلا توقيع، دمج يحفظ المحلي، إهمال توقيع السحابة، حذف/إضافة). مربوط بـ CI وبـ `npm test`.

**معيار الإنجاز:** اختبارات السيناريوهات أعلاه خضراء، ولا فقد بيانات في تجربة جهازين حقيقية.

---

## 5) ميزات جديدة

لا تبدأ بشيء هنا دون طلب صريح من المستخدم. **قدّم اقتراحًا مكتوبًا أولًا ولا تنفّذ قبل موافقته** (قراره السابق: «لا تقرر شيئًا بنفسك» في دفعات العيادة). مصادر أفكار: `ARCHITECTURE-CLINIC.md`, `CHARACTER-AR.md`, `COUNTDOWNS-AR.md`, `MULTIUSER-AR.md`.



**أُنجز (بموافقة المستخدم):** قوالب رسائل واتساب (`waTemplates.ts`، `/wa-templates`) وتقوية تحذير الحساسية بالوصفة (`drugAllergyConflicts`). المرشّح التالي (لم يُوافَق): معرض صور المريض (قبل/بعد والأشعة) مشفّرًا على الجهاز.
---

## 6) الأمان (بيانات المرضى)

الوضع الحالي: بيانات العيادة عبر `secureStorage` فقط (`scripts/check-storage.sh` يحرسه)، تشفير نصوص في `cryptoText.ts` و`vault.ts`، بصمة اختيارية (`quickLogin.ts`)، أدوار في `permissions.ts`.

مقترحات:
1. ~~قفل التطبيق (بصمة/PIN) عند الخروج للخلفية لمدة قابلة للضبط~~ **أُنجز:** `LockGate` + `lib/lockPolicy.ts` (فورًا/30ث/دقيقة/5/15) و`scripts/test-lock-policy.ts`.
2. مراجعة تغطية `permissions.ts`: ~~جدول (دور × جدول × عملية) مع اختبار~~ **أُنجز** (`test-permissions.ts`)، و**حارس الشاشات** `scripts/test-screen-guards.ts` (كل شاشة عيادة مغلّفة أو مستثناة عمدًا).
3. سياسات RLS: ~~مراجعتها جدولًا جدولًا~~ **روجعت على القاعدة الحية (Alteesh، 2026-12-10):** 25 جدول عيادة كلها RLS مفعّل، وكل سياسة SELECT/INSERT/UPDATE/DELETE تمرّ عبر `private.clinic_can(clinic_id, الجدول, كتابة؟)`؛ `clinic_audit` و`clinic_invites` للمالك فقط (SELECT)، و`clinic_members` للأعضاء (SELECT) وتُعدَّل عبر RPC فقط، ولا صلاحيات ولا سياسات لـ `anon`. قوائم الجداول في `clinic_can` الحية مطابقة لترحيل 0017. **المتبقي:** اختبار آلي يجرّب الوصول بدور غير مصرّح على القاعدة (يحتاج مفاتيح/مستخدمين تجريبيين، لا يُشغَّل في CI الحالي).
4. ~~منع لقطات الشاشة~~ **أُنجز:** `components/ScreenGuard.tsx` (`expo-screen-capture`) يفعّل FLAG_SECURE في مسارات `/clinic*` و`/income`، ومفتاح إيقافه في «الأمان» (`secureScreens`، الافتراضي مفعّل). إشعارات العيادة (موعد/ذمة) على قناة `clinic_private` مخفية على القفل (`hideClinicOnLock`، الافتراضي مفعّل).
5. سجل التدقيق: ~~التأكد من تغطيته~~ **روجع (2026-12-10):** 21 جدول بيانات لكل منها trigger تدقيق؛ `clinic_audit` له سياسة SELECT للمالك فقط بلا INSERT/UPDATE/DELETE فلا يُحذف ولا يُزوَّر من الواجهة. **كان غير مُدقَّق:** `clinic_settings` و`clinic_members`/`clinic_invites`. كُتب لها ترحيل `0020_audit_settings_members_invites.sql` (مشغّلات تدقيق؛ الإعدادات بلا محتوى، والدعوة بأول 3 خانات من الرمز) وفُحص تجريبيًا على القاعدة داخل عملية تُلغى (ظهر سجل للدعوة وللإعدادات). **طُبّق على القاعدة الحية (Alteesh، 2026-12-10)** وفُحصت المشغّلات الثلاثة ودالة `audit_membership`: موجودة ومفعّلة. التسميات العربية للسجل أُضيفت في `clinicOrg.ts`.
6. تدوير مفاتيح التشفير وصيغة نسخ احتياطية مشفّرة مع رقم إصدار (`BACKUP_VERSION`) وترحيل بين الإصدارات. **أُنجز منه:** حارس التغطية `scripts/test-backup-coverage.ts`، وسجلات النوم صارت ضمن النسخة (حقل `data.sleep` اختياري). **أُنجز أيضًا:** `scripts/test-crypto.ts` (60 فحصًا: ذهاب وإياب لـ`vault` و`cryptoText` بنصوص عربية/إيموجي/حدود الكتلة، رفض كلمة/مفتاح خاطئ وأي تعديل في ct/iv/salt/mac/iter، نسختان **مجمّدتان** قديمتان تُفتحان وتطابقان الإنتاج حرفيًا، وتحقق مستقل بـ`node:crypto`). مربوط بـ CI وبـ `npm test`. **أُنجز أيضًا:** آلية ترحيل الإصدارات في `backupFormat.ts` (`MIGRATIONS` فارغ الآن + `migrateBackup`؛ إصدار <1 أو كسري يُرفض) واختبارها في `test-sync-backup.ts`. **المتبقي:** تدوير المفاتيح (تغيير كلمة مرور النسخة/رفع التكرارات).

**معيار الإنجاز:** مصفوفة الصلاحيات مختبَرة، وRLS مختبَرة، ولا بيانات حساسة خارج التخزين المشفّر.


## صور المريض (أُنجز، مرحلة 1)
- ~~معرض صور في ملف المريض مرتبط بالجلسة اختياريًا مع مقارنة قبل/بعد~~ **أُنجز:** `PhotosSection` + `lib/photoModel.ts` + `lib/patientPhotos.ts`.
- ~~نسخة احتياطية مستقلة للصور~~ **أُنجز:** `lib/photoBackup.ts` + «الأمان» ← «نسخة الصور».
- **التالي (اختياري):** تكبير بالقرص، مشاركة صورة مفردة (بتأكيد)، نسخ صور دوري بتذكير، تقليل حجم الصورة حسب النوع (أشعة بدقة أعلى).
