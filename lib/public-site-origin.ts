import { PUBLIC_SITE_ORIGIN, publicSiteUrl } from './public-site-url';

/** Resolve server-generated links from deployment configuration, including behind Railway's proxy. */
export function configuredPublicSiteOrigin(): string {
  for (const value of [
    process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.APP_URL,
    process.env.BETTER_AUTH_URL, process.env.RAILWAY_PUBLIC_DOMAIN, process.env.VERCEL_URL,
  ]) {
    const host = value?.trim();
    if (!host) continue;
    try {
      const url = new URL(host.includes('://') ? host : 'https://' + host);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return new URL(publicSiteUrl('/', url.origin)).origin;
      }
    } catch { /* Try the next configured address. */ }
  }
  return process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : PUBLIC_SITE_ORIGIN;
}

export function brandShareImage(origin = configuredPublicSiteOrigin()) {
  return { url: new URL('/brand/atasset-share-card.png', origin).href, width: 1200, height: 630, alt: 'atASSET' };
}

/** Move a new website verification and its return journey together. */
export function publicVerificationUrl(value: string): string {
  const url = new URL(publicSiteUrl(value, configuredPublicSiteOrigin()));
  const callback = url.searchParams.get('callbackURL');
  if (callback && /^https?:\/\//i.test(callback)) {
    const destination = publicSiteUrl(callback);
    if (destination !== callback) url.searchParams.set('callbackURL', destination);
  }
  return url.href;
}
