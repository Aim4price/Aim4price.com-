'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  readCachedHeaderSession,
  refreshCachedHeaderSession,
  type HeaderSessionUser,
} from '../lib/header-session-cache';
import styles from './AppFooter.module.css';
import { observeModalPresence } from '../lib/modal-presence';

const footerContentId = 'aim4price-footer-content';

type FooterLink = {
  href: string;
  label: string;
};

type FooterWorkspace = {
  label: string;
  links: FooterLink[];
};

const publicWorkspace: FooterWorkspace = {
  label: 'Explore',
  links: [
    { href: '/valuation', label: 'Value My Asset' },
    { href: '/marketplace', label: 'Marketplace' },
  ],
};

const ownerWorkspace: FooterWorkspace = {
  label: 'Owner tools',
  links: [
    { href: '/asset-register', label: 'Asset Register' },
    { href: '/valuation', label: 'Value My Asset' },
    { href: '/asset-map', label: 'Asset Map' },
    { href: '/my-invoices', label: 'Cost Ledger' },
    { href: '/maintenance', label: 'Maintenance' },
    { href: '/fuel', label: 'Fuel Ledger' },
    { href: '/marketplace', label: 'Marketplace' },
    { href: '/account', label: 'Account' },
  ],
};

const dealerWorkspace: FooterWorkspace = {
  label: 'Business tools',
  links: [
    { href: '/leads', label: 'Leads' },
    { href: '/tracking', label: 'Maintenance' },
    { href: '/dealer-costs', label: 'Client Costs' },
    { href: '/valuation', label: 'Value My Asset' },
    { href: '/marketplace', label: 'Marketplace' },
    { href: '/account', label: 'Account' },
  ],
};

const companyLinks: FooterLink[] = [
  { href: '/pricing', label: 'Subscriptions' },
  { href: '/selling-fees', label: 'Asset Sale Fees' },
  { href: '/about-us', label: 'About atASSET' },
  { href: '/contact-us', label: 'Contact Us' },
];

const legalLinks: FooterLink[] = [
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/terms-of-service', label: 'Terms of Service' },
];

function getWorkspace(session: HeaderSessionUser | null | undefined): FooterWorkspace {
  if (session?.accountType === 'owner') return ownerWorkspace;
  if (session?.accountType === 'dealer') return dealerWorkspace;

  return publicWorkspace;
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6.5 14.25 5.5-5.5 5.5 5.5" />
    </svg>
  );
}

export default function AppFooter() {
  const pathname = usePathname();
  const footerRef = useRef<HTMLElement | null>(null);
  const [session, setSession] = useState<HeaderSessionUser | null>();
  const [isExpanded, setIsExpanded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  useLayoutEffect(() => observeModalPresence(setModalOpen), []);
  useLayoutEffect(() => {
    if (footerRef.current) footerRef.current.inert = modalOpen;
  }, [modalOpen, pathname]);
  const currentYear = new Date().getFullYear();
  const workspace = useMemo(() => getWorkspace(session), [session]);

  useEffect(() => {
    let mounted = true;
    const cachedSession = readCachedHeaderSession();

    if (cachedSession !== undefined) {
      setSession(cachedSession);
    }

    async function loadSession() {
      try {
        const nextSession = await refreshCachedHeaderSession();
        if (mounted) setSession(nextSession);
      } catch {
        if (mounted && cachedSession === undefined) setSession(null);
      }
    }

    void loadSession();

    return () => {
      mounted = false;
    };
  }, []);

  if (
    pathname?.startsWith('/field-manager') ||
    pathname?.startsWith('/scan') ||
    pathname?.startsWith('/dealer') ||
    pathname?.startsWith('/middleman') ||
    pathname?.startsWith('/showroom/') ||
    pathname?.startsWith('/account/dealer-app') ||
    pathname?.startsWith('/account/owner-app') ||
    pathname === '/owner-app' ||
    pathname?.startsWith('/owner-app/')
  ) {
    return null;
  }

  function handleFooterToggle() {
    const nextExpanded = !isExpanded;

    setIsExpanded(nextExpanded);

    if (nextExpanded) {
      window.setTimeout(() => {
        if (!footerRef.current?.inert) footerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 140);
    }
  }

  return (
    <footer
      ref={footerRef}
      data-modal-blocked={modalOpen || undefined}
      aria-hidden={modalOpen || undefined}
      className={`${styles.footer} ${isExpanded ? styles.footerExpanded : ''}`}
    >
      <div id={footerContentId} className={styles.drawerRegion} aria-hidden={!isExpanded}>
        <div className={styles.drawerInner}>
          <div className={styles.footerPanel}>
            <div className={styles.shell}>
              <div className={styles.topRow}>
                <section className={styles.brandBlock} aria-label="About atASSET">
                  <Link href="/" className={styles.brandName} aria-label="atASSET home">
                    <Image src="/brand/atasset-wordmark-inverse.png" width={540} height={220} alt="" />
                  </Link>

                  <p className={styles.brandText}>
                    Asset Intelligence, Management &amp; Pricing.
                  </p>

                  <p className={styles.brandSupport}>
                    One secure place to value, manage and share information for South African
                    machinery, vehicles, equipment and property.
                  </p>
                </section>

                <div className={styles.linksGrid}>
                  <nav className={styles.linkColumn} aria-label={`${workspace.label} footer links`}>
                    <h3>{workspace.label}</h3>
                    {workspace.links.map((link) => (
                      <Link key={link.href} href={link.href}>
                        {link.label}
                      </Link>
                    ))}
                  </nav>

                  <nav className={styles.linkColumn} aria-label="Company footer links">
                    <h3>Company</h3>
                    {companyLinks.map((link) => (
                      <Link key={link.href} href={link.href}>
                        {link.label}
                      </Link>
                    ))}
                  </nav>

                  <nav className={styles.linkColumn} aria-label="Legal footer links">
                    <h3>Legal</h3>
                    {legalLinks.map((link) => (
                      <Link key={link.href} href={link.href}>
                        {link.label}
                      </Link>
                    ))}
                  </nav>
                </div>
              </div>

              <div className={styles.bottomRow}>
                <p>© {currentYear} atASSET. All rights reserved.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.footerDock}>
        <button
          type="button"
          className={styles.footerToggle}
          aria-label={isExpanded ? 'Collapse footer' : 'Open footer'}
          aria-expanded={isExpanded}
          aria-controls={footerContentId}
          onClick={handleFooterToggle}
        >
          <span className={styles.toggleIcon}>
            <ChevronIcon />
          </span>
        </button>
      </div>
    </footer>
  );
}
