import { Suspense } from 'react';
import AppHeader from '../../../components/AppHeader';
import { redirect } from 'next/navigation';
import { getAssetSharePasswordState } from '../../../lib/asset-share-links';
import styles from './page.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Asset enquiry', robots: { index: false, follow: false, noarchive: true }, referrer: 'no-referrer' as const };

export default async function Page({ searchParams }: { searchParams: { from?: string | string[]; share?: string | string[] } }) {
  const token = typeof searchParams.share === 'string' ? searchParams.share : '';
  const passwordState = token ? await getAssetSharePasswordState(token) : null;
  if (passwordState?.exists) redirect(`/asset-share/${encodeURIComponent(token)}`);
  return <><Suspense fallback={null}><AppHeader active="none"/></Suspense>
    <main className={styles.page}>
      <div className={styles.overlay} aria-hidden="true"/>
      <div className={styles.layout}>
        <section className={styles.copy}>
          <h1><span>Asset details.</span><span>Shared with you.</span></h1>
          <div className={styles.empty}>
            <h2>{token ? 'This enquiry is no longer available' : 'Waiting for an invitation'}</h2>
            <p>Ask the sender for a link with the assets they want to share with you.</p>
          </div>
        </section>
      </div>
    </main>
  </>;
}
