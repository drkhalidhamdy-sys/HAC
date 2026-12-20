import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'سياسة الخصوصية | Privacy Policy — المركز الطبي المتكامل ERP',
  description:
    'سياسة الخصوصية وحماية البيانات الخاصة بتطبيق المركز الطبي المتكامل ERP لمتجر Google Play.',
};

export default async function PrivacyPolicyPage() {
  let centerName = 'المركز الطبي المتكامل ERP';
  let centerPhone = '';
  let centerAddress = '';

  try {
    const [row] = await db
      .select({
        centerName: centerSettings.centerName,
        phone: centerSettings.phone,
        address: centerSettings.address,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    if (row?.centerName) centerName = row.centerName;
    if (row?.phone) centerPhone = row.phone;
    if (row?.address) centerAddress = row.address;
  } catch {
    // fallback defaults when DB is unavailable
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#f8fafc] py-10 px-4 sm:px-6 text-slate-800"
    >
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 space-y-8">
        <header className="border-b border-slate-100 pb-6 space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
            سياسة الخصوصية وحماية البيانات
          </h1>
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700">{centerName}</span>
            <span aria-hidden="true">·</span>
            <span>آخر تحديث: 2026</span>
          </div>
        </header>

        <section className="space-y-2.5 text-sm leading-7 text-slate-700">
          <h2 className="text-base font-black text-slate-900">
            1. نطاق التطبيق والغرض منه
          </h2>
          <p>
            تطبيق <strong>{centerName}</strong> مخصص لإدارة العمليات الداخلية للمركز الطبي
            بما يشمل المواعيد، سجلات المرضى، العيادات، الحسابات، المخزن، والموارد البشرية،
            ويقتصر استخدامه على الموظفين والأطباء والإدارة المصرح لهم فقط.
          </p>
        </section>

        <section className="space-y-2.5 text-sm leading-7 text-slate-700">
          <h2 className="text-base font-black text-slate-900">
            2. البيانات التي يتم جمعها واستخدامها
          </h2>
          <ul className="list-disc pr-5 space-y-1.5">
            <li>بيانات حساب المستخدم (الاسم، البريد الإلكتروني، الدور الوظيفي، والصلاحيات) للتحقق من الهوية وإدارة الوصول.</li>
            <li>بيانات التشغيل الطبي والإداري التي يدخلها طاقم المركز ضمن مهام عملهم اليومية (المواعيد، الفواتير، المهام، والتقارير).</li>
            <li>في حال تفعيل ربط <strong>Google Tasks</strong> طوعياً من قبل المستخدم، يتم الوصول إلى قوائم المهام الخاصة به فقط لإدارة ومزامنة مهامه بعد موافقته الصريحة.</li>
          </ul>
        </section>

        <section className="space-y-2.5 text-sm leading-7 text-slate-700">
          <h2 className="text-base font-black text-slate-900">
            3. حماية البيانات وعدم مشاركتها
          </h2>
          <p>
            تُحفظ جميع البيانات في قاعدة بيانات محمية ومشفرة أثناء النقل عبر بروتوكول HTTPS،
            ولا يتم بيع أو مشاركة بيانات المستخدمين أو المرضى مع أي طرف ثالث لأغراض إعلانية أو
            تسويقية. كما يلتزم النظام بصلاحيات وصول دقيقة لكل مستخدم وسجل تدقيق للعمليات الحساسة.
          </p>
        </section>

        <section className="space-y-2.5 text-sm leading-7 text-slate-700">
          <h2 className="text-base font-black text-slate-900">
            4. الاحتفاظ بالبيانات وحذف الحساب
          </h2>
          <p>
            يمكن لإدارة المركز تعديل أو تعطيل أو حذف حسابات المستخدمين وفق اللوائح الداخلية
            للمنشأة. ولطلبات حذف الحساب أو الاستفسارات المتعلقة بالخصوصية، يرجى التواصل مع
            إدارة المركز مباشرة عبر بيانات التواصل الموضحة أدناه.
          </p>
        </section>

        <section className="space-y-2.5 text-sm leading-7 text-slate-700 border-t border-slate-100 pt-6">
          <h2 className="text-base font-black text-slate-900">5. التواصل معنا</h2>
          <div className="space-y-1 text-xs sm:text-sm">
            <div>
              <strong>الجهة المسؤولة:</strong> {centerName}
            </div>
            {centerPhone && (
              <div>
                <strong>الهاتف:</strong> <span dir="ltr">{centerPhone}</span>
              </div>
            )}
            {centerAddress && (
              <div>
                <strong>العنوان:</strong> {centerAddress}
              </div>
            )}
          </div>
        </section>

        <section
          dir="ltr"
          className="border-t border-slate-200 pt-6 space-y-2 text-xs leading-6 text-slate-600"
        >
          <h2 className="text-sm font-black text-slate-900">
            Privacy Policy Summary (English)
          </h2>
          <p>
            <strong>{centerName}</strong> is an internal medical center management
            application restricted to authorized staff, doctors, and administrators.
            Authentication data and operational records are encrypted in transit (HTTPS)
            and used solely to deliver clinic management functionality. If a user
            optionally connects Google Tasks, task data is accessed only with explicit
            user consent to synchronize workspace tasks. We do not sell or share user or
            patient data with third parties for advertising. For account or data deletion
            requests, please contact the medical center administration.
          </p>
        </section>
      </div>
    </main>
  );
}
