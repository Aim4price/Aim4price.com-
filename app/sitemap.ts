import type { MetadataRoute } from 'next';
import { publicSiteUrl } from '../lib/public-site-url';

// Only list permanent public pages. Shared assets and account routes can contain customer data.
const publicPages = [
  '/',
  '/valuation',
  '/marketplace',
  '/marketplace/browse',
  '/asset-discovery',
  '/selling-fees',
  '/about-us',
  '/contact-us',
  '/privacy-policy',
  '/terms-of-service',
];

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages.map((path) => ({ url: publicSiteUrl(path) }));
}
