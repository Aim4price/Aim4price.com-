/** Pricing APIs and saved amounts remain ex VAT; this is display conversion only. */
export function pricingVatAmount(valueExVat: number, included: boolean): number {
  return included ? Math.round(valueExVat * 1.15) : valueExVat;
}
export function pricingInputExVat(value: number, included: boolean): number {
  return included ? Math.round(value / 1.15) : value;
}

const wholeRand = new Intl.NumberFormat('en-ZA', {maximumFractionDigits: 0});

/** Keep expanded card prices legible on browsers with different locale data. */
export function formatAssetCardPrice(valueExVat: number, included: boolean): string {
  const digits = wholeRand.formatToParts(pricingVatAmount(valueExVat, included))
    .map(part => part.type === 'group' ? '\u00a0' : part.value)
    .join('');
  return `R\u00a0${digits}`;
}
