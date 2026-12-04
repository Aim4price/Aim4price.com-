import type { ReactNode } from "react";
import financeLayout from "./FinanceDetails.module.css";
import assetStyles from "../../app/asset-register/page.module.css";
import styles from "../../app/leads/page.module.css";

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function LeadAssetDetails({
  id,
  title,
  photos,
  photoIndex,
  familyLabel = "Asset",
  ownerEmptyPhoto = false,
  onUploadPhotos,
  onPhotoIndexChange,
  onOpenPhoto,
  details,
  financeDetails,
  positionDetails,
  photoDetailsLabel="Finance details",
  children,
}: {
  id: string;
  title: string;
  photos: string[];
  photoIndex: number;
  familyLabel?: string;
  ownerEmptyPhoto?: boolean;
  onUploadPhotos?: (button: HTMLButtonElement) => void;
  onPhotoIndexChange: (index: number) => void;
  onOpenPhoto: (index: number) => void;
  details: ReactNode;
  financeDetails?: ReactNode;
  positionDetails?: ReactNode;
  photoDetailsLabel?: string;
  children?: ReactNode;
}) {
  const photo = photos[photoIndex] ?? "";
  const hasMultiplePhotos = photos.length > 1;
  const showOwnerPlaceholder = ownerEmptyPhoto && !photo;
  const gallery = (
      <div className={`${assetStyles.previewWrap} ${showOwnerPlaceholder ? financeLayout.emptyGallery : styles.leadPreviewWrap}`}>
        <div
          className={`${assetStyles.previewStage} ${showOwnerPlaceholder ? financeLayout.emptyStage : styles.leadPreviewStage} ${photo && financeDetails ? financeLayout.photoStage : ""}`}
        >
          {photo ? (
            <>
              <button
                type="button"
                className={styles.leadPreviewOpenButton}
                onClick={() => onOpenPhoto(photoIndex)}
                aria-label={`Open ${title} photo ${photoIndex + 1}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo}
                  alt={`${title} photo ${photoIndex + 1}`}
                  className={`${assetStyles.previewImage} ${styles.leadPreviewImage}`}
                />
                <span className={styles.leadPreviewOpenLabel}>Open photo</span>
              </button>

              {hasMultiplePhotos ? (
                <>
                  <button
                    type="button"
                    className={`${assetStyles.previewNavButton} ${assetStyles.previewNavPrev}`}
                    onClick={() =>
                      onPhotoIndexChange(
                        (photoIndex - 1 + photos.length) % photos.length,
                      )
                    }
                    aria-label="Show previous photo"
                  >
                    <ChevronLeftIcon className={assetStyles.buttonIcon} />
                  </button>

                  <button
                    type="button"
                    className={`${assetStyles.previewNavButton} ${assetStyles.previewNavNext}`}
                    onClick={() =>
                      onPhotoIndexChange((photoIndex + 1) % photos.length)
                    }
                    aria-label="Show next photo"
                  >
                    <ChevronRightIcon className={assetStyles.buttonIcon} />
                  </button>

                  <div className={assetStyles.previewCounter}>
                    {photoIndex + 1} / {photos.length}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div
              role={showOwnerPlaceholder ? "img" : undefined}
              aria-label={showOwnerPlaceholder ? `No shared photos for ${title}. ${familyLabel}` : undefined}
              className={`${assetStyles.previewPlaceholder} ${showOwnerPlaceholder ? financeLayout.ownerPlaceholder : styles.leadPreviewPlaceholder}`}
            >
              <div className={assetStyles.previewPlaceholderBadges}>
                <span
                  className={`${assetStyles.badge} ${assetStyles.badgeNeutral} ${assetStyles.previewPlaceholderBadge}`}
                >
                  {showOwnerPlaceholder ? "No shared photos" : familyLabel}
                </span>
              </div>
            </div>
          )}
          {showOwnerPlaceholder && onUploadPhotos && (
            <button type="button" className={assetStyles.previewUploadPill}
              onClick={event => onUploadPhotos(event.currentTarget)}>
              <span aria-hidden="true">＋</span> Upload photos
            </button>
          )}
        </div>

        {hasMultiplePhotos && !financeDetails ? (
          <div
            className={`${assetStyles.previewThumbRow} ${styles.leadPreviewThumbRow}`}
          >
            {photos.map((thumbnail, index) => {
              const isActivePhoto = index === photoIndex;

              return (
                <button
                  type="button"
                  key={`${id}-lead-photo-${index}`}
                  className={`${assetStyles.previewThumbButton} ${styles.leadPreviewThumbButton} ${isActivePhoto ? assetStyles.previewThumbButtonActive : ""}`}
                  onClick={() => {
                    onPhotoIndexChange(index);
                    onOpenPhoto(index);
                  }}
                  aria-label={`Open photo ${index + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbnail}
                    alt={`${title} thumbnail ${index + 1}`}
                    className={`${assetStyles.previewThumbImage} ${styles.leadPreviewThumbImage}`}
                  />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

  );
  if (positionDetails) return <div id={id} className={financeLayout.container}>
    <div className={financeLayout.financeGrid}>
      <div className={financeLayout.photo} data-finance-photo>{gallery}</div>
      <section aria-label="Asset details" className={financeLayout.identity}>{details}</section>
      <section aria-label="Finance details" className={financeLayout.agreement}>{financeDetails}</section>
      <section aria-label="Balance, terms and security" className={financeLayout.position}>{positionDetails}</section>
    </div>
    <div className={financeLayout.footer}>{children}</div>
  </div>;
  if (financeDetails) return <div id={id} className={financeLayout.container}>
    <div className={financeLayout.grid}>
      <div className={financeLayout.column}>
        <div className={financeLayout.photo} data-finance-photo>
          {photo || ownerEmptyPhoto ? gallery : <div className={financeLayout.emptyPhoto}>{familyLabel}</div>}
        </div>
        <section aria-label={photoDetailsLabel}>{financeDetails}</section>
      </div>
      <section aria-label="Asset details" className={financeLayout.column}>
        {details}
        {children}
      </section>
    </div>
  </div>;
  return (
    <div className={`${assetStyles.assetBody} ${styles.leadAssetBody}`} id={id}>
      {gallery}
      <div className={assetStyles.assetDetailDivider} aria-hidden="true" />

      <div className={assetStyles.assetDetailsPanel}>
        {details}
        {children}
      </div>
    </div>
  );
}
