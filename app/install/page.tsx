import Link from 'next/link';
import InstallAtAsset from '../../components/InstallAtAsset';
import buttons from '../../components/team/team.module.css';
import styles from './page.module.css';

export const metadata = {
  title: 'Install atASSET',
  description: 'Add atASSET to your home screen and sign in to your workspace.',
};

export default function InstallPage() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <img src="/icon-192.png" width="72" height="72" alt="" />
        <h1>Install atASSET</h1>
        <p>Add atASSET to your home screen. Sign in with the username or email you use for your workspace.</p>
        <div className={styles.actions}>
          <InstallAtAsset primary />
          <Link href="/auth#login" className={buttons.button}>Sign in</Link>
        </div>
      </div>
    </main>
  );
}
