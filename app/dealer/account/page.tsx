import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentPushIdentity } from '../../../lib/push-access';
import styles from '../../../components/PhoneNotificationSettings.module.css';
export const dynamic = 'force-dynamic';
export default async function AppAccountPage() {
  const who = await currentPushIdentity();
  if (!who || who.app !== 'dealer') redirect('/dealer/login');
  return <main className={styles.panel}><img className={styles.logo} src="/brand/atasset-icon-inverse.png" alt="atASSET" /><h1>Account</h1>
    <Link className={styles.button} href="/dealer/notifications">Notifications</Link></main>;
}
