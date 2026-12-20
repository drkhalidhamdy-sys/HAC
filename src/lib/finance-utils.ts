export interface DepreciationResult {
  depreciableAmount: number;
  annualDepreciation: number;
  monthlyDepreciation: number;
  monthsElapsed: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  depreciationPercent: number;
}

export function calculateStraightLineDepreciation(params: {
  purchaseCost: number;
  salvageValue: number;
  usefulLifeYears: number;
  purchaseDate: string | Date;
  status?: string;
  asOfDate?: Date;
}): DepreciationResult {
  const cost = Math.max(0, Number(params.purchaseCost || 0));
  const salvage = Math.min(cost, Math.max(0, Number(params.salvageValue || 0)));
  const years = Math.max(1, Math.round(Number(params.usefulLifeYears || 5)));
  const depreciableAmount = Math.max(0, cost - salvage);
  const annualDepreciation = depreciableAmount / years;
  const monthlyDepreciation = annualDepreciation / 12;

  const purchase = new Date(params.purchaseDate);
  const asOf = params.asOfDate || new Date();

  let monthsElapsed = 0;
  if (!Number.isNaN(purchase.getTime()) && asOf > purchase) {
    monthsElapsed =
      (asOf.getFullYear() - purchase.getFullYear()) * 12 +
      (asOf.getMonth() - purchase.getMonth()) +
      (asOf.getDate() >= purchase.getDate() ? 0 : -1);
    monthsElapsed = Math.max(0, monthsElapsed);
  }

  const totalMonths = years * 12;
  const effectiveMonths =
    params.status === 'FULLY_DEPRECIATED'
      ? totalMonths
      : Math.min(totalMonths, monthsElapsed);

  const accumulatedDepreciation =
    params.status === 'DISPOSED'
      ? depreciableAmount
      : Math.min(depreciableAmount, monthlyDepreciation * effectiveMonths);

  const netBookValue =
    params.status === 'DISPOSED'
      ? 0
      : Math.max(salvage, cost - accumulatedDepreciation);

  const depreciationPercent =
    depreciableAmount > 0
      ? Math.min(100, Math.round((accumulatedDepreciation / depreciableAmount) * 100))
      : 0;

  return {
    depreciableAmount,
    annualDepreciation,
    monthlyDepreciation,
    monthsElapsed: effectiveMonths,
    accumulatedDepreciation,
    netBookValue,
    depreciationPercent,
  };
}
