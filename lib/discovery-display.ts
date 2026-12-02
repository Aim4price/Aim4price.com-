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

export function advertTitle(advert: { title: string; brand: string; model: string; type: string; year: string; usage: string; condition: string }): string {
  const title = knownDetail((advert.title || '').replace(/^year\s+(?:unknown|not saved)\b\s*[-:·]?\s*/i, ''));
  if (!title) return discoveryTitle(advert.brand, advert.model, advert.type);
  const [name, ...details] = title.split(/\s*[·•]\s*/);
  if (!details.length) return title;
  // Older advert titles copied the fact values into a dot-separated suffix.
  const comparable = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const facts = [advert.year, advert.usage, advert.condition].map(value => comparable(knownDetail(value)));
  return [name, ...details.filter(detail => !facts.includes(comparable(detail)))].join(' · ');
}

/** Surface conflicting equipment specifications without guessing which value is correct. */
export function advertReviewNote(title: string, description = ''): string {
  const towers = /\b(\d+)\s*[-– ]?\s*towers?\b/gi;
  const count = Array.from(title.matchAll(towers))[0]?.[1];
  const other = Array.from(description.matchAll(towers)).find(match => count && Number(match[1]) !== Number(count));
  return other ? `Check the tower count with the advertiser. The title says ${count} and the advert description says ${other[1]}.` : '';
}
