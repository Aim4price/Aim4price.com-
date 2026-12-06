import { useEffect, useRef } from 'react';
import styles from './home-opening.module.css';

// Each phrase occupies the original two subtitle rows. Reserve an empty row
// for shorter phrases so the wordmark, underline and logo stay still.
const messages = [
  ['Asset management software', 'built for South Africa.'],
  ['Build your digital', 'asset register.'],
  ['Connect your accounting,', 'tracking and AI tools.'],
  ['Share your asset records', 'with your business partners.'],
  ['Colour in the details together.', ''],
] as const;

export const openingDescription = messages.map(rows => rows.join(' ').trim()).join(' ');

const typingSpeed = 45;
const readingTime = 1800;
const blankTime = 240;

// One extra tick between phrases clears the subtitle before typing resumes.
export const openingLength = messages.reduce((total, rows) => total + rows.join('').length + 1, -1);

export function openingFrame(count: number) {
  let visible = count;
  for (const rows of messages) {
    const length = rows[0].length + rows[1].length;
    if (visible <= length) {
      const delay = visible === length ? readingTime : visible === 0 ? blankTime : typingSpeed;
      return { rows, visible, delay };
    }
    visible -= length + 1;
  }
  const rows = messages[messages.length - 1];
  return { rows, visible: rows.join('').length, delay: 0 };
}

const partners = [
  { name: 'Insurance', position: styles.insurance },
  { name: 'Finance', position: styles.finance },
  { name: 'Business & Suppliers', position: styles.suppliers },
  { name: 'Licence Renewal', position: styles.licence },
  { name: 'Accounting', position: styles.accounting },
];

export default function HomePartnerViews({ focusHeading }: { focusHeading: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus({ preventScroll: true });
  }, [focusHeading]);

  return (
    <div className={styles.opening} data-expanded="true">
      <div className={styles.copy}>
        <h2 ref={headingRef} tabIndex={-1} className={styles.headline}>See your assets<br />through your<br /><em>partners’ eyes.</em></h2>
        <p className={styles.prompt}>Choose a view to see what each business can contribute.</p>
      </div>

      <div className={styles.panel}>
        <svg className={styles.connections} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50 36 V25 M39 46 C30 46 29 37 20 37 M61 46 C70 46 71 37 80 37 M40 55 C33 55 34 75 23 75 M60 55 C67 55 66 75 77 75" />
        </svg>
        <div className={styles.hub}>
          <span className={styles.mark} aria-hidden="true" />
          <strong className={styles.caption}>Owner overview</strong>
        </div>

        <ul className={styles.partners} aria-label="Business partners">
          {partners.map(({ name, position }) => (
            <li key={name} className={position}>
              <span aria-hidden="true" className={styles.tile}>@</span>
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
