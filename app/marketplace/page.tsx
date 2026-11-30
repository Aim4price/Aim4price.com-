import { PageHelpHeading } from '../../components/PageHelp';
import { getServerSession } from '../../lib/auth-session';
import { getAccountProfile } from '../../lib/account-profile';
import { hoverAudience } from '../../lib/card-screenshot-policy';
import { cardScreenshots } from '../../lib/card-screenshots';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AppHeader from '../../components/AppHeader';
import { redirectAdminToAdmin } from '../../lib/account-access';
import {
  generateMetadata as generateMarketplaceBrowseMetadata,
  type MarketplacePageProps,
} from './marketplace-browse-page';
import { WorkspaceTile } from '../workspace/workspace-grid';
import valuationStyles from '../valuation/page.module.css';
import entryStyles from './marketplace-entry.module.css';

type SearchParamValue = string | string[] | undefined;

const BROWSE_PARAM_KEYS = [
  'brand',
  'model',
  'drive',
  'type',
  'query',
  'listing',
  'preview',
  'createAd',
] as const;

type MarketplaceEntryPageProps = {
  searchParams?: Record<string, SearchParamValue>;
};

function firstValue(value: SearchParamValue): string {
  return String(Array.isArray(value) ? value[0] ?? '' : value ?? '').trim();
}

function buildLegacyBrowseQuery(
  searchParams: MarketplaceEntryPageProps['searchParams'],
): string {
  const query = new URLSearchParams();

  for (const key of BROWSE_PARAM_KEYS) {
    const value = firstValue(searchParams?.[key]);
    if (value) query.set(key, value);
  }

  return query.toString();
}

export async function generateMetadata(
  props: MarketplaceEntryPageProps,
): Promise<Metadata> {
  if (firstValue(props.searchParams?.listing)) {
    return generateMarketplaceBrowseMetadata(props as MarketplacePageProps);
  }

  return {
    title: 'Marketplace',
    description: 'Discover owner-approved assets or browse machinery listed for sale on Aim4price.',
  };
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function MarketplaceEntryPage({
  searchParams,
}: MarketplaceEntryPageProps) {
  await redirectAdminToAdmin();

  const legacyBrowseQuery = buildLegacyBrowseQuery(searchParams);
  if (legacyBrowseQuery) {
    redirect(`/marketplace/browse?${legacyBrowseQuery}`);
  }

  const session = await getServerSession({ requireActive: false });
  const audience = session?.user ? hoverAudience(await getAccountProfile(session.user)) : null;
  const screenshots = audience ? await cardScreenshots(audience) : {};

  return (
    <main className={valuationStyles.page}>
      <AppHeader active="marketplace" />

      <div className={`${valuationStyles.container} ${entryStyles.entryContainer}`}>
        <section
          className={`${valuationStyles.wizardShell} ${valuationStyles.sectorWizardShell} ${entryStyles.entryShell}`}
        >
          <div
            className={`${valuationStyles.wizardCard} ${valuationStyles.sectorWizardCard} ${entryStyles.entryCard}`}
          >
            <div
              className={`${valuationStyles.stepContent} ${valuationStyles.sectorStepContent} ${entryStyles.entryContent}`}
            >
              <div className={`${valuationStyles.sectorStart} ${entryStyles.entryStart}`}>
                <div className={`${valuationStyles.sectorIntro} ${entryStyles.entryIntro}`}>
                  <PageHelpHeading topic="marketplaceEntry"><h1 className={`${valuationStyles.stepTitle} ${entryStyles.entryTitle}`}>
                    Explore assets on Aim4price
                  </h1></PageHelpHeading>
                  <p className={`${valuationStyles.stepText} ${entryStyles.entryText}`}>
                    Discover owner-approved assets or browse machinery currently listed for sale.
                  </p>
                </div>

                <nav
                  className={`${valuationStyles.sectorLargeGrid} ${entryStyles.entryGrid} ${entryStyles.largeChoiceGrid}`}
                  aria-label="Marketplace choices"
                >
                  <WorkspaceTile label="Discovery" href="/asset-discovery" topic="discovery" screenshot={screenshots.discovery} description="Discover assets" />
                  <WorkspaceTile label="Marketplace" href="/marketplace/browse" topic="marketplace" screenshot={screenshots.marketplace} description="Browse assets for sale" />
                </nav>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
