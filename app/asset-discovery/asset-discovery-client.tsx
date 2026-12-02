"use client";
import { PageHelpHeading } from '../../components/PageHelp';
import DiscoveryAppDetails, { DiscoveryFacts, PhotoNotice } from '../../components/DiscoveryAppDetails';
import SettingsDetailIcon from '../../components/SettingsDetailIcon';
import ListPagination from '../../components/ListPagination';
import WorkspaceViewSwitch from "../../components/WorkspaceViewSwitch";
import RecentAdvertGallery from "../../components/RecentAdvertGallery";
import detailStyles from "../../components/DiscoveryDetails.module.css";
import { discoveryTitle, knownDetail } from "../../lib/discovery-display";
import { useWebsiteStyles } from '../../components/useWebsiteStyles';
import website_dealerStyles from '../../components/website-styles/DealerControls.module.css';
import website_mobileStyles from '../../components/website-styles/FieldManagerControls.module.css';

import DropdownOverlay from '../../components/DropdownOverlay';
import { useEffect, useMemo, useRef, useState } from "react";
import {
  workspaceStyles,
} from "../../components/WorkspacePrimitives";
import LeadPhotoViewerModal from "../../components/LeadPhotoViewerModal";
import documentStyles from "../documents/page.module.css";
import assetStyles from "../asset-register/page.module.css";
import leadStyles from "../leads/page.module.css";
import native_mobileStyles from "../../components/manager/mobile.module.css";
import styles from "./page.module.css";
import accountStyles from "../account/page.module.css";
import native_dealerStyles from "../dealer/dealer.module.css";
import RecentlyAdvertisedClient from "./recently-advertised-client";

type EnquiryStatus = "pending" | "approved" | "temporarily_denied";
type RenewalTiming = "overdue" | "next_30_days" | "next_6_months" | "later";

type AssetDiscoveryAsset = {
  id: string;
  type: string;
  brand: string;
  model: string;
  year: string;
  usage: string;
  condition: string;
  province: string;
  renewalWindow: string;
  renewalTiming: RenewalTiming | null;
  enquiryId: string | null;
  enquiryStatus: EnquiryStatus | null;
  requestAgainAtIso: string | null;
  approvedAtIso: string | null;
};

type Option = {
  value: string;
  label: string;
  count: number;
};

type DiscoverySummary = {
  totalAssets: number;
  typeCount: number;
  provinceCount: number;
  dueSoonCount: number;
  overdueCount: number;
};

type DiscoveryPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

type ListResponse = {
  ok: boolean;
  access?: DiscoveryAccess;
  assets?: AssetDiscoveryAsset[];
  provinceOptions?: Option[];
  typeOptions?: Option[];
  summary?: DiscoverySummary;
  pagination?: DiscoveryPagination;
  error?: string;
};

type DiscoveryAccess = {
  accountType: "owner" | "dealer" | "licensing" | "public";
  canBrowse: boolean;
  canContact?: boolean;
  participationEnabled: boolean;
  eligibleAssetCount: number;
  reason:
    | "allowed"
    | "participation_disabled"
    | "no_eligible_assets"
    | "public_preview";
};

type DiscoveryAssetDetails = {
  asset: Pick<
    AssetDiscoveryAsset,
    "id" | "type" | "brand" | "model" | "year" | "usage" | "condition" | "province" | "renewalWindow"
  >;
  enquiryId: string | null;
  enquiryStatus: EnquiryStatus | null;
  photosUnlocked: boolean;
  contactUnlocked: boolean;
  accessSource: "approved_enquiry" | "dealer_share" | null;
  photoUrls: string[];
  ownerContact: DiscoveryContact | null;
};

type EnquiryResponse = {
  ok: boolean;
  enquiry?: {
    id: string;
    status: EnquiryStatus;
    requestAgainAtIso: string | null;
    approvedAtIso?: string | null;
  };
  error?: string;
};

type Notice = {
  tone: "success" | "error";
  message: string;
};

type DiscoveryContact = {
  name: string;
  businessName: string;
  phone: string;
  email: string;
  location: string;
};

type IconProps = {
  className?: string;
};

type DiscoveryPhotoModal = {
  assetId: string;
  title: string;
  urls: string[];
  index: number;
};

const SEARCH_DEBOUNCE_MS = 250;
const DISCOVERY_PAGE_SIZE = 10;
const DISCOVERY_PAGE_SIZE_OPTIONS = [10, 25, 50] as const;
type DiscoveryPageSize = (typeof DISCOVERY_PAGE_SIZE_OPTIONS)[number];

const EMPTY_SUMMARY: DiscoverySummary = {
  totalAssets: 0,
  typeCount: 0,
  provinceCount: 0,
  dueSoonCount: 0,
  overdueCount: 0,
};

const EMPTY_PAGINATION: DiscoveryPagination = {
  page: 1,
  pageSize: DISCOVERY_PAGE_SIZE,
  totalItems: 0,
  totalPages: 1,
  rangeStart: 0,
  rangeEnd: 0,
  hasPreviousPage: false,
  hasNextPage: false,
};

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

function WhatsAppIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.25a8.55 8.55 0 0 0-7.26 13.05l-1.06 3.9 4.04-1.02A8.55 8.55 0 1 0 12 3.25Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.55 7.65c.22-.48.45-.5.68-.5h.6c.2 0 .43.05.57.38l.78 1.82c.1.27.08.5-.08.72l-.42.53c-.1.12-.13.28-.05.43.48.9 1.35 1.78 2.34 2.34.15.08.3.05.43-.05l.53-.42c.22-.17.45-.2.72-.08l1.82.78c.33.13.38.37.38.57v.6c0 .23-.02.47-.5.68-.5.22-1.14.34-1.9.24-2.28-.32-5.83-3.86-6.15-6.15-.1-.76.02-1.4.25-1.9Z" fill="currentColor" />
    </svg>
  );
}

function SettingsIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.09a2 2 0 0 1 1 1.74v.5a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function DiscoveryParticipationIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="21" cy="21" r="12.5" fill="currentColor" opacity="0.08" />
      <circle cx="21" cy="21" r="12.5" />
      <path d="m30.3 30.3 8.2 8.2" strokeWidth="3.2" />
      <path d="m21 15.3 5.4 3.2v6.3L21 28l-5.4-3.2v-6.3l5.4-3.2Z" fill="currentColor" opacity="0.12" />
      <path d="m15.6 18.5 5.4 3.3 5.4-3.3M21 21.8V28" />
    </svg>
  );
}

function CloseIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="M6 6l12 12" />
    </svg>
  );
}

function StatusCheckIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 2.6 2.6L16.5 9" />
    </svg>
  );
}

function ChevronDownIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

function ChevronLeftIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function cleanText(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanPhoneForWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.startsWith("27")
    ? digits
    : digits.startsWith("0")
      ? `27${digits.slice(1)}`
      : digits;
  return /^[1-9]\d{7,14}$/.test(normalized) && !/^270+$/.test(normalized)
    ? normalized
    : "";
}

function ownerWhatsAppHref(
  contact: DiscoveryContact,
  asset: Pick<AssetDiscoveryAsset, "brand" | "model">,
): string {
  const phone = cleanPhoneForWhatsApp(contact.phone);
  if (!phone) return "";
  const ownerName = cleanText(contact.businessName || contact.name) || "there";
  const assetName = [cleanText(asset.brand), cleanText(asset.model)].filter(Boolean).join(" ") || "equipment";
  const message = `Hi ${ownerName}, I am contacting you through Aim4price about your ${assetName}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";

  return new Intl.DateTimeFormat("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(time));
}

function contactAccessExpiry(value: string | null | undefined): string {
  if (!value) return "";
  const approvedAt = new Date(value);
  if (!Number.isFinite(approvedAt.getTime())) return "";
  approvedAt.setMonth(approvedAt.getMonth() + 3);
  return formatDate(approvedAt.toISOString());
}

function normalizeDiscoveryPageSize(value: string): DiscoveryPageSize {
  const numeric = Number(value);
  return (
    DISCOVERY_PAGE_SIZE_OPTIONS.find((option) => option === numeric) ??
    DISCOVERY_PAGE_SIZE
  );
}

function assetDisplayName(asset: AssetDiscoveryAsset): string {
  return discoveryTitle(asset.brand, asset.model, asset.type);
}

function dealerAssetMeta(asset: AssetDiscoveryAsset): string {
  return [asset.year, asset.usage, asset.condition].map(knownDetail).filter(Boolean).join(" • ");
}

function temporaryDenialExpired(asset: AssetDiscoveryAsset): boolean {
  if (asset.enquiryStatus !== "temporarily_denied" || !asset.requestAgainAtIso)
    return false;
  const retryTime = Date.parse(asset.requestAgainAtIso);
  return Number.isFinite(retryTime) && retryTime <= Date.now();
}

function statusPillLabel(asset: AssetDiscoveryAsset): string {
  if (asset.enquiryStatus === "approved") return "Access approved";
  if (asset.enquiryStatus === "pending") return "Awaiting approval";
  if (
    asset.enquiryStatus === "temporarily_denied" &&
    !temporaryDenialExpired(asset)
  )
    return "Access declined";
  return "Approval required";
}

function ownerAccessDescription(asset: AssetDiscoveryAsset, photosUnlocked: boolean) {
  if (asset.enquiryStatus === "approved") return "The owner has approved access. No contact details are available.";
  const subject = photosUnlocked ? "contact details" : "photos and contact details";
  if (asset.enquiryStatus === "temporarily_denied" && !temporaryDenialExpired(asset)) {
    const retryDate = formatDate(asset.requestAgainAtIso);
    return retryDate
      ? <>You can request {subject} again after <time dateTime={asset.requestAgainAtIso ?? undefined}>{retryDate}</time>.</>
      : `The owner declined your request to view ${subject}.`;
  }
  if (asset.enquiryStatus === "pending") return `The owner is reviewing your request to view ${subject}.`;
  return `Request the owner’s approval to view ${subject}.`;
}

function canEnquire(asset: AssetDiscoveryAsset): boolean {
  if (!asset.enquiryStatus) return true;
  return (
    asset.enquiryStatus === "temporarily_denied" &&
    temporaryDenialExpired(asset)
  );
}

function enquiryPriority(asset: AssetDiscoveryAsset): number {
  if (asset.enquiryStatus === "approved") return 0;
  if (asset.enquiryStatus === "pending") return 1;
  return 2;
}

function sortAssetsByEnquiryPriority(
  assets: AssetDiscoveryAsset[],
): AssetDiscoveryAsset[] {
  return assets
    .map((asset, index) => ({ asset, index }))
    .sort(
      (left, right) =>
        enquiryPriority(left.asset) - enquiryPriority(right.asset) ||
        left.index - right.index,
    )
    .map(({ asset }) => asset);
}

export default function AssetDiscoveryClient({
  dealerAppMode = false,
  ownerAppMode = false,
  initialOpenAssetId = "",
  initialView = "discovery",
  allowRecentAdverts = true,
}: {
  dealerAppMode?: boolean;
  ownerAppMode?: boolean;
  initialOpenAssetId?: string;
  initialView?: "discovery" | "recently-advertised";
  allowRecentAdverts?: boolean;
} = {}) {
  const mobileStyles = useWebsiteStyles(native_mobileStyles, website_mobileStyles);
  const dealerStyles = useWebsiteStyles(native_dealerStyles, website_dealerStyles);

  const compactAppMode = dealerAppMode || ownerAppMode;
  const requestedOpenAssetId = cleanText(initialOpenAssetId);
  const [activeDiscoveryView, setActiveDiscoveryView] = useState<
    "discovery" | "recently-advertised"
  >(
    allowRecentAdverts &&
      !requestedOpenAssetId &&
      initialView === "recently-advertised"
      ? "recently-advertised"
      : "discovery",
  );
  const preparedOpenAssetIdRef = useRef("");
  const autoOpenedAssetIdRef = useRef("");
  const [assets, setAssets] = useState<AssetDiscoveryAsset[]>([]);
  const [provinceOptions, setProvinceOptions] = useState<Option[]>([]);
  const [typeOptions, setTypeOptions] = useState<Option[]>([]);
  const [province, setProvince] = useState("all");
  const [type, setType] = useState("all");
  const [summary, setSummary] = useState<DiscoverySummary>(EMPTY_SUMMARY);
  const [pagination, setPagination] =
    useState<DiscoveryPagination>(EMPTY_PAGINATION);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [openFilter, setOpenFilter] = useState<"type" | "province" | "pageSize" | null>(null);
  const settingsDialogRef = useRef<HTMLElement | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [showParticipationExclusions, setShowParticipationExclusions] =
    useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] =
    useState<DiscoveryPageSize>(DISCOVERY_PAGE_SIZE);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [processingAssetIds, setProcessingAssetIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [access, setAccess] = useState<DiscoveryAccess | null>(null);
  const [isUpdatingParticipation, setIsUpdatingParticipation] = useState(false);
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);
  const [detailsByAssetId, setDetailsByAssetId] = useState<
    Record<string, DiscoveryAssetDetails>
  >({});

  const [photoModal, setPhotoModal] = useState<DiscoveryPhotoModal | null>(
    null,
  );
  const [detailsErrorByAssetId, setDetailsErrorByAssetId] = useState<
    Record<string, string>
  >({});
  const [loadingDetailsAssetId, setLoadingDetailsAssetId] = useState<
    string | null
  >(null);
  const detailsRequest = useRef(0);

  const privateDiscoveryAccess =
    access?.accountType !== "public" && Boolean(access?.canContact);

  useEffect(() => {
    if ((!allowRecentAdverts) && activeDiscoveryView !== "discovery") {
      setActiveDiscoveryView("discovery");
    }
  }, [activeDiscoveryView, allowRecentAdverts]);

  useEffect(() => {
    if (
      !requestedOpenAssetId ||
      preparedOpenAssetIdRef.current === requestedOpenAssetId
    ) {
      return;
    }

    preparedOpenAssetIdRef.current = requestedOpenAssetId;
    autoOpenedAssetIdRef.current = "";
    setProvince("all");
    setType("all");
    setSearchInput("");
    setSearch("");

    setCurrentPage(1);
  }, [requestedOpenAssetId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setCurrentPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!isSettingsModalOpen) return undefined;
    const previousFocus = document.activeElement as HTMLElement | null;
    settingsDialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isUpdatingParticipation) {
        setOpenFilter(null);

        setIsSettingsModalOpen(false);
      }
      if (event.key === "Tab") {
        const controls = settingsDialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]');
        const first = controls?.[0];
        const last = controls?.[controls.length - 1];
        if (!first || !last) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === settingsDialogRef.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      previousFocus?.focus();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isSettingsModalOpen, isUpdatingParticipation]);

  useEffect(() => {
    if (!openFilter) return undefined;

    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-discovery-filter="true"]')) {
        setOpenFilter(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenFilter(null);
    };

    document.addEventListener("mousedown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [openFilter]);

  useEffect(() => {
    if (activeDiscoveryView !== "discovery") return undefined;

    let mounted = true;
    const params = new URLSearchParams();
    if (compactAppMode && province !== "all") params.set("province", province);
    if (compactAppMode && type !== "all") params.set("type", type);
    if (search) params.set("search", search);
    if (requestedOpenAssetId) {
      params.set("focusAssetId", requestedOpenAssetId);
    }
    params.set("page", String(currentPage));
    params.set("pageSize", String(pageSize));

    async function loadAssets() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(
          `/api/asset-discovery?${params.toString()}`,
          {
            credentials: "include",
            cache: "no-store",
          },
        );
        const data = (await response.json()) as ListResponse;

        if (!response.ok || !data.ok) {
          throw new Error(data.error || "Failed to load Asset Discovery.");
        }

        if (!mounted) return;
        const nextAssets = Array.isArray(data.assets) ? data.assets : [];
        const nextAccess = data.access ?? null;

        // A session can expire while this client remains mounted. Clear every
        // privileged cache in the same update that changes the viewer to a
        // public or otherwise non-contactable account so stale contact details
        // and photos cannot remain in the DOM.
        if (
          !nextAccess?.canContact ||
          nextAccess.accountType === "public"
        ) {
          setExpandedAssetId(null);
          detailsRequest.current += 1;
          setDetailsByAssetId({});

          setPhotoModal(null);
          setDetailsErrorByAssetId({});
          setLoadingDetailsAssetId(null);
        }

        setAccess(nextAccess);
        setAssets(nextAssets);
        setProvinceOptions(
          Array.isArray(data.provinceOptions) ? data.provinceOptions : [],
        );
        setTypeOptions(Array.isArray(data.typeOptions) ? data.typeOptions : []);
        setSummary(data.summary ?? EMPTY_SUMMARY);
        setPagination(data.pagination ?? EMPTY_PAGINATION);
        if (data.pagination && data.pagination.page !== currentPage) {
          setCurrentPage(data.pagination.page);
        }

        const requestedAsset = requestedOpenAssetId
          ? nextAssets.find((asset) => asset.id === requestedOpenAssetId)
          : undefined;
        if (
          requestedAsset &&
          autoOpenedAssetIdRef.current !== requestedOpenAssetId
        ) {
          autoOpenedAssetIdRef.current = requestedOpenAssetId;
          void toggleAssetDetails(requestedAsset, data.access);
        }
      } catch (loadError) {
        if (!mounted) return;
        setAccess(null);
        setAssets([]);
        setSummary(EMPTY_SUMMARY);
        setPagination(EMPTY_PAGINATION);
        setExpandedAssetId(null);
        detailsRequest.current += 1;
        setDetailsByAssetId({});

        setPhotoModal(null);
        setDetailsErrorByAssetId({});
        setLoadingDetailsAssetId(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load Asset Discovery.",
        );
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadAssets();

    return () => {
      mounted = false;
    };
  }, [
    currentPage,
    pageSize,
    province,
    type,
    compactAppMode,
    refreshVersion,
    requestedOpenAssetId,
    search,
    activeDiscoveryView,
  ]);

  function handleSearchChange(value: string) {
    setSearchInput(value);
  }

  function handleTypeChange(value: string) {
    setType(value);
    setCurrentPage(1);
  }

  function handleProvinceChange(value: string) {
    setProvince(value);
    setCurrentPage(1);
  }

  function refreshAssets() {
    setRefreshVersion((current) => current + 1);
  }

  async function updateOwnerDiscoveryParticipation(enabled: boolean) {
    if (isUpdatingParticipation) return;
    setIsUpdatingParticipation(true);
    setNotice(null);

    try {
      const response = await fetch("/api/asset-discovery/participation", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        access?: DiscoveryAccess;
        error?: string;
      } | null;
      if (!response.ok || !payload?.ok || !payload.access) {
        throw new Error(
          payload?.error || "Failed to update Discovery participation.",
        );
      }

      setAccess(payload.access);
      setExpandedAssetId(null);
      detailsRequest.current += 1;
      setDetailsByAssetId({});
      setDetailsErrorByAssetId({});
      setIsSettingsModalOpen(false);
      setNotice({
        tone: "success",
        message: enabled
          ? "Discovery participation enabled."
          : "Discovery disabled. Your assets were removed from Discovery, but remain safely saved in your Asset Register.",
      });
      setRefreshVersion((current) => current + 1);
    } catch (cause) {
      setNotice({
        tone: "error",
        message:
          cause instanceof Error
            ? cause.message
            : "Failed to update Discovery participation.",
      });
    } finally {
      setIsUpdatingParticipation(false);
    }
  }

  async function toggleAssetDetails(
    asset: AssetDiscoveryAsset,
    accessOverride?: DiscoveryAccess,
  ) {
    if (expandedAssetId === asset.id) {
      setExpandedAssetId(null);
      return;
    }

    const request = ++detailsRequest.current;
    setNotice(null);
    setExpandedAssetId(asset.id);

    const effectiveAccess = accessOverride ?? access;
    if (effectiveAccess?.accountType === "public") {
      setDetailsByAssetId((current) => ({
        ...current,
        [asset.id]: {
          asset: {
            id: asset.id,
            type: asset.type,
            brand: asset.brand,
            model: asset.model,
            year: asset.year,
            usage: asset.usage,
            condition: asset.condition,
            province: asset.province,
            renewalWindow: "",
          },
          enquiryId: null,
          enquiryStatus: null,
          photosUnlocked: false,
          contactUnlocked: false,
          accessSource: null,
          photoUrls: [],
          ownerContact: null,
        },
      }));
      setLoadingDetailsAssetId(null);
      setDetailsErrorByAssetId((current) => {
        const next = { ...current };
        delete next[asset.id];
        return next;
      });
      return;
    }

    setLoadingDetailsAssetId(asset.id);
    setDetailsErrorByAssetId((current) => {
      const next = { ...current };
      delete next[asset.id];
      return next;
    });

    try {
      const response = await fetch(
        `/api/asset-discovery/assets/${encodeURIComponent(asset.id)}/details`,
        {
          credentials: "include",
          cache: "no-store",
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        details?: DiscoveryAssetDetails;
        error?: string;
      } | null;
      if (request !== detailsRequest.current) return;
      if (!response.ok || !payload?.ok || !payload.details) {
        throw new Error(payload?.error || "Asset details are not available.");
      }

      const details = payload.details;
      setDetailsByAssetId({ [asset.id]: details });
      setAssets(current => current.map(item => item.id === asset.id
        ? { ...item, enquiryStatus: details.enquiryStatus, enquiryId: details.enquiryId }
        : item));

    } catch (cause) {
      if (request !== detailsRequest.current) return;
      setDetailsByAssetId((current) => {
        const next = { ...current };
        delete next[asset.id];
        return next;
      });
      setDetailsErrorByAssetId((current) => ({
        ...current,
        [asset.id]:
          cause instanceof Error
            ? cause.message
            : "Asset details are not available.",
      }));
    } finally {
      if (request === detailsRequest.current) setLoadingDetailsAssetId((current) =>
        current === asset.id ? null : current,
      );
    }
  }

  function renderDealerFilter(
    filterKey: "type" | "province",
    value: string,
    options: Option[],
    allLabel: string,
    ariaLabel: string,
    onChange: (nextValue: string) => void,
  ) {
    const isOpen = openFilter === filterKey;
    const selectedOption = options.find((option) => option.value === value);
    const selectedLabel = selectedOption
      ? `${selectedOption.label} (${selectedOption.count})`
      : allLabel;

    return (
      <div
        className={`${styles.customFilter} ${isOpen ? styles.customFilterOpen : ""}`}
        data-discovery-filter="true"
      >
        <button
          type="button"
          className={styles.customFilterButton}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() =>
            setOpenFilter((current) => (current === filterKey ? null : filterKey))
          }
        >
          <span>{selectedLabel}</span>
          <ChevronDownIcon className={styles.customFilterChevron} />
        </button>

        {isOpen ? (
          <DropdownOverlay className={styles.customFilterMenu} role="listbox" aria-label={ariaLabel}>
            <button
              type="button"
              className={`${styles.customFilterOption} ${value === "all" ? styles.customFilterOptionSelected : ""}`}
              role="option"
              aria-selected={value === "all"}
              onClick={() => {
                onChange("all");
                setOpenFilter(null);
              }}
            >
              <span>{allLabel}</span>
              {value === "all" ? <strong>✓</strong> : null}
            </button>
            {options.map((option) => {
              const isSelected = value === option.value;
              return (
                <button
                  type="button"
                  key={`${filterKey}-${option.value}`}
                  className={`${styles.customFilterOption} ${isSelected ? styles.customFilterOptionSelected : ""}`}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(option.value);
                    setOpenFilter(null);
                  }}
                >
                  <span>{option.label}</span>
                  <small>{option.count}</small>
                  {isSelected ? <strong>✓</strong> : null}
                </button>
              );
            })}
          </DropdownOverlay>
        ) : null}
      </div>
    );
  }

  function handlePageSizeChange(value: string) {
    setPageSize(normalizeDiscoveryPageSize(value));
    setCurrentPage(1);
  }

  function goToPage(nextPage: number) {
    const safePage = Math.min(Math.max(1, nextPage), pagination.totalPages);
    setCurrentPage(safePage);
  }

  async function handleEnquire(asset: AssetDiscoveryAsset) {
    if (!canEnquire(asset) || processingAssetIds.has(asset.id)) return;

    setNotice(null);
    setProcessingAssetIds((current) => new Set(current).add(asset.id));

    try {
      const response = await fetch("/api/asset-discovery", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          assetId: asset.id,
          message: "",
        }),
      });
      const data = (await response.json()) as EnquiryResponse;

      if (!response.ok || !data.ok || !data.enquiry) {
        throw new Error(data.error || "Failed to send enquiry.");
      }

      setAssets((current) =>
        sortAssetsByEnquiryPriority(
          current.map((item) =>
            item.id === asset.id
              ? {
                  ...item,
                  enquiryId: data.enquiry?.id ?? item.enquiryId,
                  enquiryStatus: data.enquiry?.status ?? item.enquiryStatus,
                  requestAgainAtIso:
                    data.enquiry?.requestAgainAtIso ?? item.requestAgainAtIso,
                  approvedAtIso:
                    data.enquiry?.approvedAtIso ?? item.approvedAtIso,
                }
              : item,
          ),
        ),
      );
      setNotice({
        tone: "success",
        message:
          "Access request sent. The owner will be asked if they are interested in selling.",
      });
    } catch (submitError) {
      setNotice({
        tone: "error",
        message:
          submitError instanceof Error
            ? submitError.message
            : "Failed to send enquiry.",
      });
    } finally {
      setProcessingAssetIds((current) => {
        const next = new Set(current);
        next.delete(asset.id);
        return next;
      });
    }
  }

  async function handleRetractEnquiry(asset: AssetDiscoveryAsset) {
    if (
      asset.enquiryStatus !== "pending" ||
      !asset.enquiryId ||
      processingAssetIds.has(asset.id)
    ) {
      return;
    }

    setNotice(null);
    setProcessingAssetIds((current) => new Set(current).add(asset.id));

    try {
      const response = await fetch(
        `/api/asset-discovery/enquiries/${encodeURIComponent(asset.enquiryId)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to retract enquiry.");
      }

      setAssets((current) =>
        sortAssetsByEnquiryPriority(
          current.map((item) =>
            item.id === asset.id
              ? {
                  ...item,
                  enquiryId: null,
                  enquiryStatus: null,
                  requestAgainAtIso: null,
                  approvedAtIso: null,
                }
              : item,
          ),
        ),
      );
      setNotice({
        tone: "success",
        message: "Enquiry retracted.",
      });
    } catch (retractError) {
      setNotice({
        tone: "error",
        message:
          retractError instanceof Error
            ? retractError.message
            : "Failed to retract enquiry.",
      });
    } finally {
      setProcessingAssetIds((current) => {
        const next = new Set(current);
        next.delete(asset.id);
        return next;
      });
    }
  }

  function renderDiscoveryOutcome(asset: AssetDiscoveryAsset) {
    const tone = asset.enquiryStatus === "approved" ? detailStyles.approved
      : asset.enquiryStatus === "pending" ? detailStyles.pending : "";
    return <span className={`${detailStyles.badge} ${tone}`}>{statusPillLabel(asset)}</span>;
  }

  function renderContact(asset: AssetDiscoveryAsset, details: DiscoveryAssetDetails) {
    const contact = privateDiscoveryAccess && details.contactUnlocked && details.ownerContact;
    const busy = processingAssetIds.has(asset.id);
    if (contact) {
      const whatsapp = ownerWhatsAppHref(contact, asset);
      return <section className={detailStyles.ownerCard} aria-label="Owner contact">
        <div className={detailStyles.ownerIdentity}>
          <span className={detailStyles.ownerIcon}><SettingsDetailIcon name={contact.businessName ? "business" : "person"} /></span>
          <div>
            <span className={detailStyles.ownerLabel}>Owner contact</span>
            <h3>{contact.businessName || contact.name || "Asset owner"}</h3>
            {contact.location && <p>{contact.location}</p>}
          </div>
        </div>
        {(contact.phone || contact.email) && <div className={detailStyles.contactLinks}>
          {contact.phone && <a href={`tel:${contact.phone}`} aria-label={`Call owner at ${contact.phone}`}>
            <SettingsDetailIcon name="phone" /><span>{contact.phone}</span>
          </a>}
          {contact.email && <a href={`mailto:${contact.email}`} aria-label={`Email owner at ${contact.email}`}>
            <SettingsDetailIcon name="email" /><span>{contact.email}</span>
          </a>}
        </div>}
        {whatsapp && <a className={`${detailStyles.primary} ${detailStyles.whatsapp}`} href={whatsapp}
          target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <WhatsAppIcon className={styles.contactActionIcon} />WhatsApp owner
        </a>}
        {asset.approvedAtIso && <p className={detailStyles.accessUntil}>Access until {contactAccessExpiry(asset.approvedAtIso)}</p>}
      </section>;
    }
    return <section className={detailStyles.accessSummary} aria-label="Owner access">
      <span className={detailStyles.ownerIcon}><SettingsDetailIcon name={asset.enquiryStatus === "approved" ? "approvals" : "lock"} /></span>
      <div className={detailStyles.accessCopy}>
        <h3>{statusPillLabel(asset)}</h3>
        <p>{ownerAccessDescription(asset, details.photosUnlocked)}</p>
        {details.accessSource === "dealer_share" && <p>Photos are available through your existing asset share.</p>}
      </div>
      <div className={detailStyles.actions}>
        {access?.accountType === "public"
          ? <a className={detailStyles.primary} href="/auth">Sign in to contact</a>
          : privateDiscoveryAccess && asset.enquiryStatus === "pending" && asset.enquiryId
            ? <button type="button" className={detailStyles.secondary} disabled={busy} onClick={() => void handleRetractEnquiry(asset)}>
                {busy ? "Retracting…" : "Retract request"}
              </button>
            : privateDiscoveryAccess && canEnquire(asset)
              ? <button type="button" className={detailStyles.primary} disabled={busy} onClick={() => void handleEnquire(asset)}>
                  {busy ? "Sending…" : "Request access"}
                </button>
              : null}
      </div>
    </section>;
  }

  function renderOpenControl(asset: AssetDiscoveryAsset) {
    const isExpanded = expandedAssetId === asset.id;
    return (
      <button
        type="button"
        className={documentStyles.disclosureAction}
        onClick={() => void toggleAssetDetails(asset)}
        aria-haspopup="dialog"
        aria-expanded={isExpanded}
        aria-controls={`discovery-details-${asset.id}`}
        aria-label={`Open ${assetDisplayName(asset)} details`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        Open
      </button>
    );
  }

  function openDiscoveryPhotoModal(
    asset: AssetDiscoveryAsset,
    photoUrls: string[],
    index: number,
  ) {
    if (!privateDiscoveryAccess || !photoUrls.length) return;
    setPhotoModal({
      assetId: asset.id,
      title: assetDisplayName(asset),
      urls: [...photoUrls],
      index: Math.min(Math.max(index, 0), photoUrls.length - 1),
    });
  }

  function renderExpandedAsset(asset: AssetDiscoveryAsset) {
    const details = detailsByAssetId[asset.id];
    const detailsError = detailsErrorByAssetId[asset.id];
    const isLoading = loadingDetailsAssetId === asset.id;
    const photoUrls =
      privateDiscoveryAccess && details?.photosUnlocked
        ? details.photoUrls
        : [];


    const info = details?.asset || asset;
    return (
      <DiscoveryAppDetails id={`discovery-details-${asset.id}`} title={assetDisplayName(asset)}
        subtitle={[knownDetail(info.type), knownDetail(info.province)].filter(Boolean).join(" · ")}
        onClose={() => setExpandedAssetId(null)}>
        {isLoading ? <p role="status">Loading asset details…</p>
          : detailsError ? <p role="alert">{detailsError}</p>
          : details && <div className={detailStyles.assetBody}>
            <DiscoveryFacts facts={[["Year", knownDetail(info.year)], ["Usage", knownDetail(info.usage)], ["Condition", knownDetail(info.condition)]]} />
            <div className={photoUrls.length ? detailStyles.columns : detailStyles.single}>
              {photoUrls.length > 0
                ? <RecentAdvertGallery assetDetails compact={compactAppMode} id={`discovery-${asset.id}`}
                    title={assetDisplayName(asset)} urls={photoUrls} onOpen={index => openDiscoveryPhotoModal(asset, photoUrls, index)} />
                : details.photosUnlocked && <PhotoNotice />}
              {renderContact(asset, details)}
            </div>
            {notice && <div role={notice.tone === "error" ? "alert" : "status"} className={notice.tone === "error" ? styles.noticeError : styles.noticeSuccess}>{notice.message}</div>}
          </div>}
      </DiscoveryAppDetails>
    );
  }

  function renderPagination() {
    if (!pagination.totalItems) return null;

    const hasMultiplePages = pagination.totalPages > 1;
    const shouldShowPageSizeSelector =
      pagination.totalItems > DISCOVERY_PAGE_SIZE_OPTIONS[0];

    if (!hasMultiplePages && !shouldShowPageSizeSelector) return null;

    return (
      <ListPagination label="Asset Discovery pagination" page={pagination.page} pageCount={pagination.totalPages}
        pageSize={pageSize} pageSizeOptions={DISCOVERY_PAGE_SIZE_OPTIONS}
        onPageChange={goToPage} onPageSizeChange={(size) => { handlePageSizeChange(String(size)); setOpenFilter(null); }}
        disabled={loading} />
    );
  }

  function changeDiscoveryView(
    nextView: "discovery" | "recently-advertised",
  ) {
    if (nextView === "recently-advertised" && !allowRecentAdverts) return;
    setActiveDiscoveryView(nextView);
    setExpandedAssetId(null);
    setPhotoModal(null);
    setNotice(null);

    if (!compactAppMode && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextView === "recently-advertised") {
        url.searchParams.set("view", "recently-advertised");
        url.searchParams.delete("openAsset");
      } else {
        url.searchParams.delete("view");
      }
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }

  function renderDiscoveryHeader() {
    const advertised = activeDiscoveryView === "recently-advertised";
    return (
      <section className={compactAppMode ? `${mobileStyles.overviewIntro} ${styles.discoveryOverviewIntro}` : workspaceStyles.titlePanel}>
        <div className={styles.discoveryTitleRow}>
          <PageHelpHeading enabled={!compactAppMode} topic={advertised ? "recentAdverts" : "discovery"}><h1>{compactAppMode ? "Discover assets" : advertised ? "Recently advertised" : "Discover Assets"}</h1></PageHelpHeading>
          {allowRecentAdverts && !compactAppMode ? (
            <WorkspaceViewSwitch
              label={advertised ? "Browse available assets" : "View recent Marketplace adverts"}
              onClick={() => changeDiscoveryView(advertised ? "discovery" : "recently-advertised")}
            />
          ) : null}
        </div>
        {allowRecentAdverts && compactAppMode ? <nav className={styles.appBrowseTabs} aria-label="Discovery views">
          <button type="button" aria-pressed={!advertised} onClick={() => changeDiscoveryView('discovery')}>Available assets</button>
          <button type="button" aria-pressed={advertised} onClick={() => changeDiscoveryView('recently-advertised')}>Recent adverts</button>
        </nav> : null}
      </section>
    );
  }

  if (activeDiscoveryView === "recently-advertised" && allowRecentAdverts) {
    return (
      <section className={`${workspaceStyles.shell} ${styles.shell} ${compactAppMode ? `${dealerStyles.dealerDiscoverySurface} ${styles.compactAppSurface}` : ""}`}>
        {renderDiscoveryHeader()}
        <RecentlyAdvertisedClient compactAppMode={compactAppMode} />
      </section>
    );
  }

  if (
    access?.accountType === "owner" &&
    !access.canBrowse &&
    !loading
  ) {
    const participationDisabled =
      access.reason === "participation_disabled";

    return (
      <section
        className={`${workspaceStyles.shell} ${styles.shell}`}
        aria-label="Discovery participation required"
      >
        {renderDiscoveryHeader()}

        {notice ? (
          <div
            className={`${styles.notice} ${notice.tone === "success" ? styles.noticeSuccess : styles.noticeError}`}
          >
            {notice.message}
          </div>
        ) : null}

        <section className={styles.discoveryAccessPanel}>
          <div className={styles.discoveryAccessIcon} aria-hidden="true">
            <DiscoveryParticipationIcon
              className={styles.discoveryAccessIconGraphic}
            />
          </div>
          <div className={styles.discoveryAccessIntro}>
            <h2>
              {participationDisabled
                ? "Participate to browse Discovery"
                : "Add an eligible asset first"}
            </h2>
            <p>
              {participationDisabled
                ? "Join the owner-to-owner Discovery exchange. Your eligible machinery becomes discoverable while you browse assets shared by other participating owners."
                : "Participation is enabled, but Discovery needs at least one eligible Aim4price asset in your Asset Register before you can browse."}
            </p>
          </div>

          {participationDisabled ? (
            <div className={styles.discoveryAccessPrivacy}>
              <strong>Your details stay private.</strong>
              <span>
                No contact details are shared immediately. Every interested
                user must send a request, and you decide whether to approve it.
              </span>
            </div>
          ) : null}

          <div className={styles.discoveryAccessActions}>
            {participationDisabled ? (
              <>
                <button
                  type="button"
                  className={`${workspaceStyles.actionButton} ${workspaceStyles.actionGreen} ${styles.discoveryParticipationButton}`}
                  onClick={() =>
                    void updateOwnerDiscoveryParticipation(true)
                  }
                  disabled={isUpdatingParticipation}
                >
                  {isUpdatingParticipation
                    ? "Enabling…"
                    : "Enable Discovery participation"}
                  <ChevronRightIcon
                    className={styles.discoveryParticipationButtonIcon}
                  />
                </button>
                <button
                  type="button"
                  className={`${workspaceStyles.actionButton} ${workspaceStyles.actionNeutral} ${styles.discoveryExclusionsButton}`}
                  onClick={() =>
                    setShowParticipationExclusions((current) => !current)
                  }
                  aria-expanded={showParticipationExclusions}
                  aria-controls="discovery-participation-exclusions"
                >
                  {showParticipationExclusions
                    ? "Hide exclusions"
                    : "View exclusions"}
                  <ChevronDownIcon
                    className={`${styles.buttonIcon} ${showParticipationExclusions ? styles.discoveryExclusionsChevronOpen : ""}`}
                  />
                </button>
              </>
            ) : (
              <>
                <a
                  href={ownerAppMode ? "/owner-app/assets" : "/asset-register"}
                  className={`${workspaceStyles.actionButton} ${workspaceStyles.actionGreen}`}
                >
                  Open Asset Register
                </a>
                <a
                  href={ownerAppMode ? "/owner-app/valuation" : "/valuation"}
                  className={`${workspaceStyles.actionButton} ${workspaceStyles.actionNeutral}`}
                >
                  Value My Asset
                </a>
              </>
            )}
          </div>

          {participationDisabled && showParticipationExclusions ? (
            <div
              id="discovery-participation-exclusions"
              className={styles.discoveryExclusions}
            >
              <strong>Assets not included in Discovery</strong>
              <ul>
                <li>Property, land and buildings</li>
                <li>Fixed improvements and property-related structures</li>
                <li>Manual or unclassified entries</li>
                <li>Tools and small loose equipment</li>
              </ul>
            </div>
          ) : null}

          <small>
            Discovery includes eligible machinery and equipment only. Recently
            advertised Marketplace equipment is available through the separate
            view above; maintenance sharing remains separate.
          </small>
        </section>
      </section>
    );
  }

  const selectedAsset = assets.find(asset => asset.id === expandedAssetId);
  return (
    <section className={`${workspaceStyles.shell} ${styles.shell} ${compactAppMode ? `${dealerStyles.dealerDiscoverySurface} ${styles.compactAppSurface}` : ""}`}>
      {renderDiscoveryHeader()}

      <section
        className={styles.controlsPanel}
        aria-label="Asset Discovery controls"
      >
        {!compactAppMode ? (
          <section
            className={`${assetStyles.summaryRow} ${assetStyles.heroSummaryRow} ${leadStyles.leadSummaryRow}`}
            aria-label="Asset Discovery summary"
          >
            <article
              className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardNew}`}
            >
              <div className={assetStyles.heroSummaryHead}>
                <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>
                  {"Available assets"}
                </span>
              </div>
              <div className={assetStyles.heroSummaryValueRow}>
                <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>
                  {summary.totalAssets}
                </strong>
              </div>
              <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
                <small className={leadStyles.leadOwnerSummaryText}>
                  Matching the current search and filters.
                </small>
              </div>
            </article>

            <article
              className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardOpen}`}
            >
              <div className={assetStyles.heroSummaryHead}>
                <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>
                  {"Asset types"}
                </span>
              </div>
              <div className={assetStyles.heroSummaryValueRow}>
                <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>
                  {summary.typeCount}
                </strong>
              </div>
              <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
                <small className={leadStyles.leadOwnerSummaryText}>
                  {"Asset families represented in these results."}
                </small>
              </div>
            </article>

            <article
              className={`${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${leadStyles.leadOwnerSummaryCardDone}`}
            >
              <div className={assetStyles.heroSummaryHead}>
                <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>
                  {"Provinces"}
                </span>
              </div>
              <div className={assetStyles.heroSummaryValueRow}>
                <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>
                  {summary.provinceCount}
                </strong>
              </div>
              <div className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
                <small className={leadStyles.leadOwnerSummaryText}>
                  {"Saved owner provinces represented."}
                </small>
              </div>
            </article>
          </section>
        ) : null}

        {compactAppMode ? (
          <section
            className={`${workspaceStyles.controlsRow} ${styles.toolbar}`}
            aria-label="Search Asset Discovery"
          >
            <label className={`${mobileStyles.overviewSearch} ${workspaceStyles.searchField} ${styles.searchBox} ${styles.discoveryOverviewSearch}`}>
              <SearchIcon className={styles.searchIcon} />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search brand, model or type"
                aria-label="Search Asset Discovery"
              />
              {searchInput ? (
                <button
                  type="button"
                  className={styles.clearSearchButton}
                  onClick={() => handleSearchChange("")}
                  aria-label="Clear Discovery search"
                >
                  <CloseIcon className={styles.buttonIcon} />
                </button>
              ) : null}
            </label>

            <div className={styles.discoveryFilterRow}>
              {renderDealerFilter(
                "type",
                type,
                typeOptions,
                "All types",
                "Filter by asset type",
                handleTypeChange,
              )}

              {renderDealerFilter(
                "province",
                province,
                provinceOptions,
                "All provinces",
                "Filter by province",
                handleProvinceChange,
              )}
            </div>
          </section>
        ) : (
          <div
            className={`${assetStyles.toolbar} ${workspaceStyles.controlsRow} ${leadStyles.leadSearchToolbar} ${styles.parityToolbar}`}
            aria-label="Search Asset Discovery"
          >
            <label className={`${assetStyles.searchWrap} ${workspaceStyles.searchField}`}>
              <SearchIcon className={assetStyles.searchIcon} />
              <input
                className={assetStyles.searchInput}
                type="search"
                value={searchInput}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search by type, brand, model, year, usage, condition or province"
                aria-label="Search Asset Discovery"
              />

              {searchInput ? (
                <button
                  type="button"
                  className={assetStyles.clearSearchButton}
                  onClick={() => handleSearchChange("")}
                  aria-label="Clear Discovery search"
                >
                  <CloseIcon className={assetStyles.buttonIcon} />
                </button>
              ) : null}
            </label>

            <div className={leadStyles.leadToolbarActions}>
              <button
                type="button"
                className={`${assetStyles.secondaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionNeutral} ${leadStyles.leadRefreshButton} ${styles.discoveryRefreshButton} ${access?.accountType === "owner" ? styles.ownerDiscoveryRefreshButton : ""}`}
                onClick={refreshAssets}
                disabled={loading}
              >
                <RefreshIcon className={`${assetStyles.buttonIcon} ${loading ? leadStyles.leadRefreshIconActive : ""}`} />
                <span>Refresh</span>
              </button>

              {access?.accountType === "owner" ? (
                <button
                  type="button"
                  className={`${assetStyles.primaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionGreen} ${styles.discoverySettingsButton}`}
                  onClick={() => setIsSettingsModalOpen(true)}
                  disabled={loading || isUpdatingParticipation}
                >
                  <span className={styles.discoverySettingsIcon}>
                    <SettingsIcon />
                  </span>
                  <span>Settings</span>
                </button>
              ) : access?.accountType === "dealer" ? (
                <a href="/account#discovery-settings" className={`${assetStyles.primaryButton} ${workspaceStyles.actionButton} ${workspaceStyles.actionGreen} ${styles.discoverySettingsButton}`}>
                  <span className={styles.discoverySettingsIcon}><SettingsIcon /></span>
                  <span>Settings</span>
                </a>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {notice ? (
        <div
          className={`${styles.notice} ${notice.tone === "success" ? styles.noticeSuccess : styles.noticeError}`}
        >
          {notice.message}
        </div>
      ) : null}
      {error ? <div className={styles.errorPanel}>{error}</div> : null}

      {!loading && !error ? (
        compactAppMode ? (
          <div
            className={`${mobileStyles.overviewSectionHeading} ${styles.discoverySectionHeading}`}
          >
            <h2>{"Available assets"}</h2>
            <span aria-label={`${pagination.totalItems} ${"available assets"}`}>
              {pagination.totalItems}
            </span>
          </div>
        ) : (
          <div className={leadStyles.leadResultSummary}>
            <span>Showing</span>
            <strong>{pagination.totalItems}</strong>
            <span>{"assets"} for the current search and filters</span>
          </div>
        )
      ) : null}

      <section
        className={
          compactAppMode
            ? `${mobileStyles.overviewList} ${styles.cardStack}`
            : leadStyles.leadStack
        }
        aria-label="Asset Discovery assets"
      >
        {loading ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`}>
            Loading Asset Discovery...
          </div>
        ) : !error && assets.length ? (
          assets.map((asset) => {
            return compactAppMode ? (
              <article
                key={asset.id}
                data-discovery-card
                tabIndex={0}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [id^="discovery-details-"]')) return;
                  void toggleAssetDetails(asset);
                }}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault(); void toggleAssetDetails(asset);
                  }
                }}
                className={`${workspaceStyles.card} ${mobileStyles.overviewCard} ${styles.assetCard} ${styles.dealerAssetCard} ${styles.resultCard}`}
              >
                <div className={`${styles.assetCardHeader} ${styles.dealerAssetCardHeader}`}>
                  <div className={styles.assetIdentity}>
                    <div className={`${mobileStyles.overviewCardLabels} ${styles.discoveryCardLabels}`}>
                      <span className={styles.discoveryTypeLabel}>
                        {cleanText(asset.type) || "Asset"}
                      </span>
                      <span className={styles.discoveryLocationLabel}>
                        {cleanText(asset.province) || "Location not saved"}
                      </span>
                    </div>
                    <h2>{assetDisplayName(asset)}</h2>
                    <p className={styles.dealerAssetMeta}>
                      {(dealerAssetMeta(asset)).split(" • ").map((detail, index) => <span key={index}>{detail}</span>)}
                    </p>
                  </div>

                  <div className={styles.assetActionRow}>
                    {renderDiscoveryOutcome(asset)}
                    {renderOpenControl(asset)}
                  </div>
                </div>
              </article>
            ) : (
              <article
                key={asset.id}
                data-discovery-card
                tabIndex={0}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [id^="discovery-details-"]')) return;
                  void toggleAssetDetails(asset);
                }}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault(); void toggleAssetDetails(asset);
                  }
                }}
                className={`${workspaceStyles.card} ${leadStyles.leadThread} ${styles.resultCard}`}
              >
                <div className={leadStyles.clientPanel}>
                  <div className={leadStyles.clientPanelHeader}>
                    <div className={leadStyles.clientIdentity}>
                      <h3>{assetDisplayName(asset)}</h3>
                      <strong className={leadStyles.leadAssetName}>
                        {dealerAssetMeta(asset)}
                      </strong>
                      <span className={leadStyles.clientKicker}>
                        {[cleanText(asset.type) || "Asset", cleanText(asset.province) || "Location not saved"].join(" · ")}
                      </span>
                    </div>

                    <div className={leadStyles.clientDecisionArea}>
                      <div className={leadStyles.clientActionRow}>
                        {renderDiscoveryOutcome(asset)}
                        {renderOpenControl(asset)}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        ) : !error ? (
          <div className={`${workspaceStyles.emptyState} ${styles.emptyState}`}>
            No {"assets"} match this search or filter.
          </div>
        ) : null}
      </section>

      {renderPagination()}
      {selectedAsset && renderExpandedAsset(selectedAsset)}

      {privateDiscoveryAccess && photoModal ? (
        <LeadPhotoViewerModal
          assetKey={`discovery-${photoModal.assetId}`}
          title={photoModal.title}
          urls={photoModal.urls}
          initialIndex={photoModal.index}
          onClose={() => setPhotoModal(null)}
          closeButtonClassName={styles.discoveryPhotoCloseButton}
        />
      ) : null}

      {!compactAppMode && access?.accountType === "owner" && isSettingsModalOpen ? (
        <div className={accountStyles.modalBackdrop} data-website-overlay onClick={() => { if (!isUpdatingParticipation) setIsSettingsModalOpen(false); }}>
          <section
            ref={settingsDialogRef}
            className={`${accountStyles.modalCard} ${accountStyles.accountActionModalCardNarrow} ${accountStyles.accountScrollableModalCard} ${accountStyles.passwordModalCard} ${accountStyles.modalTheme}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="discovery-settings-title"
            aria-describedby="discovery-settings-description"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={accountStyles.accountModalScrollShell}>
              <div className={accountStyles.accountModalScrollViewport}>
                <div className={accountStyles.accountModalScrollContent}>
                  <div className={accountStyles.modalHeader}>
                    <h2 id="discovery-settings-title">Discovery settings</h2>
                    <p id="discovery-settings-description">Manage how your assets appear in Discovery.</p>
                    <button type="button" className={accountStyles.modalCloseButton} onClick={() => setIsSettingsModalOpen(false)} aria-label="Close Discovery settings" disabled={isUpdatingParticipation} data-modal-close="true">×</button>
                  </div>

                  {notice?.tone === "error" ? (
                    <div className={`${accountStyles.modalInlineNotice} ${accountStyles.modalInlineNoticeError}`} role="alert">{notice.message}</div>
                  ) : null}

                  <div className={accountStyles.passwordModalIntro}>
                    <span className={styles.discoverySettingsStatusIcon} aria-hidden="true"><StatusCheckIcon className={styles.discoverySettingsDialogIcon} /></span>
                    <div>
                      <strong>Discovery participation is enabled</strong>
                      <p>{access.eligibleAssetCount} eligible {access.eligibleAssetCount === 1 ? "asset is" : "assets are"} currently participating.</p>
                    </div>
                  </div>

                  <div className={accountStyles.passwordModalForm}>
                    <div className={accountStyles.confirmBox}>
                      <strong>Disable Discovery and remove my assets</strong>
                      <p>These changes take effect immediately:</p>
                      <ul className={styles.discoverySettingsImpactList}>
                        <li>Your eligible assets will be removed from Discovery.</li>
                        <li>Active requests and approved access will be revoked.</li>
                        <li>Browsing other owners&apos; assets will pause until you enable participation again.</li>
                      </ul>
                    </div>
                    <div className={accountStyles.passwordModalIntro}>
                      <span className={styles.discoverySettingsStatusIcon} aria-hidden="true"><StatusCheckIcon className={styles.discoverySettingsDialogIcon} /></span>
                      <div><strong>Your Asset Register stays intact</strong><p>Nothing is deleted from your Asset Register.</p></div>
                    </div>
                    <div className={accountStyles.modalActions}>
                      <button type="button" className={accountStyles.ghostButton} onClick={() => setIsSettingsModalOpen(false)} disabled={isUpdatingParticipation}>Cancel</button>
                      <button type="button" className={accountStyles.dangerButton} onClick={() => void updateOwnerDiscoveryParticipation(false)} disabled={isUpdatingParticipation}>
                        {isUpdatingParticipation ? "Disabling…" : "Disable & remove assets"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}


    </section>
  );
}
