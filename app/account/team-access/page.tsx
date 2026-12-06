import { teamAccountKind } from '../../../lib/team-account-policy';
import Link from 'next/link';
import AppHeader from '../../../components/AppHeader';
import { getAnyServerSession } from '../../../lib/auth-session';
import { requireTeamOwner } from '../../../lib/team-access';
import { TeamAccessError } from '../../../lib/team-access-policy';
import InstallAtAsset from '../../../components/InstallAtAsset';
import ShareAppLink from './ShareAppLink';
import TeamAccessClient from './team-access-client';
import styles from '../../../components/team/team.module.css';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Multiple users', robots: { index: false, follow: false } };
export default async function Page() {
    const session = await getAnyServerSession();
    let message = '';
    let accountKind: 'owner' | 'dealer' | 'business' = 'owner';
    if (session?.user?.id) {
        try { const { profile } = await requireTeamOwner(); accountKind = teamAccountKind(profile.accountType, profile.accountSubtype)!; }
        catch (error) {
            if (!(error instanceof TeamAccessError)) throw error;
            message = error.message;
        }
        if (!message) return <><AppHeader active="none"/><TeamAccessClient accountKind={accountKind} /></>;
    }
    return <><AppHeader active="none"/><main className={styles.page}><Link className={styles.button} href="/account">Back to account</Link><h1>Multiple users</h1><div className={styles.actions}><ShareAppLink /><InstallAtAsset label="Install on this device" /></div>{!session?.user?.id ? <><p>Sign in to manage team access for your business.</p><Link className={styles.primary} href="/auth?returnTo=/account/team-access">Sign in</Link></> : <div className={styles.notice}><p>{message}</p><Link className={styles.button} href="/team/access">Open my access</Link></div>}</main></>;
}
