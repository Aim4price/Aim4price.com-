import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import type { Metadata } from 'next';
import { configuredPublicSiteOrigin } from '../../lib/public-site-origin';
import { redirect } from 'next/navigation';
import { redirectAdminToAdmin } from '../../lib/account-access';
import { getAccountProfile } from '../../lib/account-profile';
import { getServerSession } from '../../lib/auth-session';
import {
  buildMarketplaceListingImageUrl,
  buildMarketplaceListingUrl,
  buildMarketplaceOgImageUrl,
  buildMarketplaceShareDescription,
  findMarketplaceShareListing,
  formatMarketplaceSharePrice,
  getListingImages,
  listingDisplayTitle,
} from '../../lib/marketplace-share';
import MarketplaceClient from './marketplace-client';

type SearchParamValue = string | string[] | undefined;

export type MarketplacePageProps = {
  searchParams?: {
    brand?: SearchParamValue;
    model?: SearchParamValue;
    drive?: SearchParamValue;
    type?: SearchParamValue;
    query?: SearchParamValue;
    listing?: SearchParamValue;
    preview?: SearchParamValue;
  };
};

function pick(value: SearchParamValue): string {
  if (Array.isArray(value)) {
    return String(value[0] ?? '').trim();
  }

  return String(value ?? '').trim();
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }: MarketplacePageProps): Promise<Metadata> {
  const listingReference = pick(searchParams?.listing);
  const origin = configuredPublicSiteOrigin();
  const brandImage = { url: new URL('/icon.png?v=4', origin).href, width: 512, height: 512, alt: 'atASSET' };
  const fallbackTitle = 'atASSET Marketplace';
  const fallbackDescription = 'Browse agricultural, construction and industrial machinery listings on atASSET.';

  if (!listingReference) {
    return {
      title: 'Marketplace',
      description: fallbackDescription,
      openGraph: {
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
        url: new URL('/marketplace/browse', origin).toString(),
        siteName: 'atASSET',
        type: 'website',
      },
      twitter: {
        card: 'summary',
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
      },
    };
  }

  const listing = await findMarketplaceShareListing(listingReference);

  if (!listing) {
    return {
      title: 'Marketplace listing',
      description: fallbackDescription,
      openGraph: {
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
        url: new URL('/marketplace/browse', origin).toString(),
        siteName: 'atASSET',
        type: 'website',
      },
      twitter: {
        card: 'summary',
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
      },
    };
  }

  const listingTitle = listingDisplayTitle(listing);
  const price = formatMarketplaceSharePrice(listing);
  const title = `${listingTitle} - ${price}`;
  const description = buildMarketplaceShareDescription(listing);
  const listingUrl = buildMarketplaceListingUrl(origin, listing);
  const requestedPreviewMode = pick(searchParams?.preview);
  const socialListingUrl = requestedPreviewMode
    ? (() => {
        const url = new URL(listingUrl);
        url.searchParams.set('preview', requestedPreviewMode);
        return url.toString();
      })()
    : listingUrl;
  const listingHasPhotos = getListingImages(listing).length > 0;
  const generatedImageUrl = buildMarketplaceOgImageUrl(origin, listing);
  const primaryImageUrl = listingHasPhotos ? buildMarketplaceListingImageUrl(origin, listing) : generatedImageUrl;
  const openGraphImages = listingHasPhotos
    ? [
        {
          url: primaryImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} photo`,
        },
        {
          url: generatedImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} atASSET marketplace advert`,
        },
      ]
    : [
        {
          url: generatedImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} atASSET marketplace advert`,
        },
      ];

  return {
    title,
    description,
    alternates: {
      canonical: listingUrl,
    },
    openGraph: {
      title,
      description,
      url: socialListingUrl,
      siteName: 'atASSET',
      type: 'website',
      images: openGraphImages,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [primaryImageUrl],
    },
  };
}

export default async function MarketplacePage({ searchParams }: MarketplacePageProps) {
  await redirectAdminToAdmin();

  const session = await getServerSession();
  let middlemanMode = false;
  let accountType = session?.user?.id ? 'owner' : 'public';

  if (session?.user?.id) {
    const profile = await getAccountProfile({
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    });

    accountType = profile.accountType;
    middlemanMode = isMiddlemanAccountSubtype(profile.accountSubtype);

    if (profile.accountType !== 'owner' && profile.accountType !== 'dealer') {
      redirect('/leads');
    }
  }

  return (
    <MarketplaceClient
      isSignedIn={Boolean(session?.user?.id)}
      accountType={accountType}
      middlemanMode={middlemanMode}
      initialFilters={{
        brand: pick(searchParams?.brand) || pick(searchParams?.query),
        model: pick(searchParams?.model),
        drive: pick(searchParams?.drive),
        type: pick(searchParams?.type),
      }}
    />
  );
}
