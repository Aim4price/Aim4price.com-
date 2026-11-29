import styles from '../../app/documents/page.module.css';

export default function SharedAssetOpenLink({ href, title }: { href: string; title: string }) {
  return <a className={styles.disclosureAction} href={href} aria-label={'Open ' + title}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    Open
  </a>;
}
