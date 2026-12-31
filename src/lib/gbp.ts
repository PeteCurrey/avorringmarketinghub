const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export const gbp = (pence: number): string => GBP.format(pence / 100);
