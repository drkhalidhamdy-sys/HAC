import Navbar from "@/components/Navbar";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row" dir="rtl">
      <Navbar />
      <main className="flex-1  min-h-screen w-full flex-1 w-full min-w-0">
        {children}
      </main>
    </div>
  );
}
