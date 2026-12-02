'use client';
import { PageHelpHeading } from '../../components/PageHelp';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import { createPortal } from '../../components/WebsitePortal';
import categoryStyles from '../my-invoices/cost-categories.module.css';
import downloadStyles from '../../components/ReportDownload.module.css';
import CategoryIcon from '../my-invoices/RecurringFieldIcon';
import AssetChooseIcon from '../../components/AssetChooseIcon';
import AssetPickerDetail from '../../components/AssetPickerDetail';

import PendingDocumentPreviewButton from '../../components/documents/PendingDocumentPreviewButton';
import SavedDocumentPreviewButton from '../../components/documents/SavedDocumentPreviewButton';
import {stagedDocumentFormData, type StagedAssetDocument} from '../../lib/staged-asset-document';
export type {StagedAssetDocument} from '../../lib/staged-asset-document';
import DocumentFilePicker from '../../components/documents/DocumentFilePicker';
import DateInput from '../../components/DateInput';


import DocumentFileLink from '../../components/DocumentFileLink';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type SVGProps,
} from 'react';
import AppHeader from '../../components/AppHeader';
import {
  ACCOUNT_DOCUMENT_CATEGORY_LABELS,
  ACCOUNT_DOCUMENT_TYPES,
  getAccountDocumentType,
  getAccountDocumentTypeLabel,
  type AccountDocumentCategory,
  type AccountDocumentType,
} from '../../lib/account-document-taxonomy';
import styles from './page.module.css';
import wizardStyles from '../../components/AimWizardModal.module.css';
import accountStyles from '../account/page.module.css';
import pickerStyles from '../../components/AssetPicker.module.css';
import AssetSerialNumber from '../../components/AssetSerialNumber';

type DocumentCategory = AccountDocumentCategory;
type DocumentType = AccountDocumentType;

const shortTypeLabels: Partial<Record<DocumentType, string>> = {
  'registration-certificate': 'NaTIS registration',
  'roadworthy-certificate': 'Roadworthy / CoF',
  'insurance-schedule': 'Policy schedule',
  'insurance-claim': 'Insurance claim',
  'invoice-proof-of-purchase': 'Proof of purchase',
  'ownership-certificate': 'Ownership proof',
  'service-record': 'Service record',
  'contract-agreement': 'Contract',
  'company-registration': 'Company registration',
  'accounting-record': 'Accounting record',
  'other': 'Other',
};

const assetTypeGroups: Partial<Record<DocumentCategory, string>> = {
  licence: 'Licensing', insurance: 'Insurance', finance: 'Finance', ownership: 'Ownership',
};
const groupDescriptions: Partial<Record<DocumentCategory, string>> = {
  licence: 'Permits and renewals', insurance: 'Policies and claims',
  finance: 'Loans and balances', ownership: 'Purchase and title',
};
const groupedTypeLabels: Partial<Record<DocumentType, string>> = {
  'insurance-policy': 'Policy', 'insurance-schedule': 'Schedule', 'insurance-claim': 'Claim',
  'finance-agreement': 'Agreement', 'finance-statement': 'Statement',
};

const documentIcons: Record<DocumentCategory, string> = {
  business: 'storage', insurance: 'insurance', finance: 'finance', licence: 'licence',
  'tax-accounting': 'amount', ownership: 'rental', contract: 'lease', warranty: 'extended_warranty', other: 'other',
};

type AssetLink = {
  id: string;
  title: string;
  meta: string;
  detail?: string;
  categoryLabel?: string;
  methodLabel?: string;
  currentValue?: number;
  serialNumber?: string | null;
};

export type VaultDocument = {
  id: string;
  title: string;
  category: DocumentCategory;
  documentType: DocumentType | null;
  notes: string;
  expiryDate: string | null;
  fileName: string;
  contentType: string;
  byteSize: number;
  assetLinks: AssetLink[];
  createdAtIso: string;
  updatedAtIso: string;
  deletedAtIso: string | null;
};

type VaultSummary = {
  totalDocuments: number;
  expiringSoon: number;
  linkedDocuments: number;
  storageBytes: number;
};

type VaultResponse = {
  ok: boolean;
  documents?: VaultDocument[];
  summary?: VaultSummary;
  assets?: AssetLink[];
  selectedAsset?: AssetLink | null;
  document?: VaultDocument;
  error?: string;
};

type VaultView = 'documents' | 'recycle-bin';
type ModalMode = 'upload' | 'edit' | 'filter';
type VaultFilter = { assetIds: string[]; documentType: DocumentType | null };
type DocumentSlide = 'assets' | 'files' | 'details' | 'scope' | 'destination' | 'clients';
type Notice = { tone: 'success' | 'error'; message: string };
type SummaryNavigation = { hasOverflow: boolean; atStart: boolean; atEnd: boolean };
type IconName =
  | 'archive'
  | 'calendar'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'close'
  | 'document'
  | 'download'
  | 'edit'
  | 'eye'
  | 'filter'
  | 'folder'
  | 'info'
  | 'link'
  | 'refresh'
  | 'restore'
  | 'search'
  | 'trash'
  | 'upload';

type DocumentDraft = {
  title: string;
  category: DocumentCategory | '';
  documentType: DocumentType | '';
  notes: string;
  expiryDate: string;
  assetIds: string[];
};

type UploadProgress = {
  current: number;
  total: number;
};

const CATEGORY_OPTIONS: Array<{ value: DocumentCategory; label: string }> = [
  'finance',
  'tax-accounting',
  'insurance',
  'licence',
  'business',
  'contract',
  'ownership',
  'warranty',
  'other',
].map((value) => ({
  value: value as DocumentCategory,
  label: ACCOUNT_DOCUMENT_CATEGORY_LABELS[value as DocumentCategory],
}));

const CATEGORY_DESCRIPTIONS: Record<DocumentCategory, string> = {
  finance: 'Statements, funding and banking records',
  'tax-accounting': 'Invoices, tax records and reports',
  insurance: 'Policies, schedules and claims',
  licence: 'Certificates, permits and renewals',
  business: 'Registrations, resolutions and legal records',
  contract: 'Agreements and signed documents',
  ownership: 'Proof of ownership and transfer records',
  warranty: 'Warranty certificates and support records',
  other: 'Other important account documents',
};

const MAX_DOCUMENT_FILES_PER_BATCH = 20;
const MAX_DOCUMENT_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_BATCH_BYTES = 250 * 1024 * 1024;
const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.jpg', '.jpeg', '.png', '.webp',
]);

const EMPTY_SUMMARY: VaultSummary = {
  totalDocuments: 0,
  expiringSoon: 0,
  linkedDocuments: 0,
  storageBytes: 0,
};

function createEmptyDraft(): DocumentDraft {
  return {
    title: '',
    category: '',
    documentType: '',
    notes: '',
    expiryDate: '',
    assetIds: [],
  };
}

function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  let paths;

  switch (name) {
    case 'archive':
      paths = <><path d="M4.5 7.3h15v12.2h-15z" /><path d="M3.5 4.5h17v3h-17zM9.2 11.4h5.6" /></>;
      break;
    case 'calendar':
      paths = <><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.5v4M16 3.5v4M4 10h16M8 14h2M13.5 14h2" /></>;
      break;
    case 'chevron-down':
      paths = <path d="m6 9 6 6 6-6" />;
      break;
    case 'chevron-left':
      paths = <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />;
      break;
    case 'chevron-right':
      paths = <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />;
      break;
    case 'close':
      paths = <path d="m6 6 12 12M18 6 6 18" />;
      break;
    case 'document':
      paths = <><path d="M6.3 3.5h7.9l3.5 3.6v13.4H6.3z" /><path d="M14.2 3.5v3.8h3.5M9 11h6M9 14.5h6M9 18h4" /></>;
      break;
    case 'download':
      paths = <><path d="M12 3.7v11.4M7.8 11.2 12 15.4l4.2-4.2M5 20h14" /></>;
      break;
    case 'edit':
      paths = <><path d="m14.7 5.2 4.1 4.1L9 19.1l-4.8.8.8-4.8z" /><path d="m12.7 7.2 4.1 4.1" /></>;
      break;
    case 'eye':
      paths = <><path d="M2.8 12s3.3-5.5 9.2-5.5 9.2 5.5 9.2 5.5-3.3 5.5-9.2 5.5S2.8 12 2.8 12Z" /><circle cx="12" cy="12" r="2.7" /></>;
      break;
    case 'filter':
      paths = <><path d="M4 5h16M7 12h10M10 19h4" /><circle cx="15" cy="5" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="19" r="1.5" /></>;
      break;
    case 'folder':
      paths = <path d="M3.5 6.2h6.3l1.8 2.1h8.9v10.5h-17z" />;
      break;
    case 'info':
      paths = <><circle cx="12" cy="12" r="9" /><path d="M12 10.5v6M12 7.4h.01" /></>;
      break;
    case 'link':
      paths = <><path d="m9.4 14.6 5.2-5.2" /><path d="m7.5 16.5-1.2 1.2a3.1 3.1 0 0 1-4.4-4.4l3.3-3.3a3.1 3.1 0 0 1 4.4 0" /><path d="m16.5 7.5 1.2-1.2a3.1 3.1 0 0 1 4.4 4.4L18.8 14a3.1 3.1 0 0 1-4.4 0" /></>;
      break;
    case 'refresh':
      paths = <><path d="M19.5 7.5V3.8l-2.1 2.1A8 8 0 1 0 20 12" /><path d="M14.7 7.5h4.8" /></>;
      break;
    case 'restore':
      paths = <><path d="M5.2 8.2H2.7V5.7" /><path d="M3.2 8.1A9 9 0 1 1 4.6 17M12 7v5l3.2 2" /></>;
      break;
    case 'search':
      paths = <><circle cx="10.7" cy="10.7" r="6.6" /><path d="m15.7 15.7 4.3 4.3" /></>;
      break;
    case 'trash':
      paths = <><path d="M5.5 7h13l-.8 13H6.3zM4 7h16M9 7V4h6v3M9.5 10.5v6M14.5 10.5v6" /></>;
      break;
    case 'upload':
      paths = <><path d="M12 20.3V8.9M7.8 13.1 12 8.9l4.2 4.2" /><path d="M5 4h14" /></>;
      break;
    default:
      paths = null;
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {paths}
    </svg>
  );
}

function categoryLabel(category: DocumentCategory): string {
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? 'Other';
}

function categoryDescription(category: DocumentCategory): string {
  return CATEGORY_DESCRIPTIONS[category] ?? CATEGORY_DESCRIPTIONS.other;
}

function formatBytes(value: number): string {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function formatDate(value: string | null, includeYear = true): string {
  if (!value) return 'No date';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(date.getTime())) return 'No date';
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  }).format(date);
}

function documentExpiryState(expiryDate: string | null): { label: string; tone: 'safe' | 'warning' | 'danger' | 'neutral' } {
  if (!expiryDate) return { label: 'No expiry date', tone: 'neutral' };

  const today = new Date().toISOString().slice(0, 10);
  const days = (Date.parse(expiryDate) - Date.parse(today)) / 86_400_000;

  if (days < 0) return { label: `Expired ${formatDate(expiryDate)}`, tone: 'danger' };
  if (days === 0) return { label: `${formatDate(expiryDate)} · Expires today`, tone: 'danger' };
  if (days <= 60) return { label: `${formatDate(expiryDate)} · Expires in ${days} day${days === 1 ? '' : 's'}`, tone: 'warning' };
  return { label: `Expires ${formatDate(expiryDate)}`, tone: 'safe' };
}

function recycleDaysLeft(deletedAtIso: string | null): number {
  const deleted = new Date(deletedAtIso ?? '');
  if (!Number.isFinite(deleted.getTime())) return 90;
  const elapsed = Math.floor((Date.now() - deleted.getTime()) / 86_400_000);
  return Math.max(0, 90 - elapsed);
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function fileExtension(fileName: string): string {
  const normalized = fileName.trim().toLowerCase();
  const dotIndex = normalized.lastIndexOf('.');
  return dotIndex >= 0 ? normalized.slice(dotIndex) : '';
}

function fileIdentity(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

async function readVaultResponse(response: Response, fallback: string): Promise<VaultResponse> {
  try {
    return await response.json() as VaultResponse;
  } catch {
    return {
      ok: false,
      error: response.status === 413
        ? 'That file is too large for the upload service. Remove it or choose a smaller file.'
        : fallback,
    };
  }
}

type ClientAsset = { id: string; title: string; client: string; endpoint: string };

type AssetUploadContext = {
  initialFiles?: File[];
  allowedTypes?: readonly string[];
  endpoint?: string;
  asset: AssetLink;
  onClose: () => void;
  onStage?: (documents: StagedAssetDocument[]) => void | Promise<void>;
  onUploaded?: (documents: VaultDocument[], outcome: { complete: boolean; totalUploaded: number }) => void | Promise<void>;
};

/** The vault wizard, opened in place from an asset card with its link fixed. */
export function AssetDocumentUploadFlow({ assetId, assetTitle, endpoint, allowedTypes, initialFiles, onClose, onUploaded, onStage }: {
  assetId: string;
  assetTitle: string;
  endpoint?: string;
  allowedTypes?: AssetUploadContext['allowedTypes'];
  initialFiles?: File[];
  onClose: AssetUploadContext['onClose'];
  onUploaded?: AssetUploadContext['onUploaded'];
  onStage?: AssetUploadContext['onStage'];
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMounted(true);
    return () => trigger?.focus({ preventScroll: true });
  }, []);
  if (!mounted) return null;
  return <DocumentsClient initialAssetId={assetId} uploadContext={{ asset: { id: assetId, title: assetTitle, meta: '' }, endpoint, allowedTypes, initialFiles, onClose, onUploaded, onStage }} />;
}

type DocumentsClientProps = {
  businessVault?: boolean;
  initialAssetId?: string;
  initialReturnTo?: string;
  uploadContext?: AssetUploadContext;
};

export default function DocumentsClient({ businessVault = false, initialAssetId = '', initialReturnTo = '', uploadContext }: DocumentsClientProps) {
  const desktop = useDesktopControls();
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [summary, setSummary] = useState<VaultSummary>(EMPTY_SUMMARY);
  const [assets, setAssets] = useState<AssetLink[]>([]);
  const [clientAsset, setClientAsset] = useState<ClientAsset | null>(null);
  const [clientOptions, setClientOptions] = useState<ClientAsset[]>([]);
  const [clientLoading, setClientLoading] = useState(false);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetLink | null>(uploadContext?.asset ?? null);
  const [view, setView] = useState<VaultView>('documents');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VaultFilter | null>(null);
  const [showSummary, setShowSummary] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [modalNotice, setModalNotice] = useState<Notice | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode | null>(uploadContext ? 'upload' : null);
  const [uploadStep, setUploadStep] = useState<DocumentSlide>('assets');
  const [editingDocument, setEditingDocument] = useState<VaultDocument | null>(null);
  const [documentPendingDelete, setDocumentPendingDelete] = useState<VaultDocument | null>(null);
  const [draft, setDraft] = useState<DocumentDraft>(() => ({ ...createEmptyDraft(), title: uploadContext?.initialFiles?.length === 1 ? titleFromFileName(uploadContext.initialFiles[0].name) : '', assetIds: uploadContext?.asset.id ? [uploadContext.asset.id] : [] }));
  const [documentExpires, setDocumentExpires] = useState(false);
  const [filePage, setFilePage] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>(uploadContext?.initialFiles ?? []);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [assetSearch, setAssetSearch] = useState('');
  const [documentTypeSearch, setDocumentTypeSearch] = useState('');
  const [showDocumentTypeOptions, setShowDocumentTypeOptions] = useState(Boolean(uploadContext?.initialFiles?.length));
  const choosingClient = modalMode === 'upload' && uploadStep === 'clients';
  const showAssetPicker = choosingClient && !showDocumentTypeOptions || Boolean(modalMode && !showDocumentTypeOptions && uploadStep === 'assets' && !(modalMode === 'upload' && (initialAssetId || uploadContext)));
  useEffect(() => {
    if (!choosingClient) return;
    const controller = new AbortController();
    setClientLoading(true);
    setClientOptions([]);
    fetch('/api/documents/client-assets', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load client assets.');
        const data = await response.json();
        if (!controller.signal.aborted) setClientOptions(data.assets);
      })
      .catch(() => { if (!controller.signal.aborted) setModalNotice({ tone: 'error', message: 'Could not load client assets. Go back and try again.' }); })
      .finally(() => { if (!controller.signal.aborted) setClientLoading(false); });
    return () => controller.abort();
  }, [choosingClient]);
  const visibleClients = clientOptions.filter(asset => (asset.client + ' ' + asset.title).toLowerCase().includes(assetSearch.trim().toLowerCase()));
  const clientEndpoint = modalMode === 'upload' ? uploadContext?.endpoint ?? clientAsset?.endpoint : undefined;
  const [summaryNavigation, setSummaryNavigation] = useState<SummaryNavigation>({
    hasOverflow: false,
    atStart: true,
    atEnd: true,
  });
  const requestSequence = useRef(0);
  const uploadKeys = useRef(new Map<File, string>());
  const totalUploadedRef = useRef(0);
  const summaryViewportRef = useRef<HTMLDivElement | null>(null);
  const modalRef = useRef<HTMLElement | null>(null);
  const uploadWizardBodyRef = useRef<HTMLDivElement | null>(null);
  const assetPickerModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLElement | null>(null);
  const documentTypeModalRef = useRef<HTMLElement | null>(null);
  const pageContentRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const busyRef = useRef(false);
  const showDocumentTypeOptionsRef = useRef(false);

  const loadDocuments = useCallback(async (targetView: VaultView, options: { quiet?: boolean } = {}) => {
    const sequence = ++requestSequence.current;
    if (!options.quiet) setLoading(true);

    try {
      const searchParams = new URLSearchParams();
      if (targetView === 'recycle-bin') searchParams.set('view', 'recycle-bin');
      if (initialAssetId) searchParams.set('assetId', initialAssetId);
      const query = searchParams.size ? `?${searchParams.toString()}` : '';
      const response = await desktop.request(`/api/documents${query}`, { cache: 'no-store' });
      const data = await readVaultResponse(response, 'The Document Vault could not be loaded.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The Document Vault could not be loaded.');
      if (sequence !== requestSequence.current) return false;

      setLoadFailed(false);
      setDocuments(data.documents ?? []);
      setSummary(data.summary ?? EMPTY_SUMMARY);
      setAssets(data.assets ?? []);
      setSelectedAsset(data.selectedAsset ?? null);
      return true;
    } catch (error) {
      if (sequence !== requestSequence.current) return false;
      setLoadFailed(true);
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The Document Vault could not be loaded.',
      });
      return false;
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [initialAssetId]);

  useEffect(() => {
    if (!uploadContext) void loadDocuments(view);
  }, [loadDocuments, view, uploadContext]);

  useEffect(() => {
    if (!showSummary || loadFailed) return;
    const viewport = summaryViewportRef.current;
    if (!viewport) return;

    const updateNavigation = () => {
      const maxScrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      setSummaryNavigation({
        hasOverflow: maxScrollLeft > 2,
        atStart: viewport.scrollLeft <= 2,
        atEnd: viewport.scrollLeft >= maxScrollLeft - 2,
      });
    };

    const frame = window.requestAnimationFrame(updateNavigation);
    viewport.addEventListener('scroll', updateNavigation, { passive: true });
    window.addEventListener('resize', updateNavigation);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener('scroll', updateNavigation);
      window.removeEventListener('resize', updateNavigation);
    };
  }, [loadFailed, showSummary]);

  useEffect(() => {
    showDocumentTypeOptionsRef.current = showDocumentTypeOptions;
  }, [showDocumentTypeOptions]);

  useEffect(() => {
    if (!modalMode && !documentPendingDelete) return;

    const dialog = showDocumentTypeOptions
      ? documentTypeModalRef.current
      : showAssetPicker
      ? assetPickerModalRef.current
      : modalMode
        ? modalRef.current
        : deleteModalRef.current;
    const pageContent = pageContentRef.current;
    const previousOverflow = document.body.style.overflow;
    dialog?.querySelector<HTMLElement>('[data-modal-initial-focus]')?.focus();
    pageContent?.setAttribute('inert', '');
    pageContent?.setAttribute('aria-hidden', 'true');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        if (modalMode && showDocumentTypeOptionsRef.current) {
          event.preventDefault();
          closeDocumentTypePicker();
          return;
        }
        setModalNotice(null);
        if (modalMode) closeModal();
        else setDocumentPendingDelete(null);
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      pageContent?.removeAttribute('inert');
      pageContent?.removeAttribute('aria-hidden');
      returnFocusRef.current?.focus();
    };
  }, [documentPendingDelete, modalMode, showAssetPicker, showDocumentTypeOptions]);

  useEffect(() => {
    if (!modalMode || showAssetPicker) return undefined;
    const scrollFrame = window.requestAnimationFrame(() => {
      uploadWizardBodyRef.current?.scrollTo({ top: 0, left: 0 });
    });
    return () => window.cancelAnimationFrame(scrollFrame);
  }, [modalMode, showAssetPicker, uploadStep]);

  const filteredDocuments = useMemo(() => {
    const needle = search.trim().toLowerCase();

    return documents.filter((document) => {
      if (filter) {
        const matchesScope = filter.assetIds.length
          ? document.assetLinks.some(asset => filter.assetIds.includes(asset.id))
          : document.assetLinks.length === 0;
        if (!matchesScope || (filter.documentType && document.documentType !== filter.documentType)) return false;
      }
      if (!needle) return true;

      return [
        document.title,
        document.fileName,
        document.notes,
        getAccountDocumentTypeLabel(document.documentType) ?? '',
        categoryLabel(document.category),
        ...document.assetLinks.flatMap((asset) => [asset.title, asset.meta]),
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [filter, documents, search]);

  let resultsLabel = view === 'recycle-bin' ? 'Recycle Bin' : initialAssetId ? 'Documents linked to this asset' : 'All documents';
  if (filter) {
    const firstAsset = assets.find(asset => asset.id === filter.assetIds[0]);
    const scopeLabel = filter.assetIds.length > 1 ? `${filter.assetIds.length} assets` : firstAsset?.title ?? (filter.assetIds.length ? 'Asset documents' : 'General documents');
    resultsLabel = [scopeLabel, getAccountDocumentTypeLabel(filter.documentType)].filter(Boolean).join(' · ');
  }

  const groupedDocuments = useMemo(() => {
    return CATEGORY_OPTIONS
      .map((option) => ({
        ...option,
        documents: filteredDocuments.filter((document) => document.category === option.value),
      }))
      .filter((group) => group.documents.length > 0);
  }, [filteredDocuments]);

  const filteredAssets = useMemo(() => {
    const needle = assetSearch.trim().toLowerCase();
    if (!needle) return assets;
    return assets.filter((asset) => [
      asset.title,
      asset.meta,
      asset.detail,
      asset.categoryLabel,
      asset.methodLabel,
      asset.currentValue,
      asset.serialNumber,
    ].join(' ').toLowerCase().includes(needle));
  }, [assetSearch, assets]);

  const allFilteredAssetsSelected = filteredAssets.length > 0
    && filteredAssets.every((asset) => draft.assetIds.includes(asset.id));

  const [typeGroup, setTypeGroup] = useState<DocumentCategory | null>(null);
  const typeScope = uploadContext || draft.assetIds.length ? 'asset' : 'general';
  const firstAssetId = draft.assetIds[0];
  const contextAsset = uploadContext?.asset ?? clientAsset ?? (selectedAsset?.id === firstAssetId ? selectedAsset
    : assets.find(asset => asset.id === firstAssetId) ?? editingDocument?.assetLinks.find(asset => asset.id === firstAssetId));
  const assetSubheader = contextAsset && (
    <p className={styles.assetSubheader}>
      <strong>{clientAsset && `${clientAsset.client} · `}{contextAsset.title}</strong>
      {draft.assetIds.length > 1 && ` · +${draft.assetIds.length - 1} more`}
    </p>
  );
  const editTypeLabel = draft.documentType
    ? shortTypeLabels[draft.documentType] ?? getAccountDocumentTypeLabel(draft.documentType)
    : 'Unclassified';
  const editTypeIcon = draft.documentType === 'service-record' ? 'service_plan' : documentIcons[draft.category || 'other'];
  const typeQuery = documentTypeSearch.trim().toLowerCase();
  const retainedEditType = modalMode === 'edit' && Boolean(editingDocument?.assetLinks.length) === Boolean(draft.assetIds.length)
    ? editingDocument?.documentType : null;
  const filteredDocumentTypes = ACCOUNT_DOCUMENT_TYPES.filter(option => {
    if (uploadContext?.allowedTypes && !uploadContext.allowedTypes.includes(option.value)) return false;
    if (!uploadContext?.allowedTypes && clientEndpoint && option.value === 'invoice-proof-of-purchase') return false;
    const currentEditType = option.value === retainedEditType;
    if (!currentEditType && option.scope !== 'both' && option.scope !== typeScope) return false;
    if (typeGroup && option.category !== typeGroup) return false;
    return !typeQuery || [shortTypeLabels[option.value], option.label, option.value, option.description,
      assetTypeGroups[option.category], ACCOUNT_DOCUMENT_CATEGORY_LABELS[option.category], ...option.keywords]
      .some(label => label?.toLowerCase().includes(typeQuery));
  });
  const showTypeGroups = typeScope === 'asset' && !typeGroup && (!typeQuery || filteredDocumentTypes.length > 12);
  const visibleGroups = showTypeGroups
    ? (Object.keys(assetTypeGroups) as DocumentCategory[]).filter(group => filteredDocumentTypes.some(option => option.category === group))
    : [];
  const visibleTypes = showTypeGroups
    ? filteredDocumentTypes.filter(option => !assetTypeGroups[option.category])
    : filteredDocumentTypes;

  const selectedFilesBytes = useMemo(
    () => selectedFiles.reduce((total, file) => total + file.size, 0),
    [selectedFiles],
  );
  const activeCategoryCount = useMemo(
    () => new Set(documents.map((document) => document.category)).size,
    [documents],
  );
  const accountLevelDocuments = Math.max(0, summary.totalDocuments - summary.linkedDocuments);
  const hasDocumentsInView = documents.length > 0;
  const finalSlide = uploadStep === 'details';
  const currentFilePage = Math.min(filePage, Math.max(0, selectedFiles.length - 1));

  const reviewFile = modalMode === 'upload' && selectedFiles[currentFilePage] && <div className={styles.reviewFile}>
    <span><strong>{selectedFiles[currentFilePage].name}</strong><small>
      {formatBytes(selectedFiles[currentFilePage].size)}{draft.documentType && ` · ${getAccountDocumentTypeLabel(draft.documentType)}`}
      {selectedFiles.length > 1 && ` · Applies to all ${selectedFiles.length} files`}
    </small></span>
    {selectedFiles.length > 1 && <nav aria-label="Review files" className={styles.reviewPager}>
      <button type="button" aria-label="Previous file" disabled={currentFilePage===0} onClick={()=>setFilePage(currentFilePage-1)}>‹</button>
      <span>{currentFilePage+1} / {selectedFiles.length}</span>
      <button type="button" aria-label="Next file" disabled={currentFilePage+1===selectedFiles.length} onClick={()=>setFilePage(currentFilePage+1)}>›</button>
    </nav>}
    <PendingDocumentPreviewButton file={selectedFiles[currentFilePage]}/>
  </div>;

  function documentActionLabel() {
    if (uploadProgress) return `Uploading ${uploadProgress.current} of ${uploadProgress.total}…`;
    if (busy) return 'Saving…';
    if (!finalSlide) return 'Next';
    if (uploadContext?.onStage) return selectedFiles.length > 1 ? 'Add documents' : 'Add document';
    if (modalMode === 'edit') return 'Save changes';
    return selectedFiles.length > 1 ? `Upload ${selectedFiles.length} documents` : 'Upload document';
  }

  function switchView(nextView: VaultView) {
    if (busyRef.current || loading) return;
    setView(nextView);
    setFilter(null);
    setSearch('');
    setNotice(null);
  }

  function openUploadModal() {
    if (!desktop.allow('uploadDocuments')) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingDocument(null);
    setClientAsset(null);
    uploadKeys.current.clear();
    totalUploadedRef.current = 0;
    setDocumentExpires(false);
    setDraft({
      ...createEmptyDraft(),
      assetIds: initialAssetId ? [initialAssetId] : [],
    });
    setSelectedFiles([]);
    setFilePage(0);
    setUploadProgress(null);
    setAssetSearch('');
    setDocumentTypeSearch('');
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep(initialAssetId || desktop.workspace ? 'assets' : businessVault ? 'destination' : 'scope');
    setTypeGroup(null);
    setModalMode('upload');
    setNotice(null);
  }

  function openEditModal(document: VaultDocument) {
    if (desktop.workspace) { desktop.unavailable(); return; }
    returnFocusRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    setClientAsset(null);
    setEditingDocument(document);
    setDocumentExpires(Boolean(document.expiryDate));
    setDraft({
      title: document.title,
      category: document.category,
      documentType: document.documentType ?? '',
      notes: document.notes,
      expiryDate: document.expiryDate ?? '',
      assetIds: document.assetLinks.map((asset) => asset.id),
    });
    setSelectedFiles([]);
    setFilePage(0);
    setUploadProgress(null);
    setAssetSearch('');
    setDocumentTypeSearch('');
    setTypeGroup(null);
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep('scope');
    setModalMode('edit');
    setNotice(null);
  }

  function openFilterModal() {
    if (busyRef.current || loading || loadFailed || !hasDocumentsInView) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingDocument(null);
    setClientAsset(null);
    setDraft({ ...createEmptyDraft(), assetIds: filter?.assetIds ?? [], documentType: filter?.documentType ?? '' });
    setAssetSearch('');
    setDocumentTypeSearch('');
    setTypeGroup(null);
    setShowDocumentTypeOptions(false);
    setModalNotice(null);
    setUploadStep('scope');
    setModalMode('filter');
  }

  function applyFilter(documentType: DocumentType | null) {
    setFilter({ assetIds: draft.assetIds, documentType });
    closeModal();
  }

  function requestDocumentDelete(document: VaultDocument) {
    if (busyRef.current) return;
    returnFocusRef.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    setModalNotice(null);
    setDocumentPendingDelete(document);
  }

  function updateDraft<K extends keyof DocumentDraft>(key: K, value: DocumentDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function selectDocumentType(documentType: DocumentType) {
    if (modalMode === 'filter') return applyFilter(documentType);
    const option = getAccountDocumentType(documentType);
    if (!option) return;
    setDraft((current) => ({
      ...current,
      documentType: option.value,
      category: option.category,
    }));
    setShowDocumentTypeOptions(false);
    setUploadStep(modalMode === 'edit' || (uploadContext?.initialFiles?.length && selectedFiles.length) ? 'details' : 'files');
  }

  function closeDocumentTypePicker() {
    if (uploadContext?.initialFiles?.length && uploadStep === 'assets') { closeModal(); return; }
    showDocumentTypeOptionsRef.current = false;
    setShowDocumentTypeOptions(false);
  }

  function setOperationBusy(nextBusy: boolean) {
    busyRef.current = nextBusy;
    setBusy(nextBusy);
  }

  function addSelectedFiles(files: File[]) {
    if (busy || !files.length) return;

    const unsupported: File[] = [];
    const empty: File[] = [];
    const oversized: File[] = [];
    const validFiles: File[] = [];

    for (const file of files) {
      if (!file.size) empty.push(file);
      else if (!ALLOWED_DOCUMENT_EXTENSIONS.has(fileExtension(file.name))) unsupported.push(file);
      else if (file.size > MAX_DOCUMENT_FILE_BYTES) oversized.push(file);
      else validFiles.push(file);
    }

    const existingIds = new Set(selectedFiles.map(fileIdentity));
    const deduplicated = validFiles.filter((file) => {
      const identity = fileIdentity(file);
      if (existingIds.has(identity)) return false;
      existingIds.add(identity);
      return true;
    });
    const duplicateCount = validFiles.length - deduplicated.length;
    const availableSlots = Math.max(0, MAX_DOCUMENT_FILES_PER_BATCH - selectedFiles.length);
    const withinCount = deduplicated.slice(0, availableSlots);
    const countOverflow = deduplicated.length - withinCount.length;
    let runningBytes = selectedFilesBytes;
    const accepted: File[] = [];
    let batchOverflow = 0;

    for (const file of withinCount) {
      if (runningBytes + file.size > MAX_DOCUMENT_BATCH_BYTES) {
        batchOverflow += 1;
        continue;
      }
      accepted.push(file);
      runningBytes += file.size;
    }

    const nextFiles = [...selectedFiles, ...accepted];
    setSelectedFiles(nextFiles);
    if (nextFiles.length === 1 && !draft.title.trim()) {
      updateDraft('title', titleFromFileName(nextFiles[0].name));
    }

    const issues: string[] = [];
    if (unsupported.length) issues.push(`${unsupported.length} unsupported ${unsupported.length === 1 ? 'file was' : 'files were'} skipped`);
    if (empty.length) issues.push(`${empty.length} empty ${empty.length === 1 ? 'file was' : 'files were'} skipped`);
    if (oversized.length) issues.push(`${oversized.length} ${oversized.length === 1 ? 'file exceeds' : 'files exceed'} 25 MB`);
    if (duplicateCount) issues.push(`${duplicateCount} duplicate ${duplicateCount === 1 ? 'was' : 'files were'} skipped`);
    if (countOverflow) issues.push(`only ${MAX_DOCUMENT_FILES_PER_BATCH} files can be added per batch`);
    if (batchOverflow) issues.push(`the batch may not exceed ${formatBytes(MAX_DOCUMENT_BATCH_BYTES)}`);
    setModalNotice(issues.length ? { tone: 'error', message: `${issues.join('. ')}.` } : null);
  }

  function removeSelectedFile(file: File) {
    const identity = fileIdentity(file);
    const nextFiles = selectedFiles.filter((candidate) => fileIdentity(candidate) !== identity);
    setSelectedFiles(nextFiles);
    setModalNotice(null);
    if (nextFiles.length === 1) updateDraft('title', titleFromFileName(nextFiles[0].name));
    if (!nextFiles.length) updateDraft('title', '');
  }

  function clearSelectedFiles() {
    setSelectedFiles([]);
    setFilePage(0);
    setModalNotice(null);
    updateDraft('title', '');
  }

  function toggleAsset(assetId: string) {
    if (busy) return;
    setDraft((current) => ({
      ...current,
      assetIds: current.assetIds.includes(assetId)
        ? current.assetIds.filter((id) => id !== assetId)
        : [...current.assetIds, assetId],
    }));
  }

  function toggleAllFilteredAssets() {
    if (busyRef.current || !filteredAssets.length) return;
    const matchingAssetIds = filteredAssets.map((asset) => asset.id);
    setDraft((current) => ({
      ...current,
      assetIds: matchingAssetIds.every(id => current.assetIds.includes(id))
        ? current.assetIds.filter(id => !matchingAssetIds.includes(id))
        : Array.from(new Set([...current.assetIds, ...matchingAssetIds])),
    }));
  }

  function scrollSummary(direction: -1 | 1) {
    const viewport = summaryViewportRef.current;
    if (!viewport) return;
    viewport.scrollBy({ left: direction * Math.max(320, viewport.clientWidth * 0.88), behavior: 'smooth' });
  }

  function validateDocumentDetails(): boolean {
    if (modalMode === 'upload' && !draft.documentType) {
      setModalNotice({ tone: 'error', message: 'Choose the document type before continuing.' });
      setShowDocumentTypeOptions(true);
      return false;
    }
    if (!draft.category) {
      setModalNotice({ tone: 'error', message: 'Choose the document type that best fits these documents.' });
      return false;
    }
    if (draft.documentType === 'other' && !draft.notes.trim()) {
      setModalNotice({ tone: 'error', message: 'Describe the document in Notes when choosing Other document.' });
      return false;
    }
    if (modalMode === 'edit' && !draft.title.trim()) {
      setModalNotice({ tone: 'error', message: 'Add a clear document title.' });
      return false;
    }
    return true;
  }

  function continueDocumentFlow() {
    setModalNotice(null);
    if (modalMode === 'edit' && uploadStep === 'scope') {
      const type = getAccountDocumentType(draft.documentType);
      if (type && type.scope !== 'both' && type.scope !== typeScope
          && type.value !== retainedEditType) {
        setDocumentTypeSearch('');
        setTypeGroup(null);
        setShowDocumentTypeOptions(true);
      } else setUploadStep('details');
    } else if (uploadStep === 'assets') {
      if (!uploadContext && !draft.assetIds.length) {
        setModalNotice({ tone: 'error', message: 'Choose at least one asset.' });
        return;
      }
      setDocumentTypeSearch('');
      setTypeGroup(null);
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'files') {
      if (modalMode === 'upload' && !selectedFiles.length) {
        setModalNotice({ tone: 'error', message: 'Select at least one document before continuing.' });
        return;
      }
      setUploadStep('details');
    }
  }

  function returnToPreviousUploadStep() {
    setModalNotice(null);
    if (uploadStep === 'details' && uploadContext?.initialFiles?.length) {
      setDocumentTypeSearch('');
      setTypeGroup(null);
      setUploadStep('assets');
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'details') setUploadStep(modalMode === 'edit' ? 'scope' : 'files');
    else if (uploadStep === 'files') {
      setUploadStep(clientAsset ? 'clients' : draft.assetIds.length ? 'assets' : 'scope');
      setShowDocumentTypeOptions(true);
    } else if (uploadStep === 'clients' || (businessVault && uploadStep === 'scope')) {
      setClientAsset(null);
      updateDraft('assetIds', []);
      setAssetSearch('');
      setUploadStep('destination');
    } else if (modalMode !== 'upload' || (!initialAssetId && !desktop.workspace)) setUploadStep('scope');
    else closeModal();
  }

  async function submitDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalMode || busyRef.current) return;

    if (!finalSlide) {
      continueDocumentFlow();
      return;
    }

    if (modalMode === 'filter') return;
    if (!validateDocumentDetails()) {
      setUploadStep('details');
      return;
    }
    if (modalMode === 'upload' && !selectedFiles.length) {
      setModalNotice({ tone: 'error', message: 'Select at least one document to upload.' });
      return;
    }

    setOperationBusy(true);
    setModalNotice(null);
    setNotice(null);

    try {
      if (modalMode === 'upload') {
        const filesToUpload = [...selectedFiles];
        const typeOption = getAccountDocumentType(draft.documentType);
        if (!typeOption) throw Error('Choose a document type.');
        const {category, value:documentType} = typeOption;
        if (filesToUpload.length > MAX_DOCUMENT_FILES_PER_BATCH || selectedFilesBytes > MAX_DOCUMENT_BATCH_BYTES
          || filesToUpload.some(file => !file.size || file.size > MAX_DOCUMENT_FILE_BYTES || !ALLOWED_DOCUMENT_EXTENSIONS.has(fileExtension(file.name)))) {
          throw Error('Choose a supported file within the upload limits.');
        }
        function describeFile(file: File): StagedAssetDocument {
          if (!uploadKeys.current.has(file)) uploadKeys.current.set(file, crypto.randomUUID());
          return {
            file, requestId:uploadKeys.current.get(file)!, category, documentType,
            title:(filesToUpload.length === 1 && draft.title.trim()) || titleFromFileName(file.name) || file.name,
            notes:draft.notes.trim(), expiryDate:draft.expiryDate,
          };
        }
        if (uploadContext?.onStage) {
          await uploadContext.onStage(filesToUpload.map(describeFile));
          setOperationBusy(false);
          setModalMode(null);
          return;
        }
        if (uploadContext && !uploadContext.asset.id) throw Error('Save the asset before uploading documents.');
        const failures: Array<{ file: File; message: string }> = [];
        let uploadedCount = 0;
        const uploadedDocuments: VaultDocument[] = [];

        for (let index = 0; index < filesToUpload.length; index += 1) {
          const file = filesToUpload[index];
          setUploadProgress({ current: index + 1, total: filesToUpload.length });

          try {
            const formData = stagedDocumentFormData(describeFile(file),uploadContext?.asset.id ?? draft.assetIds);
            const request: RequestInit = {method:'POST',body:formData};
            const response = clientEndpoint
              ? await fetch(clientEndpoint, request)
              : await desktop.request('/api/documents', request);
            const data = await readVaultResponse(response, `${file.name} could not be saved.`);
            if (!response.ok || !data.ok) throw new Error(data.error || `${file.name} could not be saved.`);
            uploadedCount += 1;
            if (data.document && !clientEndpoint) uploadedDocuments.push(data.document);
          } catch (error) {
            failures.push({
              file,
              message: error instanceof Error ? error.message : `${file.name} could not be saved.`,
            });
          }
        }

        totalUploadedRef.current += uploadedCount;
        // Remove successful files before refreshing, so a refresh failure cannot upload them again.
        if (uploadContext) setSelectedFiles(failures.map((failure) => failure.file));
        const refreshSucceeded = uploadedCount && !uploadContext
          ? await loadDocuments('documents', { quiet: true })
          : true;
        if (uploadContext && uploadedCount) {
          try {
            await uploadContext.onUploaded?.(uploadedDocuments, {
              complete: failures.length === 0,
              totalUploaded: totalUploadedRef.current,
            });
          } catch {
            setModalNotice({ tone: 'error', message: 'Documents were saved, but the asset could not refresh. Close and reopen its documents to see them.' });
            return;
          }
        }

        if (failures.length) {
          const failedFiles = failures.map((failure) => failure.file);
          setSelectedFiles(failedFiles);
          if (filesToUpload.length > 1 && failedFiles.length === 1) {
            updateDraft('title', titleFromFileName(failedFiles[0].name));
          }
          setModalNotice({
            tone: 'error',
            message: `${uploadedCount} of ${filesToUpload.length} uploaded. ${failures.length} ${failures.length === 1 ? 'file remains' : 'files remain'} ready to retry. ${failures[0].message}`,
          });
          return;
        }

        setOperationBusy(false);
        setModalMode(null);
        setEditingDocument(null);
        setSelectedFiles([]);
        setFilePage(0);
        if (refreshSucceeded) {
          setNotice({
            tone: 'success',
            message: clientAsset ? `Saved to ${clientAsset.client} · ${clientAsset.title}.` : `${uploadedCount} ${uploadedCount === 1 ? 'document' : 'documents'} added to your vault.`,
          });
        }
      } else {
        const response = await desktop.request(`/api/documents/${encodeURIComponent(editingDocument?.id ?? '')}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });
        const data = await readVaultResponse(response, 'The document could not be saved.');
        if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be saved.');

        setOperationBusy(false);
        setModalMode(null);
        setEditingDocument(null);
        setNotice({ tone: 'success', message: 'Document details updated.' });
        await loadDocuments('documents', { quiet: true });
      }
    } catch (error) {
      setModalNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The document could not be saved.',
      });
    } finally {
      setUploadProgress(null);
      setOperationBusy(false);
    }
  }

  function closeModal() {
    if (busyRef.current) return;
    setModalNotice(null);
    setShowDocumentTypeOptions(false);
    setModalMode(null);
    uploadContext?.onClose();
  }

  async function moveToRecycleBin() {
    const document = documentPendingDelete;
    if (!document || busyRef.current) return;

    setOperationBusy(true);
    setNotice(null);
    setModalNotice(null);
    try {
      const response = await desktop.request(`/api/documents/${encodeURIComponent(document.id)}`, { method: 'DELETE' });
      const data = await readVaultResponse(response, 'The document could not be moved.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be moved.');

      setDocumentPendingDelete(null);
      setNotice({ tone: 'success', message: 'Document moved to the Recycle Bin.' });
      await loadDocuments('documents', { quiet: true });
    } catch (error) {
      setModalNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The document could not be moved.' });
    } finally {
      setOperationBusy(false);
    }
  }

  async function permanentlyDeleteDocument() {
    const document = documentPendingDelete;
    if (!document || view !== 'recycle-bin' || busyRef.current) return;

    setOperationBusy(true);
    setNotice(null);
    setModalNotice(null);
    try {
      const response = await desktop.request(`/api/documents/${encodeURIComponent(document.id)}?permanent=1`, { method: 'DELETE' });
      const data = await readVaultResponse(response, 'The document could not be permanently deleted.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be permanently deleted.');

      setDocumentPendingDelete(null);
      setNotice({ tone: 'success', message: 'Document permanently deleted.' });
      await loadDocuments('recycle-bin', { quiet: true });
    } catch (error) {
      setModalNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'The document could not be permanently deleted.',
      });
    } finally {
      setOperationBusy(false);
    }
  }

  async function restoreDocument(document: VaultDocument) {
    setOperationBusy(true);
    setNotice(null);
    try {
      const response = await desktop.request(`/api/documents/${encodeURIComponent(document.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      });
      const data = await readVaultResponse(response, 'The document could not be restored.');
      if (!response.ok || !data.ok) throw new Error(data.error || 'The document could not be restored.');

      setNotice({ tone: 'success', message: 'Document restored to your vault.' });
      await loadDocuments('recycle-bin', { quiet: true });
    } catch (error) {
      setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'The document could not be restored.' });
    } finally {
      setOperationBusy(false);
    }
  }

  function renderDocumentCard(document: VaultDocument) {
    const isOpen = openDocumentId === document.id;
    const expiry = documentExpiryState(document.expiryDate);
    const downloadUrl = desktop.url(`/api/documents/${encodeURIComponent(document.id)}/download`);
    const isDeleted = view === 'recycle-bin';

    return (
      <article key={document.id} className={styles.documentCard} data-expiry-attention={!isDeleted && (expiry.tone === 'warning' || expiry.tone === 'danger') || undefined}>
        <div className={styles.documentBody}>
          <div className={styles.documentTitleRow}>
            <div className={styles.fileMark} aria-hidden="true">
              <Icon name="document" />
              <span>{document.fileName.split('.').pop()?.slice(0, 4).toUpperCase() || 'FILE'}</span>
            </div>
            <div className={styles.documentHeadingCopy}>
              <h3>{document.title}</h3>
              <p>{getAccountDocumentTypeLabel(document.documentType) ?? categoryLabel(document.category)}</p>
            </div>
            <button type="button" className={styles.disclosureAction} aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Close' : 'Open'} ${document.title}`}
              aria-controls={`document-details-${document.id}`}
              onClick={() => setOpenDocumentId(isOpen ? null : document.id)}>
              <Icon name="chevron-down" /> {isOpen ? 'Close' : 'Open'}
            </button>
          </div>

        </div>
        <div id={`document-details-${document.id}`} hidden={!isOpen} className={styles.documentDetails}>
          <div className={styles.documentFacts}>
            <div>
              <span>File name</span>
              <strong className={styles.fileName} title={document.fileName}>{document.fileName}</strong>
            </div>
            <div>
              <span>File size</span>
              <strong>{formatBytes(document.byteSize)}</strong>
            </div>
            <div>
              <span>Date added</span>
              <strong>{formatDate(document.createdAtIso)}</strong>
            </div>
            <div>
              <span>Expiry date</span>
              <strong data-tone={expiry.tone}>{expiry.label}</strong>
            </div>
            {isDeleted && <div><span>Recycle Bin</span><strong>{recycleDaysLeft(document.deletedAtIso)} days left</strong></div>}
          </div>

          {document.notes ? <div className={styles.documentNoteSection}>
            <span className={styles.assetLinkLabel}><Icon name="document" /> Notes</span>
            <p className={styles.documentNotes}>{document.notes}</p>
          </div> : null}

          <div className={styles.assetLinkRow}>
            <span className={styles.assetLinkLabel}><Icon name="link" /> Linked assets</span>
            <span className={styles.linkedAssetNames}>
              {document.assetLinks.length
                ? document.assetLinks.map((asset) => asset.title).join(' · ')
                : 'Account-level document'}
            </span>
          </div>

          <div className={styles.documentActions} data-recycle-actions={isDeleted ? 'true' : undefined}>
            <SavedDocumentPreviewButton href={downloadUrl} name={document.fileName} className={`${styles.actionButton} ${styles.previewButton}`}><Icon name="eye" /> Preview</SavedDocumentPreviewButton>
            <DocumentFileLink href={`${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}download=1`} className={`${styles.actionButton} ${styles.downloadButton}`} download>
              <Icon name="download" /> Download
            </DocumentFileLink>
            {isDeleted ? (
              <>
                <button type="button" className={styles.restoreButton} disabled={busy} onClick={() => void restoreDocument(document)}>
                  <Icon name="restore" /> Restore
                </button>
                <button type="button" className={styles.trashButton} disabled={busy} onClick={() => requestDocumentDelete(document)} aria-label={`Permanently delete ${document.title}`}>
                  <Icon name="trash" /> Delete
                </button>
              </>
            ) : (
              <>
                <button type="button" className={`${styles.actionButton} ${styles.editButton}`} disabled={busy} onClick={() => openEditModal(document)}>
                  <Icon name="edit" /> Edit
                </button>
                <button type="button" className={styles.trashButton} disabled={busy} onClick={() => requestDocumentDelete(document)} aria-label={`Delete ${document.title}`}>
                  <Icon name="trash" /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }

  const content = (
    <>
      {!uploadContext && <div ref={pageContentRef} className={styles.pageContent}>
        <>{desktop.dialog}{!desktop.workspace?.native && <AppHeader active="documents" />}</>

        <main className={styles.shell}>
          <div className={styles.vaultCanvas}>
        {notice ? (
          <div className={`${styles.notice} ${notice.tone === 'success' ? styles.noticeSuccess : styles.noticeError}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={notice.tone === 'success' ? 'info' : 'info'} />
            <span>{notice.message}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><Icon name="close" /></button>
          </div>
        ) : null}

        <section className={styles.hero} aria-labelledby="document-vault-title">
          <PageHelpHeading topic="documents"><h1 id="document-vault-title">Document Vault</h1></PageHelpHeading>
        </section>

        {initialAssetId ? (
          <section className={styles.assetFilterBanner} aria-label="Asset document filter">
            <span className={styles.assetFilterIcon}><Icon name="link" /></span>
            <div>
              <span>Asset-linked documents</span>
              <strong>{selectedAsset?.title ?? (loading ? 'Loading selected asset…' : 'Selected asset')}</strong>
              {selectedAsset?.meta ? <small>{selectedAsset.meta}</small> : null}
            </div>
            <a href={initialReturnTo || '/documents'}>
              {initialReturnTo ? '← Back to asset' : 'View all documents'}
            </a>
          </section>
        ) : null}

        <section className={styles.topActions} aria-label="Document Vault actions">
          <button
            type="button"
            className={`${styles.headerButton} ${styles.recycleButton}`}
            onClick={() => switchView(view === 'recycle-bin' ? 'documents' : 'recycle-bin')}
            aria-pressed={view === 'recycle-bin'}
            disabled={busy || loading}
           data-tooltip={view === 'recycle-bin' ? 'Return to your saved documents.' : 'View deleted documents recoverable for 90 days.'} data-tooltip-style="description">
            <Icon name={view === 'recycle-bin' ? 'folder' : 'trash'} />
            {view === 'recycle-bin' ? 'Back to documents' : 'Recycle Bin'}
          </button>
          <button
            type="button"
            className={`${styles.headerButton} ${styles.summaryButton}`}
            onClick={() => setShowSummary((current) => !current)}
            aria-expanded={showSummary}
            aria-controls="document-vault-summary"
            disabled={loading || loadFailed || view === 'recycle-bin' || summary.totalDocuments === 0}
           data-tooltip={showSummary ? 'Hide document totals, expiry attention and storage usage.' : 'Show document totals, expiry attention and storage usage.'} data-tooltip-style="description">
            <Icon name="archive" /> Summary
          </button>
          <button
            type="button"
            className={`${styles.headerButton} ${styles.filtersButton}`}
            onClick={openFilterModal}
            aria-expanded={modalMode === 'filter'}
            aria-haspopup="dialog"
            disabled={loading || loadFailed || !hasDocumentsInView}
           data-tooltip="Filter by asset or general document, then by type." data-tooltip-style="description">
            <Icon name="filter" /> Filter
            {filter ? <span className={styles.activeFilterText}>1 active</span> : null}
          </button>
          <button type="button" className={`${styles.headerButton} ${styles.primaryHeaderButton}`} onClick={openUploadModal} disabled={loading || loadFailed || view === 'recycle-bin' || busy} data-tooltip="Upload documents to your account and link them to assets." data-tooltip-style="description">
            <Icon name="upload" /> Upload documents
          </button>
        </section>

        {showSummary && view === 'documents' && !loading && !loadFailed && summary.totalDocuments > 0 ? (
          <div id="document-vault-summary" className={styles.summaryCarousel} aria-label="Document Vault summary">
            <button
              type="button"
              className={`${styles.summaryNav} ${styles.summaryNavPrevious}`}
              onClick={() => scrollSummary(-1)}
              aria-label="Previous summary cards"
              data-tooltip="Previous"
              disabled={!summaryNavigation.hasOverflow || summaryNavigation.atStart}
              hidden={!summaryNavigation.hasOverflow}
            >
              <Icon name="chevron-left" />
            </button>
            <div ref={summaryViewportRef} className={styles.summaryViewport}>
              <section className={styles.summaryGrid}>
                <article className={styles.summaryCard}>
                  <div className={styles.summaryHeading}><span>Total documents</span><Icon name="document" /></div>
                  <strong>{summary.totalDocuments}</strong>
                  <p>{activeCategoryCount} {activeCategoryCount === 1 ? 'category' : 'categories'} in use</p>
                </article>
                <article className={styles.summaryCard} data-expiry-attention={summary.expiringSoon > 0 || undefined}>
                  <div className={styles.summaryHeading}><span>Expiry attention</span><Icon name="calendar" /></div>
                  <strong>{summary.expiringSoon}</strong>
                  <p>{summary.expiringSoon ? 'Expired or due within 60 days' : 'No upcoming expiry actions'}</p>
                </article>
                <article className={styles.summaryCard}>
                  <div className={styles.summaryHeading}><span>Storage used</span><Icon name="archive" /></div>
                  <strong>{formatBytes(summary.storageBytes)}</strong>
                  <p>{summary.linkedDocuments} linked · {accountLevelDocuments} account-level</p>
                </article>
              </section>
            </div>
            <button
              type="button"
              className={`${styles.summaryNav} ${styles.summaryNavNext}`}
              onClick={() => scrollSummary(1)}
              aria-label="Next summary cards"
              data-tooltip="Next"
              disabled={!summaryNavigation.hasOverflow || summaryNavigation.atEnd}
              hidden={!summaryNavigation.hasOverflow}
            >
              <Icon name="chevron-right" />
            </button>
          </div>
        ) : null}

        {hasDocumentsInView ? <section className={styles.toolbar} aria-label="Search and refresh documents">
          <label className={styles.searchBox}>
            <Icon name="search" />
            <span className={styles.srOnly}>Search documents</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search documents, filenames, categories or assets"
            />
            {search ? <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><Icon name="close" /></button> : null}
          </label>

          <div className={styles.toolbarActions}>
            <button type="button" className={styles.refreshButton} onClick={() => void loadDocuments(view)} disabled={loading || busy} data-tooltip={view === 'recycle-bin' ? 'Refresh the latest deleted documents.' : 'Refresh the latest documents.'} data-tooltip-style="description">
              <Icon name="refresh" className={loading ? styles.refreshIconActive : undefined} /> Refresh
            </button>
          </div>
        </section> : null}

        {view === 'recycle-bin' ? (
          <div className={styles.recycleNotice}>
            <Icon name="info" />
            <div>
              <strong>90-day Recycle Bin</strong>
              <span>Deleted documents remain recoverable for 90 days and are permanently removed when vault cleanup next runs.</span>
            </div>
          </div>
        ) : null}

        {!loadFailed && hasDocumentsInView ? (
          <div className={styles.resultsHeading}>
            <div>
              <span>{resultsLabel}</span>
              <strong>{filteredDocuments.length} {filteredDocuments.length === 1 ? 'document' : 'documents'}</strong>
            </div>
            {(search || filter) ? (
              <button type="button" onClick={() => { setSearch(''); setFilter(null); }}>{search && filter ? 'Clear search and filter' : filter ? 'Clear filter' : 'Clear search'}</button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <section className={styles.loadingCard} aria-live="polite">
            <span className={styles.loadingSpinner} />
            <strong>Loading your documents…</strong>
          </section>
        ) : loadFailed ? (
          <section className={styles.emptyCard} role="alert">
            <div className={styles.emptyIcon}><Icon name="document" /></div>
            <h2>Documents could not be loaded</h2>
            <p>Please try again. Your stored documents have not been changed.</p>
            <button type="button" className={styles.uploadButton} onClick={() => void loadDocuments(view)}><Icon name="refresh" /> Try again</button>
          </section>
        ) : groupedDocuments.length ? (
          <div className={styles.categoryGroups}>
            {groupedDocuments.map((group) => group.documents.length === 1 ? renderDocumentCard(group.documents[0]) : (
              <details key={group.value} className={styles.categoryGroup} aria-labelledby={`category-${group.value}`}>
                <summary className={styles.categoryHeader}>
                  <div className={styles.categoryHeadingGroup}>
                    <div className={styles.categoryIcon}><Icon name="folder" /></div>
                    <div>
                      <h2 id={`category-${group.value}`}>{group.label}</h2>
                      <p className={styles.whenClosed}>{group.documents[0].title} + {group.documents.length - 1} more</p>
                      <p className={styles.whenOpen}>{categoryDescription(group.value)}</p>
                    </div>
                  </div>
                  <strong className={styles.categoryCount}>{group.documents.length} documents</strong>
                  <span className={styles.disclosureAction}><Icon name="chevron-down" />
                    <span className={styles.whenClosed}>Open</span><span className={styles.whenOpen}>Close</span>
                  </span>
                </summary>
                <div className={styles.documentList}>{group.documents.map(renderDocumentCard)}</div>
              </details>
            ))}
          </div>
        ) : (
          <section className={styles.emptyCard}>
            <div className={styles.emptyIcon}><Icon name={view === 'recycle-bin' ? 'trash' : 'archive'} /></div>
            <h2>{view === 'recycle-bin' ? 'Your Recycle Bin is empty' : documents.length ? 'No documents match' : initialAssetId ? 'No documents linked yet' : 'Keep every important document in one place'}</h2>
            <p>
              {view === 'recycle-bin'
                ? 'Documents moved here will remain recoverable for 90 days.'
                : documents.length
                  ? 'Clear the filter or try another search.'
                  : initialAssetId
                    ? 'Upload a document here and it will be saved in the Document Vault already linked to this asset.'
                  : 'Upload finance, accounting, insurance and licensing records in bulk. Files stay at account level unless you choose to link them to assets.'}
            </p>
            {view === 'documents' && !documents.length ? (
              <>
                <div className={styles.emptyCategories} aria-label="Popular document categories">
                  <span>Finance</span>
                  <span>Accounting &amp; tax</span>
                  <span>Insurance</span>
                  <span>Licences &amp; permits</span>
                </div>
                <button type="button" className={styles.uploadButton} onClick={openUploadModal} data-tooltip="Upload documents to your account and link them to assets." data-tooltip-style="description"><Icon name="upload" /> Upload documents</button>
              </>
            ) : null}
          </section>
        )}
          </div>
        </main>
      </div>}

      {modalMode && !showAssetPicker && !showDocumentTypeOptions ? (
        <div className={`${styles.modalBackdrop} ${styles.accountDocumentBackdrop} ${wizardStyles.overlay}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section ref={modalRef} className={`${styles.modal} ${styles.accountDocumentModal} ${accountStyles.modalTheme} ${wizardStyles.dialog}`} role="dialog" aria-modal="true" aria-labelledby="document-modal-title">
            <header className={`${styles.modalHeader} ${wizardStyles.header}`}>
              <div className={wizardStyles.headerText}>
                <h2 id="document-modal-title">{uploadStep === 'destination' ? 'Upload document' : uploadStep === 'scope' ? (modalMode === 'filter' ? 'Filter documents' : modalMode === 'edit' ? 'Edit document' : 'Upload document') : uploadStep === 'assets' ? 'Linked asset' : uploadStep === 'files' ? 'Choose files' : 'Extra details'}</h2>
                {uploadStep === 'destination' && <p>Choose where to save this document.</p>}
                {uploadStep === 'scope' && modalMode === 'upload' && <p>Link this document to an asset or keep it as a general document.</p>}
                {uploadStep === 'scope' && modalMode === 'edit' && <p>Review the asset link and update the document details.</p>}
                {(uploadStep === 'files' || uploadStep === 'details' || (uploadStep === 'scope' && modalMode === 'edit')) && assetSubheader}
                {modalMode === 'edit' && uploadStep === 'scope' && !draft.assetIds.length && <p>General document</p>}
              </div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={closeModal} disabled={busy} aria-label="Close dialog" data-modal-initial-focus="true" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <form onSubmit={submitDocument} className={styles.modalForm} data-upload-slide={uploadStep}>
              <div ref={uploadWizardBodyRef} className={`${styles.modalScroll} ${wizardStyles.body}`}>
                {modalNotice ? (
                  <div className={styles.modalNotice} role="alert">
                    <Icon name="info" />
                    <span>{modalNotice.message}</span>
                    <button type="button" onClick={() => setModalNotice(null)} aria-label="Dismiss error" data-modal-close="true"><Icon name="close" /></button>
                  </div>
                ) : null}

                <div className={`${styles.uploadWizardPanel} ${wizardStyles.panel}`}>
                <fieldset className={`${styles.modalFields} ${styles.uploadWizardFields}`} disabled={busy}>
                {uploadStep === 'destination' && <div className={styles.scopeChoices}>
                  <button type="button" className={categoryStyles.card} onClick={() => setUploadStep('scope')}>
                    <span className={categoryStyles.icon}><Icon name="folder" /></span><strong>My business</strong>
                  </button>
                  <button type="button" className={categoryStyles.card} data-category="licence" onClick={() => { setAssetSearch(''); setUploadStep('clients'); }}>
                    <span className={categoryStyles.icon}><Icon name="link" /></span><strong>Client asset</strong>
                  </button>
                </div>}
                {uploadStep === 'scope' && <div className={styles.scopeChoices}>
                  <button type="button" className={categoryStyles.card} data-category="licence" onClick={() => setUploadStep('assets')}>
                    <span className={categoryStyles.icon}><Icon name="link" /></span><strong>{modalMode !== 'edit' ? 'Related to an asset' : draft.assetIds.length ? 'Change asset' : 'Link to an asset'}</strong>
                  </button>
                  {(modalMode !== 'edit' || draft.assetIds.length > 0) && <button type="button" className={categoryStyles.card} onClick={() => {
                    updateDraft('assetIds', []);
                    setDocumentTypeSearch('');
                    setTypeGroup(null);
                    setShowDocumentTypeOptions(true);
                  }}>
                    <span className={categoryStyles.icon}><Icon name="document" /></span><strong>{modalMode === 'edit' ? 'Change to general document' : 'General document'}</strong>
                  </button>}
                </div>}
                {modalMode === 'upload' && uploadStep === 'files' ? (
                  <>
                  <DocumentFilePicker count={selectedFiles.length} disabled={busy} onFiles={addSelectedFiles} />

                  {selectedFiles.length ? (
                    <section className={styles.fileQueue} aria-label="Documents ready to upload">
                      <header>
                        <div>
                          <strong>Ready to upload</strong>
                          <span>{selectedFiles.length} of {MAX_DOCUMENT_FILES_PER_BATCH} files · {formatBytes(selectedFilesBytes)}</span>
                        </div>
                        <button type="button" onClick={clearSelectedFiles} disabled={busy}>Clear all</button>
                      </header>
                      <div className={styles.fileQueueList}>
                        {selectedFiles.slice(currentFilePage, currentFilePage + 1).map((file) => (
                          <article key={fileIdentity(file)}>
                            <span className={styles.fileQueueIcon}><Icon name="document" /></span>
                            <span><strong title={file.name}>{file.name}</strong><small>{formatBytes(file.size)}</small></span>
                            <PendingDocumentPreviewButton file={file}/>
                            <button type="button" className={styles.removeQueuedFile} onClick={() => removeSelectedFile(file)} disabled={busy} aria-label={`Remove ${file.name}`}><Icon name="close" /></button>
                          </article>
                        ))}
                      </div>
                      {selectedFiles.length > 1 && <nav className={styles.filePages} aria-label="Selected files">
                        <button type="button" disabled={!currentFilePage} onClick={() => setFilePage(currentFilePage - 1)}>Previous file</button>
                        <span>{currentFilePage + 1} / {selectedFiles.length}</span>
                        <button type="button" disabled={currentFilePage + 1 >= selectedFiles.length} onClick={() => setFilePage(currentFilePage + 1)}>Next file</button>
                      </nav>}
                    </section>
                  ) : null}

                  </>
                ) : null}

                {modalMode === 'edit' && uploadStep === 'details' && (
                  <button
                    type="button"
                    className={`${categoryStyles.card} ${styles.editTypeAction}`}
                    data-category={editTypeIcon}
                    aria-haspopup="dialog"
                    aria-label={`Change document type, currently ${editTypeLabel}`}
                    onClick={() => {
                      setDocumentTypeSearch('');
                      setTypeGroup(null);
                      setShowDocumentTypeOptions(true);
                    }}
                  >
                    <span className={categoryStyles.icon} aria-hidden="true"><CategoryIcon kind={editTypeIcon} /></span>
                    <span className={categoryStyles.copy}><small>Document type</small><strong>{editTypeLabel}</strong></span>
                    <span className={styles.changeTypeLabel}><Icon name="edit" /> Change</span>
                  </button>
                )}
                {uploadStep === 'details' && reviewFile}
                {uploadStep === 'details' ? <div className={styles.formGrid}>
                  {modalMode === 'edit' || selectedFiles.length <= 1 ? <label className={styles.field}>
                    <span>
                      Document title
                      {modalMode === 'edit' ? <b>*</b> : <em>Defaults to filename</em>}
                    </span>
                    <input value={draft.title} onChange={(event) => updateDraft('title', event.target.value)} maxLength={180} placeholder="e.g. Company registration certificate" required={modalMode === 'edit'} />
                  </label> : null}
                  <div className={styles.expiryFields}>
                    <label className={styles.expiryToggle}>
                      <input
                        type="checkbox"
                        checked={documentExpires}
                        aria-controls="document-expiry-date"
                        onChange={(event) => {
                          setDocumentExpires(event.target.checked);
                          if (!event.target.checked) updateDraft('expiryDate', '');
                        }}
                      />
                      <span>Set expiry date</span>
                    </label>
                    {documentExpires ? (
                      <label id="document-expiry-date" className={styles.field}>
                        <span>{selectedFiles.length > 1 ? 'Expiry for all files' : 'Expiry or renewal date'} <em>Optional</em></span>
                        <DateInput value={draft.expiryDate} onValueChange={(value) => updateDraft('expiryDate', value)} />
                      </label>
                    ) : null}
                  </div>
                  <label className={`${styles.field} ${styles.notesField}`}>
                    <span>
                      {selectedFiles.length > 1 ? 'Note for all files' : 'Notes'}{' '}
                      {draft.documentType === 'other' ? <b>*</b> : <em>Optional</em>}
                    </span>
                    <textarea
                      value={draft.notes}
                      onChange={(event) => updateDraft('notes', event.target.value)}
                      maxLength={5000}
                      rows={2}
                      placeholder={draft.documentType === 'other'
                        ? 'Describe what this document is'
                        : selectedFiles.length > 1
                          ? 'Add a shared note'
                          : 'Add a note'}
                    />
                  </label>
                </div> : null}

                {modalMode === 'upload' && uploadStep === 'assets' && (initialAssetId || uploadContext) ? (
                  <section className={styles.lockedAssetLink} aria-labelledby="linked-asset-heading">
                    <span className={styles.lockedAssetIcon}><Icon name="link" /></span>
                    <div>
                      <span>Document will be linked to</span>
                      <h3 id="linked-asset-heading">{selectedAsset?.title ?? 'Selected asset'}</h3>
                      <p>{selectedAsset?.meta || 'This link is fixed for the asset-card upload.'}</p>
                    </div>
                    <strong>Linked</strong>
                  </section>
                ) : null}
                </fieldset>
                </div>
              </div>

              {modalMode === 'filter' && uploadStep === 'scope' && filter && (
                <footer className={`${styles.modalFooter} ${wizardStyles.footer}`}>
                  <button type="button" className={`${styles.cancelButton} ${wizardStyles.secondaryAction}`} onClick={() => {
                    setFilter(null);
                    closeModal();
                  }}>Turn filter off</button>
                </footer>
              )}
              {businessVault && modalMode === 'upload' && uploadStep === 'scope' && <footer className={styles.modalFooter}>
                <button type="button" data-document-back className={styles.cancelButton} onClick={returnToPreviousUploadStep}>Back</button>
              </footer>}
              {uploadStep !== 'destination' && (uploadStep !== 'scope' || modalMode === 'edit') && <footer className={`${styles.modalFooter} ${wizardStyles.footer}`}>
                <span className={styles.srOnly} role="status" aria-live="polite">
                  {uploadProgress ? `Uploading document ${uploadProgress.current} of ${uploadProgress.total}.` : ''}
                </span>
                <button
                  type="button"
                  data-document-back
                  className={`${styles.cancelButton} ${wizardStyles.secondaryAction}`}
                  disabled={busy}
                  onClick={uploadStep !== 'assets' && uploadStep !== 'scope' ? returnToPreviousUploadStep : closeModal}
                >
                  {uploadStep !== 'assets' && uploadStep !== 'scope' ? <><Icon name="chevron-left" /> Back</> : 'Cancel'}
                </button>
                <button type="submit" className={`${styles.uploadButton} ${wizardStyles.primaryAction}`} disabled={busy}>
                  {busy
                    ? <span className={styles.buttonSpinner} />
                    : <Icon name={!finalSlide ? 'chevron-right' : modalMode === 'upload' ? 'upload' : 'edit'} />}
                  {documentActionLabel()}
                </button>
              </footer>}
            </form>
          </section>
        </div>
      ) : null}

      {modalMode && showDocumentTypeOptions ? (
        <div className={`${styles.modalBackdrop} ${downloadStyles.backdrop}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget) closeDocumentTypePicker(); }}>
          <section ref={documentTypeModalRef} className={`${downloadStyles.dialog} ${categoryStyles.dialog}`} data-download-dialog="true" role="dialog" aria-modal="true" aria-labelledby="document-type-title">
            <header data-download-header="true">
              <div>
                <h2 id="document-type-title">{typeGroup ? assetTypeGroups[typeGroup] : 'Choose a document type'}</h2>
                {assetSubheader}
              </div>
              <button type="button" onClick={closeModal} aria-label="Close document type chooser" data-modal-close="true">×</button>
            </header>
            {uploadContext?.initialFiles?.length ? reviewFile : null}
            <input className={styles.documentTypeSearch} type="search" value={documentTypeSearch} onChange={(event) => setDocumentTypeSearch(event.target.value)} placeholder="Search types" aria-label="Search document types" data-modal-initial-focus="true" />
            <div className={categoryStyles.cards} data-document-types>
              {visibleGroups.map(group => (
                <button key={group} type="button" className={categoryStyles.card} data-category={documentIcons[group]} onClick={() => {
                  setTypeGroup(group);
                  documentTypeModalRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
                }}>
                  <span className={categoryStyles.icon}><CategoryIcon kind={documentIcons[group]} /></span>
                  <span className={categoryStyles.copy}><strong>{assetTypeGroups[group]}</strong><small>{groupDescriptions[group]}</small></span>
                </button>
              ))}
              {visibleTypes.map((option) => {
                const icon = option.value === 'service-record' ? 'service_plan' : documentIcons[option.category];
                const label = (typeGroup && groupedTypeLabels[option.value]) || shortTypeLabels[option.value] || option.label;
                return <button key={option.value} type="button" className={`${categoryStyles.card} ${styles.documentTile}`} data-category={icon} title={option.label} aria-pressed={draft.documentType === option.value} onClick={() => selectDocumentType(option.value)}>
                  <span className={categoryStyles.icon}><CategoryIcon kind={icon} /></span>
                  <span className={categoryStyles.copy}><strong>{label}</strong><small>{option.description}</small></span>
                </button>;
              })}
            </div>
            {!filteredDocumentTypes.length && <p role="status">No matches.</p>}
            <footer data-download-footer="true">
              <button data-document-back className={styles.typeBack} type="button" onClick={() => {
                if (!typeGroup) return closeDocumentTypePicker();
                setTypeGroup(null);
                setDocumentTypeSearch('');
                documentTypeModalRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
              }}>Back</button>
              {modalMode === 'filter' && !typeGroup && <button type="button" onClick={() => applyFilter(null)}>All types</button>}
              {modalMode === 'edit' && !draft.documentType && !typeGroup && (
                <button type="button" onClick={() => { setShowDocumentTypeOptions(false); setUploadStep('details'); }}>Keep unclassified</button>
              )}
            </footer>
          </section>
        </div>
      ) : null}

      {showAssetPicker ? (
        <div
          className={`${styles.modalBackdrop} ${styles.assetPickerBackdrop}`} data-website-overlay
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}
        >
          <form
            onSubmit={submitDocument}
            ref={assetPickerModalRef}
            className={`${styles.assetSelectionModal} ${pickerStyles.modal}`}
            data-asset-choice-modal="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="asset-picker-title"
            aria-describedby="asset-picker-description"
          >
            <header className={styles.assetSelectionHeader} data-asset-choice-header="true">
              <div>
                <h2 id="asset-picker-title">{choosingClient ? 'Choose client asset' : 'Choose assets'}</h2>
                <p id="asset-picker-description">{choosingClient ? 'Choose where to save the document.' : 'Select the saved assets these documents belong to.'}</p>
              </div>
              <button type="button" onClick={closeModal} disabled={busy} aria-label="Close asset chooser" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <div className={styles.assetSelectionBody} data-asset-choice-surface="true">
              {modalNotice ? <div className={styles.modalNotice} role="alert">{modalNotice.message}</div> : null}
              <div className={styles.assetSelectionToolbar} data-asset-choice-toolbar="true">
                <input
                  className={styles.assetSelectionSearch}
                  type="search"
                  value={assetSearch}
                  disabled={busy}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
                  onChange={(event) => setAssetSearch(event.target.value)}
                  placeholder="Search assets..."
                  aria-label="Search assets"
                  data-modal-initial-focus="true"
                />
                {!choosingClient && <div className={styles.assetSelectionToolbarActions}>
                  <button type="button" className={styles.cancelButton} onClick={toggleAllFilteredAssets} disabled={busy || !filteredAssets.length} aria-pressed={allFilteredAssetsSelected}>
                    {allFilteredAssetsSelected ? `Unselect shown (${filteredAssets.length})` : `Select all shown (${filteredAssets.length})`}
                  </button>
                  <button type="button" className={styles.cancelButton} onClick={() => setAssetSearch('')} disabled={busy}>
                    Clear
                  </button>
                </div>}
              </div>

              {choosingClient ? <div className={styles.assetSelectionList} data-asset-choice-list="true">
                {visibleClients.map(option => <button type="button" key={option.endpoint} className={styles.assetSelectionRow} data-asset-choice-row="true" onClick={() => {
                  setClientAsset(option);
                  updateDraft('assetIds', [option.id]);
                  setTypeGroup(null);
                  setDocumentTypeSearch('');
                  setShowDocumentTypeOptions(true);
                }}>
                  <span className={styles.assetSelectionCopy}><strong>{option.title}</strong><small>{option.client}</small></span>
                  <AssetChooseIcon selected={false} />
                </button>)}
                {!visibleClients.length && <p className={styles.assetSelectionEmpty}>{clientLoading ? 'Loading client assets…' : assetSearch ? 'No matching assets.' : 'No client has granted document upload access.'}</p>}
              </div> : showAssetPicker && assets.length ? (
                <div className={styles.assetSelectionList} data-asset-choice-list="true">
                  {filteredAssets.length ? filteredAssets.map((asset) => {
                    const checked = draft.assetIds.includes(asset.id);
                    return (
                      <label
                        key={asset.id}
                        className={`${styles.assetSelectionRow} ${checked ? styles.assetSelectionRowSelected : ''}`}
                        data-asset-choice-row="true"
                        data-asset-choice-selected={checked ? 'true' : undefined}
                      >
                        <input type="checkbox" checked={checked} disabled={busy} onChange={() => toggleAsset(asset.id)} />
                        <span className={styles.assetSelectionCopy} data-asset-choice-copy="true">
                          <strong>{asset.title}</strong>
                          {(asset.detail ?? asset.meta) && <small data-asset-choice-meta="true">{asset.detail ?? asset.meta}</small>}
                          <AssetPickerDetail>{[asset.categoryLabel, asset.methodLabel].filter(Boolean).join(' · ') || 'Asset Register item'}</AssetPickerDetail>
                          <AssetSerialNumber value={asset.serialNumber} />
                        </span>
                        <span className={styles.assetSelectionValue} data-asset-choice-value="true">
                          <span className={`${pickerStyles.select} ${pickerStyles.multi}`}>
                            <i aria-hidden="true">{checked ? '✓' : ''}</i>
                            <strong>{checked ? 'Selected' : 'Select'}</strong>
                          </span>
                        </span>
                      </label>
                    );
                  }) : <div className={styles.assetSelectionEmpty}>No assets match your search.</div>}
                </div>
              ) : (
                <div className={styles.assetSelectionEmpty}>No assets are available yet. You can still save these documents and link assets later.</div>
              )}

            </div>

            <footer className={styles.assetSelectionFooter} data-asset-choice-footer="true">
              <span role="status" aria-live="polite">
                {choosingClient ? '' : draft.assetIds.length
                  ? `${draft.assetIds.length} ${draft.assetIds.length === 1 ? 'asset selected' : 'assets selected'}`
                  : 'Select one or more assets'}
              </span>
              <button type="button" data-document-back className={styles.cancelButton} disabled={busy} onClick={returnToPreviousUploadStep}>
                {modalMode === 'upload' && desktop.workspace ? 'Cancel' : <><Icon name="chevron-left" /> Back</>}
              </button>
              {!choosingClient && <button type="submit" className={styles.uploadButton} data-asset-choice-action="primary" disabled={busy || !draft.assetIds.length}>
                {documentActionLabel()}
              </button>}
            </footer>
          </form>
        </div>
      ) : null}

      {documentPendingDelete ? (
        <div className={`${styles.modalBackdrop} ${styles.accountDocumentBackdrop}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget && !busyRef.current) setDocumentPendingDelete(null); }}>
          <section ref={deleteModalRef} className={`${styles.confirmationModal} ${styles.accountDocumentModal} ${accountStyles.modalTheme}`} role="dialog" aria-modal="true" aria-labelledby="document-delete-title">
            <header className={`${styles.modalHeader} ${styles.compactModalHeader}`}>
              <div>
                <h2 id="document-delete-title">
                  {view === 'recycle-bin'
                    ? 'Are you sure you want to permanently delete this document?'
                    : 'Are you sure you want to delete this document?'}
                </h2>
              </div>
              <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={() => setDocumentPendingDelete(null)} disabled={busy} aria-label="Close delete confirmation" data-modal-initial-focus="true" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>

            <div className={styles.confirmationBody}>
              {modalNotice ? (
                <div className={styles.modalNotice} role="alert">
                  <Icon name="info" />
                  <span>{modalNotice.message}</span>
                  <button type="button" onClick={() => setModalNotice(null)} aria-label="Dismiss error" data-modal-close="true"><Icon name="close" /></button>
                </div>
              ) : null}
              <p>
                {view === 'recycle-bin'
                  ? 'This cannot be undone. The document file, details and asset links will be permanently removed.'
                  : 'The document will move to the Recycle Bin and can be restored for 90 days.'}
              </p>
              <div className={styles.selectedDocumentCard}>
                <span>Selected document</span>
                <strong>{documentPendingDelete.title}</strong>
                <p>
                  {documentPendingDelete.fileName} · {getAccountDocumentTypeLabel(documentPendingDelete.documentType) ?? categoryLabel(documentPendingDelete.category)} · {formatBytes(documentPendingDelete.byteSize)}
                </p>
                <small>
                  {documentPendingDelete.assetLinks.length
                    ? `Linked to ${documentPendingDelete.assetLinks.map((asset) => asset.title).join(', ')}`
                    : 'Account-level document'}
                </small>
              </div>
            </div>

            <footer className={styles.modalFooter}>
              <button type="button" className={styles.cancelButton} disabled={busy} onClick={() => setDocumentPendingDelete(null)}>Cancel</button>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={busy}
                onClick={() => void (view === 'recycle-bin' ? permanentlyDeleteDocument() : moveToRecycleBin())}
              >
                {busy ? <span className={styles.buttonSpinner} /> : <Icon name="trash" />}
                {busy
                  ? view === 'recycle-bin' ? 'Permanently deleting…' : 'Deleting…'
                  : view === 'recycle-bin' ? 'Yes, permanently delete' : 'Yes, delete document'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
  return uploadContext ? createPortal(<div className={styles.uploadHost}>{content}</div>, document.body) : <div className={styles.page}>{content}</div>;
}

