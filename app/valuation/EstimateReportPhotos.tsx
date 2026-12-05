'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';

import { MAX_ESTIMATE_REPORT_PHOTOS } from '../../lib/estimate-report-enhancement';
import options from '../../components/valuation-pdf-options.module.css';
import styles from './estimate-report-photos.module.css';
import { compressReportPhoto, setEstimatePhotoFiles } from '../../lib/estimate-photo-handoff';

const MAX_SOURCE_PHOTO_BYTES = 20 * 1024 * 1024;
const PDF_ACTION_SELECTOR = '[data-result-action="download-pdf"]';

type ReportPhoto = {
  id: string;
  file: File;
  previewUrl: string;
};

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

function photoId(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function findReportPhotoHost(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-report-photo-slot]');
}

function isEstimatePdfForm(form: HTMLFormElement): boolean {
  try {
    return new URL(form.action, window.location.href).pathname === '/api/valuation/report';
  } catch {
    return false;
  }
}

export default function EstimateReportPhotos() {
  const [photos, setPhotos] = useState<ReportPhoto[]>([]);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<ReportPhoto[]>([]);
  const submittingRef = useRef(false);

  function replacePhotos(next: ReportPhoto[]) {
    photosRef.current = next;
    setEstimatePhotoFiles(next.map((photo) => photo.file));
    setPhotos(next);
  }

  function clearPhotos() {
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.previewUrl);
    replacePhotos([]);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  useEffect(() => () => {
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.previewUrl);
    photosRef.current = [];
    setEstimatePhotoFiles([]);
  }, []);

  useLayoutEffect(() => {
    let previousAction: Element | null = null;

    const syncHost = () => {
      const nextHost = findReportPhotoHost();
      const action = document.querySelector(PDF_ACTION_SELECTOR);
      if (previousAction && action !== previousAction) clearPhotos();
      previousAction = action;
      setPortalHost((current) => current === nextHost ? current : nextHost);
    };

    syncHost();
    const observer = new MutationObserver(syncHost);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const previousSubmit = HTMLFormElement.prototype.submit;
    const submitWithTemporaryPhotos = function submitWithTemporaryPhotos(this: HTMLFormElement) {
      if (!isEstimatePdfForm(this) || !photosRef.current.length) {
        return previousSubmit.call(this);
      }
      if (submittingRef.current) return;

      submittingRef.current = true;
      setPreparing(true);
      setError('');
      const form = this;
      const selectedPhotos = [...photosRef.current];

      void (async () => {
        let reattached = false;
        try {
          const payloadInput = form.querySelector<HTMLInputElement>('input[name="payload"]');
          if (!payloadInput?.value) throw new Error('The estimate report payload is unavailable.');

          const payload = JSON.parse(payloadInput.value) as Record<string, unknown>;
          const results = await Promise.allSettled(selectedPhotos.map((photo) => compressReportPhoto(photo.file)));
          const reportPhotos = results
            .filter((result): result is PromiseFulfilledResult<string> => result.status === 'fulfilled')
            .map((result) => result.value)
            .slice(0, MAX_ESTIMATE_REPORT_PHOTOS);
          const failedCount = results.length - reportPhotos.length;

          if (reportPhotos.length) payload.reportPhotos = reportPhotos;
          payloadInput.value = JSON.stringify(payload);
          if (failedCount) {
            setError(`${failedCount} photo${failedCount === 1 ? '' : 's'} could not be prepared and will be left out of the report.`);
          }
        } catch (photoError) {
          setError(photoError instanceof Error ? `${photoError.message} The PDF will continue without temporary photos.` : 'Photos could not be prepared. The PDF will continue without them.');
        } finally {
          if (!form.isConnected) {
            form.style.display = 'none';
            document.body.appendChild(form);
            reattached = true;
          }

          try {
            previousSubmit.call(form);
          } finally {
            if (reattached) window.setTimeout(() => form.remove(), 0);
            submittingRef.current = false;
            setPreparing(false);
          }
        }
      })();
    };

    HTMLFormElement.prototype.submit = submitWithTemporaryPhotos;
    return () => {
      if (HTMLFormElement.prototype.submit === submitWithTemporaryPhotos) {
        HTMLFormElement.prototype.submit = previousSubmit;
      }
    };
  }, []);

  function handlePhotoSelection(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!incoming.length) return;

    const current = photosRef.current;
    const existingIds = new Set(current.map((photo) => photo.id));
    const accepted: ReportPhoto[] = [];
    const problems: string[] = [];

    for (const file of incoming) {
      if (current.length + accepted.length >= MAX_ESTIMATE_REPORT_PHOTOS) {
        problems.push(`Only ${MAX_ESTIMATE_REPORT_PHOTOS} photos can be added to one estimate report.`);
        break;
      }
      if (!isImageFile(file)) {
        problems.push(`“${file.name}” is not a supported image.`);
        continue;
      }
      if (file.size > MAX_SOURCE_PHOTO_BYTES) {
        problems.push(`“${file.name}” is larger than 20 MB.`);
        continue;
      }

      const id = photoId(file);
      if (existingIds.has(id) || accepted.some((photo) => photo.id === id)) continue;
      accepted.push({ id, file, previewUrl: URL.createObjectURL(file) });
    }

    if (accepted.length) replacePhotos([...current, ...accepted]);
    setError(problems[0] ?? '');
  }

  function removePhoto(id: string) {
    const current = photosRef.current;
    const target = current.find((photo) => photo.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    replacePhotos(current.filter((photo) => photo.id !== id));
    setError('');
  }

  if (!portalHost) return null;
  const atLimit = photos.length >= MAX_ESTIMATE_REPORT_PHOTOS;

  return createPortal(
    <section data-estimate-report-photos aria-label="Estimate report photos">
      <div className={options.optionRow}>
        <span className={options.rowIcon}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m8 5 2-2h4l2 2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /><circle cx="12" cy="12" r="4" /></svg>
        </span>
        <div className={options.optionCopy}>
          <strong>Report photos</strong>
          <span title="Photos are used in your PDF and Create Ad, and saved only when you publish.">
            {photos.length ? `${photos.length} of ${MAX_ESTIMATE_REPORT_PHOTOS} selected` : `Optional · Up to ${MAX_ESTIMATE_REPORT_PHOTOS} photos`}
          </span>
        </div>
        <button
          type="button"
          className={options.rowButton}
          onClick={atLimit ? clearPhotos : () => inputRef.current?.click()}
          disabled={preparing}
        >
          {atLimit ? 'Clear photos' : photos.length ? 'Add more' : 'Add photos'}
        </button>
      </div>

      <input
        ref={inputRef}
        hidden
        type="file"
        accept="image/*"
        multiple
        onChange={handlePhotoSelection}
      />

      {photos.length ? (
        <div className={styles.photoStrip}>
          <div className={styles.photoGrid}>
            {photos.map((photo, index) => (
              <figure key={photo.id} className={styles.photoPreview}>
                <img src={photo.previewUrl} alt={`Report photo ${index + 1}`} />
                <button type="button" disabled={preparing} onClick={() => removePhoto(photo.id)} aria-label={`Remove report photo ${index + 1}`}>×</button>
              </figure>
            ))}
          </div>
          {!atLimit && <button type="button" className={styles.clear} onClick={clearPhotos} disabled={preparing}>Clear photos</button>}
        </div>
      ) : null}

      {preparing ? <p className={styles.status}>Preparing report photos…</p> : null}
      {error ? <p className={styles.error} role="status">{error}</p> : null}
    </section>,
    portalHost,
  );
}

