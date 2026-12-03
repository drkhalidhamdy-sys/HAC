import "./globals.css";

export const metadata = {
  title: "نظام إدارة المركز الطبي ERP",
  description: "نظام متكامل لإدارة العيادات والمراكز الطبية",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
