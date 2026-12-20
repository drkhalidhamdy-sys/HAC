import { fetchMarketingManagerContext } from "@/lib/ai-context";
import MarketingManagerClient from "./MarketingManagerClient";

export const dynamic = "force-dynamic";

export default async function MarketingManagerPage() {
  let context: Awaited<ReturnType<typeof fetchMarketingManagerContext>> = {
    centerName: "المركز الطبي المتكامل",
    phone: "",
    address: "",
    currency: "ج.م",
    totalPatients: 0,
    newPatients30d: 0,
    activeDoctorsCount: 0,
    activeServicesCount: 0,
    leadSources: [],
    specialties: [],
    activeOffers: [],
    topServices: [],
  };

  try {
    context = await fetchMarketingManagerContext();
  } catch (error) {
    console.error("MarketingManagerPage load error:", error);
  }

  return (
    <MarketingManagerClient initialContext={JSON.parse(JSON.stringify(context))} />
  );
}
