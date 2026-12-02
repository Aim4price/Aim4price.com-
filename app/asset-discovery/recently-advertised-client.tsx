"use client";
import DiscoveryAppDetails, { DiscoveryFacts, PhotoNotice } from '../../components/DiscoveryAppDetails';
import detailStyles from "../../components/DiscoveryDetails.module.css";
import { advertReviewNote, advertTitle, knownDetail } from "../../lib/discovery-display";
import ListPagination from '../../components/ListPagination';
import RecentAdvertGallery from "../../components/RecentAdvertGallery";
import { useWebsiteStyles } from '../../components/useWebsiteStyles';
import website_mobileStyles from '../../components/website-styles/FieldManagerControls.module.css';

import {
  useEffect,
  useRef,
  useState,
} from "react";
import { workspaceStyles } from "../../components/WorkspacePrimitives";
import documentStyles from "../documents/page.module.css";
import assetStyles from "../asset-register/page.module.css";
import leadStyles from "../leads/page.module.css";
import native_mobileStyles from "../../components/manager/mobile.module.css";
import styles from "./page.module.css";

type RecentAdvertStatus = "available" | "sold" | "ended";

type RecentAdvert = {
  id: string;
  sourceAssetId: string | null;
  title: string;
  brand: string;
  model: string;
  year: string;
  usage: string;
  condition: string;
  type: string;
  province: string;
  area: string;
  description: string;
  advertiserName: string;
  advertiserType: "business" | "private";
  status: RecentAdvertStatus;
  statusLabel: "Available" | "Sold / traded" | "Advert ended";
  publishedAtIso: string;
  priceExVat: number | null;
  imageUrl: string;
  imageUrls?: string[];
  marketplaceHref: string | null;
  contactEligible: boolean;
};

type ContactAccess = "allowed" | "sign_in_required" | "not_eligible";

type RecentAdvertViewerAccess = {
  authenticated: boolean;
  canContact: boolean;
  identityVisible: boolean;
  reason:
    | "allowed"
    | "sign_in_required"
    | "account_not_eligible"
    | "discovery_permission_required";
};

type FilterOption = {
  value: string;
  label: string;
  count: number;
};


type RecentAdvertSummary = {
  totalAdverts: number;
  advertiserCount: number;
  provinceCount: number;
};

type RecentAdvertPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

type RecentAdvertResponse = {
  ok: boolean;
  adverts?: RecentAdvert[];
  typeOptions?: FilterOption[];
  provinceOptions?: FilterOption[];
  summary?: RecentAdvertSummary;
  pagination?: RecentAdvertPagination;
  canContactAdvertisers?: boolean;
  access?: RecentAdvertViewerAccess;
  error?: string;
};

type SourcingRequest = {
  id: string;
  marketplaceListingId: string;
  title: string;
  advertiserName: string;
  status: "pending" | "viewed";
  alreadyRequested: boolean;
  createdAtIso: string;
};

type SourcingRequestResponse = {
  ok: boolean;
  request?: SourcingRequest;
  error?: string;
};

type IconProps = { className?: string };

const EMPTY_SUMMARY: RecentAdvertSummary = {
  totalAdverts: 0,
  advertiserCount: 0,
  provinceCount: 0,
};

const EMPTY_PAGINATION: RecentAdvertPagination = {
  page: 1,
  pageSize: 10,
  totalItems: 0,
  totalPages: 1,
  rangeStart: 0,
  rangeEnd: 0,
  hasPreviousPage: false,
  hasNextPage: false,
};

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All advert statuses" },
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold / traded" },
  { value: "ended", label: "Advert ended" },
];

function SearchIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function RefreshIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path
        d="M20 11a8 8 0 0 0-14.7-4.3L4 8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M4 4v4h4" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M4 13a8 8 0 0 0 14.7 4.3L20 16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M20 20v-4h-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6.5 6.5 11 11m0-11-11 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function dateLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not available";
  return `Advertised ${new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(date)}`;
}

function fullDateLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not available";
  return new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(date);
}

function formatPrice(value: number | null): string {
  if (!value || !Number.isFinite(value)) return "";
  return `${new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(value)}`;
}

function conditionLabel(value: string): string {
  const label = clean(value);
  return label ? label[0].toUpperCase() + label.slice(1) : "";
}

function advertMeta(advert: RecentAdvert): string {
  return [knownDetail(advert.year), knownDetail(advert.usage), conditionLabel(knownDetail(advert.condition))]
    .filter(Boolean)
    .join(" · ");
}

export default function RecentlyAdvertisedClient({
  compactAppMode = false,
}: {
  compactAppMode?: boolean;
}) {
  const mobileStyles = useWebsiteStyles(native_mobileStyles, website_mobileStyles);

  const [adverts, setAdverts] = useState<RecentAdvert[]>([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contactAccess, setContactAccess] = useState<ContactAccess>("sign_in_required");
  const [advertiserIdentityVisible, setAdvertiserIdentityVisible] = useState(false);
  const [expandedAdvertId, setExpandedAdvertId] = useState<string | null>(null);
  const [sourcingLoadingId, setSourcingLoadingId] = useState<string | null>(null);
  const [sentRequests, setSentRequests] = useState<Record<string, SourcingRequest>>({});
  const [sourcingError, setSourcingError] = useState<{ advertId: string; message: string } | null>(null);
  const sourcingRequestRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setCurrentPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let mounted = true;
    const params = new URLSearchParams({
      page: String(currentPage),
      pageSize: "10",
    });
    if (search) params.set("search", search);

    async function loadAdverts() {
      try {
        setLoading(true);
        setError(null);
        setExpandedAdvertId(null);
        const response = await fetch(
          `/api/asset-discovery/recently-advertised?${params.toString()}`,
          { credentials: "include", cache: "no-store" },
        );
        const payload = (await response.json()) as RecentAdvertResponse;
        if (!response.ok || !payload.ok) {
          throw new Error(payload.error || "Failed to load recently advertised equipment.");
        }
        if (!mounted) return;
        setAdverts(Array.isArray(payload.adverts) ? payload.adverts : []);
        setSummary(payload.summary ?? EMPTY_SUMMARY);
        setPagination(payload.pagination ?? EMPTY_PAGINATION);
        setContactAccess(
          payload.access
            ? payload.access.reason === "allowed" && payload.access.canContact
              ? "allowed"
              : payload.access.reason === "sign_in_required"
                ? "sign_in_required"
                : "not_eligible"
            : payload.canContactAdvertisers
              ? "allowed"
              : "sign_in_required",
        );
        setAdvertiserIdentityVisible(
          payload.access?.identityVisible ?? Boolean(payload.canContactAdvertisers),
        );
        if (payload.pagination && payload.pagination.page !== currentPage) {
          setCurrentPage(payload.pagination.page);
        }
      } catch (cause) {
        if (!mounted) return;
        setAdverts([]);
        setSummary(EMPTY_SUMMARY);
        setPagination(EMPTY_PAGINATION);
        setContactAccess("sign_in_required");
        setAdvertiserIdentityVisible(false);
        setError(cause instanceof Error ? cause.message : "Failed to load recently advertised equipment.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadAdverts();
    return () => {
      mounted = false;
    };
  }, [currentPage, refreshVersion, search]);

  async function sendSourcingRequest(advert: RecentAdvert) {
    if (!advert.contactEligible || contactAccess !== "allowed") return;

    const requestId = sourcingRequestRef.current + 1;
    sourcingRequestRef.current = requestId;
    try {
      setSourcingLoadingId(advert.id);
      setSourcingError(null);
      const response = await fetch("/api/asset-discovery/recently-advertised", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId: advert.id }),
      });
      const payload = (await response.json()) as SourcingRequestResponse;
      if (!response.ok || !payload.ok || !payload.request) {
        throw new Error(payload.error || "Failed to send the contact request.");
      }
      if (sourcingRequestRef.current !== requestId) return;
      const sent = payload.request;
      setSentRequests(current => ({ ...current, [advert.id]: sent }));
    } catch (cause) {
      if (sourcingRequestRef.current !== requestId) return;
      setSourcingError({ advertId: advert.id, message: cause instanceof Error ? cause.message : "Failed to send the contact request." });
    } finally {
      if (sourcingRequestRef.current === requestId) setSourcingLoadingId(null);
    }
  }

  function renderStatus(advert: RecentAdvert, linkToListing = false) {
    const live = advert.status === "available" && Boolean(advert.marketplaceHref);
    if (linkToListing && live && advert.marketplaceHref) return (
      <a href={advert.marketplaceHref} className={`${detailStyles.badge} ${detailStyles.approved}`}
        aria-label={`View live Marketplace listing for ${advertTitle(advert)}`}>Live advert</a>
    );
    return <span className={`${detailStyles.badge} ${live ? detailStyles.approved : ""}`}>
      {live ? "Live advert" : advert.status === "available" ? "Available when advertised" : advert.statusLabel}
    </span>;
  }

  function advertiserLabel(advert: RecentAdvert): string {
    return advertiserIdentityVisible
      ? clean(advert.advertiserName) || "Marketplace advertiser"
      : "Marketplace advertiser";
  }

  function renderAdvertContactAction(advert: RecentAdvert, contactNoteId?: string) {
    if (!advert.contactEligible) return null;

    const requestSent = Boolean(sentRequests[advert.id]);
    const isLiveAdvert = advert.status === "available" && Boolean(advert.marketplaceHref);
    const primaryClassName = detailStyles.primary;

    if (contactAccess === "sign_in_required") {
      return <a href="/auth" className={detailStyles.secondary}>Sign in to contact</a>;
    }
    if (contactAccess !== "allowed") return null;

    if (isLiveAdvert && advert.marketplaceHref) {
      return (
        <a
          href={advert.marketplaceHref}
          className={primaryClassName}
          aria-describedby={contactNoteId}
        >
          Contact advertiser
        </a>
      );
    }

    return (
      <button
        type="button"
        className={requestSent ? detailStyles.secondary : primaryClassName}
        onClick={() => void sendSourcingRequest(advert)}
        disabled={sourcingLoadingId !== null || requestSent}
        aria-describedby={contactNoteId}
      >
        {requestSent
          ? "Request sent"
          : sourcingLoadingId === advert.id
            ? "Sending…"
            : "Contact advertiser"}
      </button>
    );
  }

  function renderExpanded(advert: RecentAdvert) {
    const archived = advert.status !== "available";
    const isLiveAdvert = !archived && Boolean(advert.marketplaceHref);
    const canContactAdvert = advert.contactEligible && contactAccess === "allowed";
    const contactNoteId = `recent-advert-contact-note-${advert.id}`;
    const location = advertiserIdentityVisible
      ? [clean(advert.area), clean(advert.area).toLowerCase().includes(clean(advert.province).toLowerCase()) ? "" : clean(advert.province)]
          .filter(Boolean)
          .join(", ") || "Location not saved"
      : clean(advert.province) || "Location hidden";
    const title = advertTitle(advert);
    const review = advertReviewNote(title, advert.description);
    const hasPhotos = !archived && Boolean(advert.imageUrls?.length || advert.imageUrl);
    const price = formatPrice(advert.priceExVat);
    const sent = sentRequests[advert.id];
    const contactNote = advert.contactEligible && !canContactAdvert
      ? contactAccess === "sign_in_required" ? "Contact details remain private until you sign in." : "Contact details are private for this account."
      : advert.contactEligible && !isLiveAdvert && !sent
        ? `Your saved Marketplace phone or email is shared with ${advertiserLabel(advert)} only after you send a request.`
        : "";
    return (
      <DiscoveryAppDetails id={`recent-advert-${advert.id}`} title={title}
        subtitle={[knownDetail(advert.type), location].filter(Boolean).join(" · ")}
        onClose={() => setExpandedAdvertId(null)}>
        <div className={`${detailStyles.assetBody} ${detailStyles.advertBody}`} data-has-photos={hasPhotos} data-archived={archived || undefined}>
          <section className={detailStyles.advertOffer} aria-label="Advert information">
            <div className={detailStyles.offerHeading}>
              {price && <div>
                {archived && <span className={detailStyles.archiveLabel}>Advertised price</span>}
                <strong className={detailStyles.price}>{price} <small>excl. VAT</small></strong>
              </div>}
              {renderStatus(advert)}
            </div>
            {archived ? <dl className={detailStyles.archiveByline}>
              {advert.publishedAtIso && <div>
                <dt>Advertised on</dt>
                <dd><time dateTime={advert.publishedAtIso}>{fullDateLabel(advert.publishedAtIso)}</time></dd>
              </div>}
              {advertiserIdentityVisible && <div>
                <dt>Advertiser</dt>
                <dd>{advertiserLabel(advert)}</dd>
              </div>}
            </dl> : <div className={detailStyles.advertByline}>
              {advertiserIdentityVisible && <strong>{advertiserLabel(advert)}</strong>}
              <span>{dateLabel(advert.publishedAtIso)}</span>
            </div>}
            {contactNote && <p className={detailStyles.contactNote} id={contactNoteId}>{contactNote}</p>}
            <div className={detailStyles.actions}>
              {isLiveAdvert && !canContactAdvert && advert.marketplaceHref &&
                <a href={advert.marketplaceHref} className={detailStyles.primary}>View Marketplace listing</a>}
              {renderAdvertContactAction(advert, contactNote ? contactNoteId : undefined)}
            </div>
            {sent && <div className={detailStyles.section} role="status">
              <strong>{sent.alreadyRequested ? "Your request is open" : "Contact request sent"}</strong>
              <p>{sent.advertiserName} can reply using your shared contact details. Their private contact details remain hidden.</p>
              {sent.alreadyRequested && <span className={detailStyles.caption}>Originally sent {fullDateLabel(sent.createdAtIso)}</span>}
              <a href="/account">Review contact details</a>
            </div>}
            {sourcingError?.advertId === advert.id && <p role="alert">{sourcingError.message}</p>}
          </section>
          {!archived && <div className={detailStyles.advertMedia}>
            {hasPhotos ? <RecentAdvertGallery assetDetails compact={compactAppMode} id={advert.id} title={title}
              urls={advert.imageUrls?.length ? advert.imageUrls : advert.imageUrl ? [advert.imageUrl] : []} /> : <PhotoNotice />}
          </div>}
          <div className={detailStyles.advertDetails}>
            <DiscoveryFacts facts={[["Year", knownDetail(advert.year)], ["Usage", knownDetail(advert.usage)], ["Condition", conditionLabel(knownDetail(advert.condition))]]} />
            {advert.description && <section className={detailStyles.section}>
              <h3>Advert description</h3>
              <p className={detailStyles.description}>{advert.description}</p>
              {review && <p className={detailStyles.recordNote}>{review}</p>}
            </section>}
          </div>
        </div>
      </DiscoveryAppDetails>
    );
  }

  function openAdvert(id: string) {
    setSourcingError(null);
    setExpandedAdvertId(id);
  }

  function renderAdvertCard(advert: RecentAdvert) {
    const isExpanded = expandedAdvertId === advert.id;
    const title = advertTitle(advert);
    const price = formatPrice(advert.priceExVat);

    const openControl = (
      <button
        type="button"
        className={documentStyles.disclosureAction}
        onClick={() => openAdvert(advert.id)}
        aria-haspopup="dialog"
        aria-expanded={isExpanded}
        aria-controls={`recent-advert-${advert.id}`}
        aria-label={`Open ${title} advert details`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        Open
      </button>
    );

    if (compactAppMode) {
      return (
        <article
          key={advert.id}
          data-discovery-card
          tabIndex={0}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [role="dialog"], [data-website-overlay], [id^="recent-advert-"]')) return;
            openAdvert(advert.id);
          }}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              openAdvert(advert.id);
            }
          }}
          className={`${workspaceStyles.card} ${mobileStyles.overviewCard} ${styles.assetCard} ${styles.dealerAssetCard} ${styles.resultCard}`}
        >
          <div className={`${styles.assetCardHeader} ${styles.dealerAssetCardHeader}`}>
            <div className={styles.assetIdentity}>
              <div className={`${mobileStyles.overviewCardLabels} ${styles.discoveryCardLabels}`}>
                <span className={mobileStyles.overviewType}>{clean(advert.type) || "Asset"}</span>
                <span className={styles.discoveryLocationPill}>{clean(advert.province) || "Location not saved"}</span>
              </div>
              <h2 className={styles.recentAdvertCardTitle} title={title}>{title}</h2>
              <p className={styles.dealerAssetMeta}>{advertMeta(advert).split(" · ").map((detail, index) => <span key={index}>{detail}</span>)}</p>
              <p className={styles.recentAdvertByline}>
                <span>{price && <strong>{price} excl. VAT · </strong>}{dateLabel(advert.publishedAtIso)}</span>
                {advertiserIdentityVisible && <strong>by {advertiserLabel(advert)}</strong>}
              </p>
            </div>

            <div className={styles.assetActionRow}>
              {renderStatus(advert, true)}
              {openControl}
            </div>
          </div>
        </article>
      );
    }

    return (
      <article
        key={advert.id}
          data-discovery-card
          tabIndex={0}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [role="dialog"], [data-website-overlay], [id^="recent-advert-"]')) return;
            openAdvert(advert.id);
          }}
          onKeyDown={(event) => {
            if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              openAdvert(advert.id);
            }
          }}
        className={`${workspaceStyles.card} ${leadStyles.leadThread} ${styles.resultCard}`}
      >
        <div className={leadStyles.clientPanel}>
          <div className={leadStyles.clientPanelHeader}>
            <div className={leadStyles.clientIdentity}>
              <h3 className={styles.recentAdvertCardTitle} title={title}>{title}</h3>
              <strong className={leadStyles.leadAssetName}>{advertMeta(advert)}</strong>
              <span className={leadStyles.clientKicker}>
                {[advert.type, advert.province].filter(Boolean).join(" · ")}
              </span>
              <span
                className={styles.recentAdvertByline}
                aria-label={
                  advertiserIdentityVisible
                    ? undefined
                    : `${dateLabel(advert.publishedAtIso)}; advertiser details hidden`
                }
              >
                {price && <strong>{price} excl. VAT · </strong>}{dateLabel(advert.publishedAtIso)}{" "}
                {advertiserIdentityVisible && <strong>by {advertiserLabel(advert)}</strong>}
              </span>
            </div>

            <div className={leadStyles.clientDecisionArea}>
              <div className={leadStyles.clientActionRow}>
                {renderStatus(advert, true)}
                {openControl}
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }

  const selectedAdvert = adverts.find(advert => advert.id === expandedAdvertId);
  return (
    <div className={styles.recentAdvertSurface}>
      {!compactAppMode ? (
        <section
          className={`${assetStyles.summaryRow} ${assetStyles.heroSummaryRow} ${leadStyles.leadSummaryRow} ${styles.recentAdvertSummary}`}
          aria-label="Recently advertised summary"
        >
          <article className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardNew}`}>
            <div className={assetStyles.heroSummaryHead}>
              <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>Recently advertised</span>
            </div>
            <div className={assetStyles.heroSummaryValueRow}>
              <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>{loading ? "—" : summary.totalAdverts}</strong>
            </div>
            <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
              <small className={leadStyles.leadOwnerSummaryText}>Matches this search.</small>
            </div>
          </article>

          <article className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardOpen}`}>
            <div className={assetStyles.heroSummaryHead}>
              <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>Advertisers</span>
            </div>
            <div className={assetStyles.heroSummaryValueRow}>
              <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>{loading ? "—" : summary.advertiserCount}</strong>
            </div>
            <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
              <small className={leadStyles.leadOwnerSummaryText}>Advertisers in these results.</small>
            </div>
          </article>

          <article className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardDone}`}>
            <div className={assetStyles.heroSummaryHead}>
              <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>Provinces</span>
            </div>
            <div className={assetStyles.heroSummaryValueRow}>
              <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>{loading ? "—" : summary.provinceCount}</strong>
            </div>
            <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
              <small className={leadStyles.leadOwnerSummaryText}>Provinces in these results.</small>
            </div>
          </article>
        </section>
      ) : null}

      <section
        className={`${assetStyles.toolbar} ${workspaceStyles.controlsRow} ${leadStyles.leadSearchToolbar} ${styles.parityToolbar}`}
        aria-label="Search recently advertised equipment"
      >
        <label className={`${assetStyles.searchWrap} ${workspaceStyles.searchField}`}>
          <SearchIcon className={assetStyles.searchIcon} />
          <input
            className={assetStyles.searchInput}
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={compactAppMode ? "Search recent adverts" : "Search equipment, advertiser, location or condition"}
            aria-label="Search recently advertised equipment"
          />
          {searchInput ? (
            <button type="button" className={assetStyles.clearSearchButton} onClick={() => setSearchInput("")} aria-label="Clear recently advertised search">
              <CloseIcon className={assetStyles.buttonIcon} />
            </button>
          ) : null}
        </label>

        <div className={leadStyles.leadToolbarActions}>
          <button
            type="button"
            className={`${assetStyles.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionNeutral} ${leadStyles.leadRefreshButton} ${styles.discoveryRefreshButton}`}
            onClick={() => setRefreshVersion((value) => value + 1)}
            disabled={loading}
          >
            <RefreshIcon className={`${assetStyles.buttonIcon} ${loading ? leadStyles.leadRefreshIconActive : ""}`} />
            <span>Refresh</span>
          </button>

        </div>
      </section>

      {error ? <div className={styles.errorPanel} role="alert">{error}</div> : null}

      {!loading && !error ? (
        compactAppMode ? (
          <div
            className={`${mobileStyles.overviewSectionHeading} ${styles.discoverySectionHeading}`}
            role="status"
            aria-live="polite"
            aria-label={`Showing ${pagination.rangeStart} to ${pagination.rangeEnd} of ${pagination.totalItems} recently advertised assets. Page ${pagination.page} of ${pagination.totalPages}.`}
          >
            <h2>Recently advertised</h2>
            <span aria-label={`${pagination.totalItems} recently advertised assets`}>{pagination.totalItems}</span>
          </div>
        ) : (
          <div
            className={leadStyles.leadResultSummary}
            role="status"
            aria-live="polite"
            aria-label={`Showing ${pagination.rangeStart} to ${pagination.rangeEnd} of ${pagination.totalItems} recently advertised assets. Page ${pagination.page} of ${pagination.totalPages}.`}
          >
            <span>Showing</span>
            <strong>{pagination.totalItems}</strong>
            <span>adverts for the current search</span>
          </div>
        )
      ) : null}

      <section
        className={compactAppMode ? `${mobileStyles.overviewList} ${styles.cardStack}` : leadStyles.leadStack}
        aria-label="Recently advertised equipment"
        aria-busy={loading}
      >
        {loading ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`} role="status" aria-live="polite">Loading recently advertised equipment...</div>
        ) : !error && adverts.length ? (
          adverts.map(renderAdvertCard)
        ) : !error ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`}>
            No Marketplace adverts match this search.
          </div>
        ) : null}
      </section>

      {!loading && !error && pagination.totalItems > 0 ? (
        <ListPagination label="Recently advertised pagination" page={pagination.page} pageCount={pagination.totalPages}
          onPageChange={setCurrentPage} disabled={loading}
          summary={<>Showing {pagination.rangeStart}–{pagination.rangeEnd} of {pagination.totalItems}</>} />
      ) : null}

      {selectedAdvert && renderExpanded(selectedAdvert)}
    </div>
  );
}

