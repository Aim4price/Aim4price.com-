/** Omitted titles preserve existing adverts; supplied titles must be usable. */
export function normalizeMarketplaceTitle(value: unknown): string | undefined {
  if (typeof value === 'undefined') return undefined;
  if (typeof value !== 'string') throw new Error('Enter a listing title.');
  const title = value.replace(/\s+/g, ' ').trim();
  if (!title) throw new Error('Enter a listing title.');
  if (title.length > 160) throw new Error('Keep the listing title to 160 characters or fewer.');
  return title;
}

/** Update the platform's saved default labels without rewriting seller-provided text. */
export function marketplaceDisplayCopy(value: string): string {
  if (value === 'Aim4price listing') return 'atASSET listing';
  if (value === 'Aim4price seller') return 'atASSET seller';
  if (value === 'Aim4price Asset Register') return 'atASSET Asset Register';
  return value
    .replace(/ listed from a current Aim4price estimate\.$/, ' listed from a current atASSET estimate.')
    .replace(/ (listed on the|available on the) Aim4price marketplace\.$/, ' $1 atASSET marketplace.')
    .replace(/\. Prototype Aim4price marketplace listing\.$/, '. Prototype atASSET marketplace listing.');
}
