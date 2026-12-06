import { useEffect, useRef } from 'react';
import styles from './home-opening.module.css';

const lines = [
  'Asset management software built for South Africa.',
  'Build your digital asset register.',
  'Connect your accounting, tracking and AI tools.',
  'Share your asset records with your business partners.',
  'Colour in the details together.',
];

const openingLines = lines.map((text, index) => ({
  text,
  start: lines.slice(0, index).join('').length,
}));
export const openingLength = lines.join('').length;

export function openingTypeDelay(count: number) {
  if (openingLines.some(line => line.start === count)) return 220;
  return count < lines[0].length ? 45 : 21;
}

const partners = [
  { name: 'Insurance', position: styles.insurance },
  { name: 'Finance', position: styles.finance },
  { name: 'Business & Suppliers', position: styles.suppliers },
  { name: 'Licence Renewal', position: styles.licence },
  { name: 'Accounting', position: styles.accounting },
];

type Props = {
  expanded: boolean;
  count: number;
  onExpand: () => void;
};

export default function HomeOpening({ expanded, count, onExpand }: Props) {
  const ready = count >= openingLength;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusOnExpand = useRef(false);

  useEffect(() => {
    if (expanded && focusOnExpand.current) {
      headingRef.current?.focus({ preventScroll: true });
      focusOnExpand.current = false;
    }
  }, [expanded]);

  return (
    <div className={styles.opening} data-expanded={expanded}>
      <div className={styles.copy}>
        {expanded ? (
          <>
            <h2 ref={headingRef} tabIndex={-1} className={styles.headline}>See your assets<br />through your<br /><em>partners’ eyes.</em></h2>
            <p className={styles.prompt}>Choose a view to see what each business can contribute.</p>
          </>
        ) : (
          <div className={styles.lines}>
            {openingLines.map(({ text, start }) => (
              <p key={text} className={styles.line}>
                <span className={styles.reserve}>{text}</span>
                <span aria-hidden="true">{text.slice(0, Math.max(0, count - start))}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <div className={styles.panel}>
        <svg className={styles.connections} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50 36 V25 M39 46 C30 46 29 37 20 37 M61 46 C70 46 71 37 80 37 M40 55 C33 55 34 75 23 75 M60 55 C67 55 66 75 77 75" />
        </svg>
        <div className={styles.hub}>
          <span className={styles.mark} aria-hidden="true" />
          {expanded ? <strong className={styles.caption}>Owner overview</strong> : (
            <button type="button" data-story-start className={styles.explore} disabled={!ready}
              aria-label="Explore the views"
              onClick={() => {
                focusOnExpand.current = true;
                onExpand();
              }}>
              <span className={styles.caption}>Explore the views</span>
            </button>
          )}
        </div>

        <ul className={styles.partners} aria-label="Business partners" aria-hidden={!expanded}>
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
