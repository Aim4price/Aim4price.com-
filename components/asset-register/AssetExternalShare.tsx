'use client';
import ShareNextIcon from './ShareNextIcon';
import { createAssetSharePdf } from '../../lib/asset-share-pdf';
import { createAssetShareCards } from '../../lib/asset-share-cards';
import ShareDisclaimer from './ShareDisclaimer';
import ShareDisclosureDialog from './ShareDisclosureDialog';
import disclosureStyles from './ShareDisclosureDialog.module.css';
import choiceStyles from './InsideShareDialog.module.css';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildEmailShareUrl,
  buildExternalAssetShareCopy,
  buildWhatsAppShareUrl,
  type ExternalAssetShareItem,
} from '../../lib/asset-external-share';
import {
  createExternalShareFileCache,
  prepareExternalShareFiles,
  type ExternalShareFileSource,
} from '../../lib/external-file-share';
import styles from './AssetExternalShare.module.css';

export type { ExternalShareFileSource } from '../../lib/external-file-share';

type IconProps = { className?: string };
type ShareTarget = 'email' | 'whatsapp';
type AttachmentPreparation = {
  status: 'idle' | 'preparing' | 'ready' | 'error';
  files: File[];
  error: string;
};

const EMPTY_REPORT_FILES: ExternalShareFileSource[] = [];
const MAX_SHARE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_SHARE_TOTAL_BYTES = 75 * 1024 * 1024;

function Aim4priceIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 19V7l8-4 8 4v12" />
      <path d="M8 19v-7h8v7" />
      <path d="M3 19h18" />
      <path d="M9 8h6" />
    </svg>
  );
}

function OutsideIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.6 6.8-4.2" />
      <path d="m8.6 13.4 6.8 4.2" />
    </svg>
  );
}

function WhatsAppIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.009-.371-.011-.57-.011-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.693.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.981.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.436-9.884 9.892-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.892 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.14 1.588 5.945L.057 24l6.3-1.654a11.882 11.882 0 0 0 5.69 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

function EmailIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function ReportsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v5h5" />
      <path d="M9 17v-3M12 17v-5M15 17v-7" />
    </svg>
  );
}

function PhotosIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m4 17 5-5 3.5 3.5 2.5-2.5 5 5" />
    </svg>
  );
}

function CheckIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}

function CloseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="m7 7 10 10M17 7 7 17" />
    </svg>
  );
}

function slugFileName(value: string): string {
  return String(value || 'aim4price-asset')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'aim4price-asset';
}

function photoExtension(url: string): string {
  const pathname = (() => {
    try {
      return new URL(url, 'https://www.aim4price.com').pathname;
    } catch {
      return '';
    }
  })();
  const extension = /\.(jpe?g|png|webp)$/i.exec(pathname)?.[1]?.toLowerCase();
  return extension === 'jpeg' ? 'jpg' : extension || 'jpg';
}

function photoContentType(extension: string): string {
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function photoShareUrl(url: string): string {
  try {
    const parsed = new URL(url, 'https://www.aim4price.com');
    if (!parsed.pathname.startsWith('/api/asset-register/uploads/')) return url;
    parsed.searchParams.set('share', '1');
    // Always fetch internal uploads from the current app origin. Normal image
    // requests may redirect to object storage, whose CORS policy is not part of
    // the native file-sharing contract.
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url;
  }
}

function credentialsForUrl(url: string): RequestCredentials {
  if (typeof window === 'undefined') return 'include';
  try {
    return new URL(url, window.location.href).origin === window.location.origin ? 'include' : 'omit';
  } catch {
    return 'include';
  }
}

function attachmentSummary(photoCount: number, reportCount: number): string {
  const parts = [
    photoCount ? `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}` : '',
    reportCount ? `${reportCount} Aim4price ${reportCount === 1 ? 'report' : 'reports'}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' and ') : 'No attachments selected';
}

export function AssetShareDestinationPicker({
  onSendLink,
  onInside,
  onOutside,
  disabled = false,
}: {
  onSendLink: () => void;
  onInside: () => void;
  onOutside: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={`${choiceStyles.grid} ${choiceStyles.pickerGrid} ${choiceStyles.destinationGrid}`}>
      <button type="button" className={choiceStyles.card} data-tone="link" onClick={onSendLink} disabled={disabled}>
        <span className={choiceStyles.icon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg></span>
        <span className={choiceStyles.copy}><strong>Copy link</strong><small>Copy a link to share this asset</small></span>
      </button>
      <button type="button" className={choiceStyles.card} onClick={onInside} disabled={disabled}>
        <span className={choiceStyles.icon}><Aim4priceIcon /></span>
        <span className={choiceStyles.copy}>
          <strong>Inside Aim4price</strong>
          <small>Share with an Aim4price partner</small>
        </span>
      </button>

      <button type="button" className={choiceStyles.card} data-tone="outside" onClick={onOutside} disabled={disabled}>
        <span className={choiceStyles.icon}><OutsideIcon /></span>
        <span className={choiceStyles.copy}>
          <strong>Outside Aim4price</strong>
          <small>Share via WhatsApp or Email</small>
        </span>
      </button>
    </div>
  );
}

export default function AssetExternalShare({
  shareName,
  messageBody,
  assets,
  recipient,onConfirmedShare,availabilityUrl,availabilityRequest,
  reportFiles = EMPTY_REPORT_FILES,
  onAddAim4priceReport,
  onRemoveAim4priceReport,
}: {
  shareName: string;
  availabilityUrl?: string;
  availabilityRequest?: RequestInit;
  onConfirmedShare?:()=>Promise<void>;
  messageBody?: string;
  recipient?: {name:string;email:string;phone:string};
  assets: ExternalAssetShareItem[];
  reportFiles?: ExternalShareFileSource[];
  onAddAim4priceReport: () => void;
  onRemoveAim4priceReport: (reportId: string) => void;
}) {
  const [awaitingConfirmation,setAwaitingConfirmation]=useState(false);
  const [confirming,setConfirming]=useState(false);
  async function confirmExternalDelivery(){
    if(!onConfirmedShare||confirming)return;
    setConfirming(true);
    try{await onConfirmedShare();}
    catch(e){setShareStatus(e instanceof Error?e.message:'Could not record your share. Please retry.');}
    finally{setConfirming(false);}
  }
  const [includePhotos, setIncludePhotos] = useState(false);
  const [editedMessage, setEditedMessage] = useState<{scope:string;body:string}|null>(null);
  const messageScope = JSON.stringify([shareName, assets, messageBody]);
  const [preparedSignature, setPreparedSignature] = useState('');
  const [preparationAttempt, setPreparationAttempt] = useState(0);
  const [sendingTarget, setSendingTarget] = useState<ShareTarget | null>(null);
  const [shareStatus, setShareStatus] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [downloadFiles, setDownloadFiles] = useState<{file: File; url: string}[]>([]);
  const cardCache = useRef(new Map<string, Promise<File[]>>());
  const [preparation, setPreparation] = useState<AttachmentPreparation>({
    status: 'idle',
    files: [],
    error: '',
  });
  const [attachmentFileCache] = useState(() => createExternalShareFileCache());

  const photoFiles = useMemo<ExternalShareFileSource[]>(() => assets.flatMap((asset, assetIndex) => (
    asset.photoUrls.map((url, photoIndex) => {
      const extension = photoExtension(url);
      const preparedUrl = photoShareUrl(url);
      return {
        id: `photo:${assetIndex}:${photoIndex}:${url}`,
        kind: 'photo',
        label: `${asset.title} photo ${photoIndex + 1}`,
        description: 'Saved asset photo',
        fileName: `asset-${assetIndex + 1}-${slugFileName(asset.title)}-${slugFileName(asset.serialNumber || "no-serial")}-photo-${photoIndex + 1}.${extension}`,
        contentType: photoContentType(extension),
        credentials: credentialsForUrl(preparedUrl),
        url: preparedUrl,
      };
    })
  )), [assets]);
  const savedPhotoCount = photoFiles.length;
  const selectedPhotoCount = includePhotos ? savedPhotoCount : 0;
  const selectedSources = useMemo(
    () => [...(includePhotos ? photoFiles : []), ...reportFiles],
    [includePhotos, photoFiles, reportFiles],
  );
  const defaultCopy = useMemo(
    () => {
      const generated = buildExternalAssetShareCopy(shareName, assets, {
        attachedPhotoCount: selectedPhotoCount,
        attachedReportCount: reportFiles.length,
      });
      return messageBody ? { ...generated, body: messageBody } : generated;
    },
    [assets, reportFiles.length, selectedPhotoCount, shareName, messageBody],
  );
  const copy = { ...defaultCopy, body: editedMessage?.scope === messageScope ? editedMessage.body : defaultCopy.body };
  const whatsappHref = useMemo(() => buildWhatsAppShareUrl(copy, recipient?.phone), [copy, recipient?.phone]);
  const emailHref = useMemo(() => buildEmailShareUrl(copy, recipient?.email), [copy, recipient?.email]);
  const selectedAttachmentCount = selectedPhotoCount + reportFiles.length;
  const usePdf = selectedAttachmentCount > 10;
  const selectedSourceSignature = JSON.stringify([selectedSources, includePhotos, assets, usePdf ? copy.body : null]);
  const outboundCount = usePdf ? 1 : selectedAttachmentCount;
  const consentKey = JSON.stringify([assets, selectedSourceSignature, recipient, copy.body]);
  const [acceptedKey, setAcceptedKey] = useState('');
  const [pendingShare, setPendingShare] = useState<{target: ShareTarget; key: string} | null>(null);
  const disclosureId = useId();
  const shareTrigger = useRef<HTMLButtonElement | null>(null);
  const accepted = acceptedKey === consentKey;
  const isPreparing = preparation.status === 'preparing' || (selectedAttachmentCount > 0 && preparedSignature !== selectedSourceSignature);
  const isSending = sendingTarget !== null;

  useEffect(() => {
    let cancelled = false;

    if (!selectedAttachmentCount) {
      setPreparation({ status: 'idle', files: [], error: '' });
      return () => {
        cancelled = true;
      };
    }

    setPreparedSignature(selectedSourceSignature);
    setPreparation({ status: 'preparing', files: [], error: '' });

    void prepareExternalShareFiles(selectedSources, attachmentFileCache)
      .then(async (sourceFiles) => {
        if (cancelled) return;
        const files: File[] = [];
        if (includePhotos) {
          let offset = 0;
          for (let index = 0; index < assets.length; index++) {
            if (cancelled) return;
            const asset = assets[index];
            const originals = sourceFiles.slice(offset, offset + asset.photoUrls.length);
            const cardKey = JSON.stringify([index, asset]);
            let cards = cardCache.current.get(cardKey);
            if (!cards) {
              cards = createAssetShareCards(asset, originals, index);
              cardCache.current.set(cardKey, cards);
              void cards.catch(() => cardCache.current.delete(cardKey));
            }
            files.push(...await cards);
            offset += asset.photoUrls.length;
          }
          files.push(...sourceFiles.slice(offset));
        } else files.push(...sourceFiles);
        if (cancelled) return;
        const oversized = files.find((file) => file.size > MAX_SHARE_FILE_BYTES);
        if (oversized) {
          throw new Error(`“${oversized.name}” is larger than 25 MB.`);
        }
        const totalBytes = files.reduce((total, file) => total + file.size, 0);
        if (totalBytes > MAX_SHARE_TOTAL_BYTES) {
          throw new Error('The selected attachments are larger than 75 MB in total.');
        }
        const outboundFiles = usePdf ? [await createAssetSharePdf(copy.body, files, shareName)] : files;
        if (cancelled) return;
        setPreparation({ status: 'ready', files: outboundFiles, error: '' });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPreparation({
          status: 'error',
          files: [],
          error: error instanceof Error ? error.message : 'The selected attachments could not be prepared.',
        });
      });

    return () => {
      cancelled = true;
    };
  // The signature deliberately keeps controlled arrays with identical files from refetching.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachmentFileCache, preparationAttempt, selectedSourceSignature]);

  useEffect(() => {
    const downloads = preparation.status === 'ready'
      ? preparation.files.map(file => ({file, url: URL.createObjectURL(file)}))
      : [];
    setDownloadFiles(downloads);
    return () => { downloads.forEach(({url}) => URL.revokeObjectURL(url)); };
  }, [preparation]);

  function togglePhotos() {
    setIncludePhotos((current) => !current);
    setShareStatus('');
  }

  function removeReport(reportId: string) {
    onRemoveAim4priceReport(reportId);
    setShareStatus('');
  }

  function openDisclosure(target: ShareTarget, trigger: HTMLButtonElement) {
    setAwaitingConfirmation(false);
    shareTrigger.current = trigger;
    setShowRecovery(false);
    setShareStatus('');
    setAcceptedKey('');
    setPendingShare({target, key: consentKey});
  }

  function closeDisclosure() {
    setPendingShare(null);
    setAcceptedKey('');
    shareTrigger.current?.focus();
  }

  async function checkAvailability() {
    const response = await fetch(availabilityUrl!, {method:'HEAD', ...availabilityRequest, cache:'no-store'}).catch(() => null);
    if (response?.ok) return true;
    setShareStatus(response?.status === 404 ? 'This asset is no longer available.' : 'Could not verify access. Please try again.');
    return false;
  }
  async function sendShare(target: ShareTarget) {
    if (!accepted || !pendingShare || pendingShare.key !== consentKey || pendingShare.target !== target || isSending) return;
    if (availabilityUrl && !await checkAvailability()) return;
    setShareStatus('');
    setShowRecovery(false);

    if (!selectedAttachmentCount) {
      if (target === 'email') {
        window.location.assign(emailHref);
      } else {
        window.open(whatsappHref, '_blank', 'noopener,noreferrer');
      }
      if(onConfirmedShare)setAwaitingConfirmation(true);
      return;
    }

    if (preparation.status === 'error') {
      setPreparationAttempt((current) => current + 1);
      setShareStatus('Trying to prepare the attachments again…');
      return;
    }

    if (preparedSignature !== selectedSourceSignature || preparation.status !== 'ready' || preparation.files.length !== outboundCount) {
      setShareStatus('Please wait while the attachments finish preparing.');
      return;
    }

    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      setShowRecovery(true);
      setShareStatus(target === 'whatsapp' ? 'This browser cannot share attachments directly.' : 'Direct file sharing is unavailable. Download the attachments below and attach them in your email app.');
      return;
    }

    const shareData: ShareData = {
      files: preparation.files,
      ...(usePdf ? {} : {title: copy.subject, text: copy.body}),
    };
    let canSharePayload = false;
    try {
      // Validate the exact payload that will be sent. Some mobile browsers can
      // share files alone but cannot share a files-plus-message combination.
      canSharePayload = navigator.canShare(shareData);
    } catch {
      canSharePayload = false;
    }
    if (!canSharePayload) {
      setShowRecovery(true);
      setShareStatus(target === 'whatsapp' ? 'This device cannot share these attachments directly.' : 'This device cannot share these attachments and message directly. Download the files below instead.');
      return;
    }

    setSendingTarget(target);
    try {
      await navigator.share(shareData);
      setShareStatus('Files handed to your device’s share menu. Complete sending in your chosen app.');
      if(onConfirmedShare)setAwaitingConfirmation(true);else closeDisclosure();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setShareStatus('Sharing cancelled. Your message and attachments are still ready.');
      } else {
        setShowRecovery(true);
        setShareStatus(target === 'whatsapp' ? 'Attachment sharing was blocked. Your selection is still here.' : 'Attachment sharing was blocked. Download the files below and attach them in your email app.');
      }
    } finally {
      setSendingTarget(null);
    }
  }

  const attachmentStatus = preparation.status === 'preparing'
    ? usePdf ? 'Preparing one PDF…' : 'Preparing attachments…'
    : preparation.status === 'error'
      ? preparation.error
      : usePdf ? `1 PDF · ${attachmentSummary(selectedPhotoCount, reportFiles.length)}` : attachmentSummary(selectedPhotoCount, reportFiles.length);

  return (
    <section className={styles.externalPanel} aria-label="Share outside Aim4price">
      {recipient ? <div className={styles.shareContext}><strong>To: {recipient.name}</strong><small>{recipient.email} {recipient.phone}</small></div> : null}
      <div className={styles.shareContext}>
        <strong>{assets.length === 1 ? assets[0]?.title : shareName}</strong>
        <small>{assets.length} {assets.length === 1 ? 'asset' : 'assets'}</small>
      </div>

      <div className={styles.shareLayout}>
        <article className={styles.messageCard}>
          <div className={styles.sectionHeader}>
            <label htmlFor={`${disclosureId}-message`}>Message</label>
            <button type="button" onClick={() => setEditedMessage(null)} disabled={isSending}>Reset message</button>
          </div>
          <textarea id={`${disclosureId}-message`} className={styles.messagePreview} aria-label="External asset details message" value={copy.body} onChange={event => { setEditedMessage({scope:messageScope,body:event.target.value}); setShareStatus(''); }} disabled={isSending} rows={14}/>
        </article>

        <aside className={styles.attachmentsCard} aria-labelledby="optional-attachments-title">
          <div className={styles.attachmentsHeader}>
            <div>
              <h4 id="optional-attachments-title">Attachments</h4>
            </div>
            <span className={styles.attachmentCount}>{selectedAttachmentCount}</span>
          </div>

          <label className={`${styles.photoToggle} ${includePhotos ? styles.photoToggleSelected : ''} ${!savedPhotoCount ? styles.photoToggleDisabled : ''}`}>
            <input type="checkbox" checked={includePhotos} onChange={togglePhotos} disabled={!savedPhotoCount} />
            <span className={styles.attachmentIcon}><PhotosIcon /></span>
            <span className={styles.attachmentCopy}>
              <strong>Include photos</strong>
              <small>{savedPhotoCount ? `${savedPhotoCount} photos · numbered to match the asset list` : 'No saved photos'}</small>
            </span>
            <span className={styles.toggleControl} aria-hidden="true"><span><CheckIcon /></span></span>
          </label>

          {includePhotos && <p className={styles.photoOptions}>Each photo carries its asset’s number from the message. All photos of the same asset use the same number.</p>}

          <button type="button" className={styles.addReportButton} onClick={onAddAim4priceReport}>
            <span className={styles.attachmentIcon}><ReportsIcon /></span>
            <span className={styles.attachmentCopy}>
              <strong>{reportFiles.length ? 'Add another report' : 'Add report'}</strong>
            </span>
            <ShareNextIcon />
          </button>

          {reportFiles.length ? (
            <div className={styles.attachedReports} aria-label="Attached Aim4price reports">
              {reportFiles.map((report) => (
                <div key={report.id} className={styles.attachedReport}>
                  <span className={styles.reportFileIcon}><ReportsIcon /></span>
                  <span><strong>{report.label}</strong><small>{report.fileName}</small></span>
                  <button type="button" onClick={() => removeReport(report.id)} aria-label={`Remove ${report.label}`}><CloseIcon /></button>
                </div>
              ))}
            </div>
          ) : null}

          {usePdf && <p className={styles.photoOptions}>Large selection: your complete message, numbered photos and selected PDF reports will be combined into one PDF. No separate batches.</p>}
          <div className={`${styles.attachmentStatus} ${preparation.status === 'error' ? styles.attachmentStatusError : ''}`} role="status" aria-live="polite">
            {attachmentStatus}
          </div>
        </aside>
      </div>

      <footer className={styles.sendFooter}>
        <div className={styles.sendLead}>
          <span>{selectedAttachmentCount
            ? recipient ? `Choose an app and select ${recipient.name} (${recipient.email || recipient.phone}) in the share menu.` : 'Choose an app in the share menu.'
            : 'Only selected attachments are shared.'}</span>
          {shareStatus ? <small role="status" aria-live="polite">{shareStatus}</small> : null}
        </div>
        <div className={styles.sendButtons}>
          <button type="button" className={`${styles.sendButton} ${styles.emailButton}`} onClick={event => openDisclosure('email', event.currentTarget)} disabled={isPreparing || isSending}>
            <span className={styles.sendIcon}><EmailIcon /></span>
            <span><strong>{sendingTarget === 'email' ? 'Opening…' : 'Email'}</strong></span>
          </button>
          <button type="button" className={`${styles.sendButton} ${styles.whatsappButton}`} onClick={event => openDisclosure('whatsapp', event.currentTarget)} disabled={isPreparing || isSending}>
            <span className={styles.sendIcon}><WhatsAppIcon /></span>
            <span><strong>{sendingTarget === 'whatsapp' ? 'Opening…' : 'WhatsApp'}</strong></span>
          </button>
        </div>
      </footer>
      {pendingShare && <ShareDisclosureDialog shareLayout title={`Share via ${pendingShare.target === 'email' ? 'Email' : 'WhatsApp'}`} titleId={disclosureId} closeLabel="Close sharing disclosure" onClose={closeDisclosure}>
        <p className={disclosureStyles.description}>Share {assets.length === 1 ? 'this asset' : `${assets.length} assets`} via {pendingShare.target === 'email' ? 'Email' : 'WhatsApp'}.</p>
        <p className={disclosureStyles.hint}>{usePdf ? `One PDF containing ${attachmentSummary(selectedPhotoCount, reportFiles.length)}` : attachmentSummary(selectedPhotoCount, reportFiles.length)}. {recipient ? `Recipient: ${recipient.name}.` : 'Choose the recipient in your sharing app.'}</p>
        <p className={disclosureStyles.hint}>{pendingShare.target === 'whatsapp'
          ? 'WhatsApp: choose WhatsApp and your recipient in the device share menu, then press Send. Large selections are shared as one PDF; photos appear inside the document.'
          : 'Email: attachments use your device’s share menu and a compatible email app. Opening a normal email draft cannot attach files automatically. Your email provider may also limit attachment size.'}</p>
        <ShareDisclaimer accepted={accepted} onChange={value => setAcceptedKey(value ? pendingShare.key : '')} />
        {pendingShare.key !== consentKey && <p role="alert">Your selection changed. Close this dialog and check the details before sharing.</p>}
        {shareStatus && <p role="status" aria-live="polite">{shareStatus}</p>}
        {accepted && pendingShare.key === consentKey && !isPreparing && preparation.status === 'ready' && downloadFiles.length > 0 && <div className={styles.recovery}>
          <p>{showRecovery ? 'Direct sharing is unavailable. ' : 'Prefer to attach files yourself? '}Download {downloadFiles.length === 1 ? 'the file' : 'each file'} below, then open {pendingShare.target === 'email' ? 'your email app' : 'WhatsApp'} and attach {downloadFiles.length === 1 ? 'it' : 'them'} manually.</p>
          {downloadFiles.map(({file, url}, index) => <a key={url} className={styles.messagePartLink} href={availabilityUrl ? undefined : url} download={file.name} role="link" tabIndex={0}
            onKeyDown={event=>{if(availabilityUrl && event.key==='Enter')event.currentTarget.click();}}
            onClick={async event=>{
              if (!availabilityUrl) return;
              event.preventDefault();
              if (!await checkAvailability()) return;
              const link=document.createElement('a'); link.href=url; link.download=file.name; link.click();
            }}>Download {usePdf ? 'PDF' : `${index + 1}: ${file.name}`}</a>)}
          {availabilityRequest ? <button type="button" className={styles.messagePartLink} onClick={async () => {
            if (!await checkAvailability()) return;
            if (pendingShare.target === 'email') window.location.assign(emailHref);
            else window.open(whatsappHref,'_blank','noopener,noreferrer');
          }}>Open {pendingShare.target === 'email' ? 'email draft' : 'WhatsApp'} · attach downloaded files</button>
          : <a onClick={()=>{if(onConfirmedShare)setAwaitingConfirmation(true);}} className={styles.messagePartLink} href={pendingShare.target === 'email' ? emailHref : whatsappHref} target={pendingShare.target === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer">Open {pendingShare.target === 'email' ? 'email draft' : 'WhatsApp'} · attach downloaded files</a>}
          <p>The message is included. Downloaded files are not attached automatically.</p>
        </div>}
        <div className={disclosureStyles.actions}>
          {awaitingConfirmation&&onConfirmedShare?<button type="button" className={disclosureStyles.continue} disabled={confirming} onClick={()=>void confirmExternalDelivery()}>Confirm I shared it</button>:<button type="button" className={disclosureStyles.continue} disabled={!accepted || pendingShare.key !== consentKey || isPreparing || isSending} onClick={() => void sendShare(pendingShare.target)}>{showRecovery ? 'Retry sharing with ' : 'Continue to '}{pendingShare.target === 'email' ? 'Email' : 'WhatsApp'}</button>}
        </div>
      </ShareDisclosureDialog>}
    </section>
  );
}
