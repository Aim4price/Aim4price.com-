/** Presentation only. Original Marketplace and register records retain their wording. */
export function knownDetail(value: string | undefined | null): string {
  const text = value?.trim() || '';
  return /^(?:(?:year|brand|model|usage|condition)\s+)?(?:unknown|not saved|not supplied|not available)(?:\s+(?:year|brand|model|usage|condition))?$/i.test(text) ? '' : text;
}

export function discoveryTitle(brand: string, model: string, fallback: string): string {
  const parts = [knownDetail(brand), knownDetail(model)].filter(Boolean);
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) return parts[0];
  return parts.join(' ') || knownDetail(fallback) || 'Asset';
}

export function advertTitle(advert: { title: string; brand: string; model: string; type: string }): string {
  const title = knownDetail((advert.title || '').replace(/^year\s+(?:unknown|not saved)\b\s*[-:·]?\s*/i, ''));
  return title || discoveryTitle(advert.brand, advert.model, advert.type);
}

/** Surface conflicting equipment specifications without guessing which value is correct. */
export function advertReviewNote(title: string, description = ''): string {
  const towers = /\b(\d+)\s*[-– ]?\s*towers?\b/gi;
  const count = Array.from(title.matchAll(towers))[0]?.[1];
  const other = Array.from(description.matchAll(towers)).find(match => count && Number(match[1]) !== Number(count));
  return other ? `Check the tower count with the advertiser. The title says ${count} and the advert description says ${other[1]}.` : '';
}
