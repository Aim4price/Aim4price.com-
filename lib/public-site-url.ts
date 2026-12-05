export const PUBLIC_SITE_ORIGIN = 'https://www.atasset.co.za';

const productionHosts = new Set([
  'atasset.co.za', 'www.atasset.co.za',
  'aim4price.com', 'www.aim4price.com',
  'aim4price.co.za', 'www.aim4price.co.za',
  'aim4pricecom-production.up.railway.app',
]);

/** Use the published address for links handed to someone else. Keep preview and local links usable. */
export function publicSiteUrl(path: string, origin = typeof window === 'undefined' ? PUBLIC_SITE_ORIGIN : window.location.origin): string {
  // Files and embedded previews can have an opaque browser origin.
  const url = new URL(path, origin === 'null' ? PUBLIC_SITE_ORIGIN : origin);
  if ((url.protocol === 'https:' || url.protocol === 'http:') && productionHosts.has(url.hostname)) {
    return PUBLIC_SITE_ORIGIN + url.pathname + url.search + url.hash;
  }
  return url.href;
}
