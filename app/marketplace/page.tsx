import PageHelp from '../../components/PageHelp';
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
import styles from '../workspace/workspace.module.css';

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
    <>
      <AppHeader active="marketplace" />
      <main>
        <section className={styles.shell}>
          <header className={styles.heading}>
            <div className={styles.intro}>
              <h1>Explore assets on Aim4price</h1>
              <p>Discover owner-approved assets or browse machinery currently listed for sale.</p>
            </div>
            <PageHelp topic="marketplaceEntry" />
          </header>
          <nav className={styles.grid} aria-label="Marketplace choices">
            <WorkspaceTile label="Discovery" href="/asset-discovery" topic="discovery" screenshot={screenshots.discovery} />
            <WorkspaceTile label="Marketplace" href="/marketplace/browse" topic="marketplace" screenshot={screenshots.marketplace} />
          </nav>
        </section>
      </main>
    </>
  );
}
