import { fetchSmartPricerContext } from "@/lib/ai-context";
import SmartPricerClient from "./SmartPricerClient";

export const dynamic = "force-dynamic";

export default async function SmartPricerPage() {
  let context = {
    centerName: "المركز الطبي المتكامل",
    currency: "ج.م",
    monthlyOverheadEstimate: 0,
    activeSpecialtiesCount: 0,
    services: [] as Awaited<ReturnType<typeof fetchSmartPricerContext>>["services"],
    packages: [] as Awaited<ReturnType<typeof fetchSmartPricerContext>>["packages"],
  };

  try {
    context = await fetchSmartPricerContext();
  } catch (error) {
    console.error("SmartPricerPage load error:", error);
  }

  return <SmartPricerClient initialContext={JSON.parse(JSON.stringify(context))} />;
}
