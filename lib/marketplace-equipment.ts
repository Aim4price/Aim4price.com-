export function normalizeMarketplaceDrive(value: unknown) {
  const drive = String(value ?? '').trim().toLowerCase();
  return drive === '2wd' || drive === '4wd' || drive === 'tracks' ? drive : '';
}

export function normalizeMarketplaceCab(value: unknown) {
  const cab = String(value ?? '').trim().toLowerCase().replace(' ', '-');
  return cab === 'cab' || cab === 'open-station' ? cab : '';
}

export function normalizeMarketplaceTractorType(value: unknown) {
  const type = String(value ?? '').trim().toLowerCase();
  return type === 'orchard' || type === 'field' ? type : '';
}
