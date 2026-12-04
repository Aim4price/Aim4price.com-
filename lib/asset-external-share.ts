import { assetDisplayFacts, savedDetail } from './asset-display-details';
import type { SharedMarketAssessment } from './shared-market-assessment';

export type ExternalAssetShareItem = {
  assetId?: string;
  selectedMethod?: string;
  updatedAtIso?: string;
  fieldRules?: ReturnType<typeof import('./asset-field-rules').assetFieldRules>;
  sharesReplacementPrice?: boolean;
  marketAssessment?: SharedMarketAssessment;
  financeStatus?: string;
  insuranceStatus?: string;
  licenseStatus?: string;
  mapped?: boolean;
  title: string;
  propertySize?: string;
  brandName?: string;
  modelName?: string;
  serialNumber: string;
  yearModel: number | null;
  usage: string;
  condition: string;
  replacementPriceExVat: number | null;
  valueExVat: number | null;
  photoUrls: string[];
  publicUrl: string | null;
};

export type ExternalAssetShareCopy = {
  subject: string;
  body: string;
};

export type ExternalAssetShareCopyOptions = {
  shareUrl?: string;
  attachedPhotoCount?: number;
  attachedReportCount?: number;
};

function cleanText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function formatMoney(value: number | null | undefined): string {
  const amount = Number(value);
  return value != null && Number.isFinite(amount) && amount >= 0
    ? `R ${String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`
    : '';
}

function savedText(value: unknown): string {
  const saved = cleanText(value);
  return saved && saved !== '—' ? saved : 'Not saved';
}

function buildAssetBlock(asset: ExternalAssetShareItem, index: number, includeNumber: boolean): string[] {
  const title = savedText(asset.title);
  const rules = asset.fieldRules;
  const serialLabel = rules?.serialLabel === 'Serial / reference' ? 'Serial' : rules?.serialLabel ?? 'Serial number';

  const facts = assetDisplayFacts(asset);
  const serial = savedDetail(asset.serialNumber);
  const replacement = formatMoney(asset.replacementPriceExVat);
  const value = formatMoney(asset.valueExVat);
  return [
    includeNumber ? `${index + 1}. ${title}` : title,
    rules?.serial !== false && serial ? `${serialLabel}: ${serial}` : '',
    ...facts.map(fact => `${fact.key === 'year' && !rules ? 'Year' : fact.label}: ${fact.value}`),
    rules?.replacement !== false && replacement ? `${rules?.replacementLabel ?? 'Replacement price'} (excl. VAT): ${replacement}` : '',
    value ? `Current value (excl. VAT): ${value}` : '',
  ].filter(Boolean);
}

function buildAttachmentLine(options: ExternalAssetShareCopyOptions): string {
  const photoCount = Math.max(0, Math.floor(Number(options.attachedPhotoCount) || 0));
  const reportCount = Math.max(0, Math.floor(Number(options.attachedReportCount) || 0));
  const attachments = [
    photoCount ? `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}` : '',
    reportCount ? `${reportCount} Aim4price ${reportCount === 1 ? 'report' : 'reports'}` : '',
  ].filter(Boolean);

  return attachments.length ? `Attachments: ${attachments.join(', ')}` : '';
}

export function buildExternalAssetShareCopy(
  shareName: string,
  assets: ExternalAssetShareItem[],
  options: ExternalAssetShareCopyOptions = {},
): ExternalAssetShareCopy {
  const safeShareName = cleanText(shareName) || cleanText(assets[0]?.title) || 'Aim4price asset';
  const shareableAssets = assets;
  const subject = shareableAssets.length === 1
    ? `${shareableAssets[0].title} asset details`
    : `${safeShareName} asset details`;
  const attachmentLine = buildAttachmentLine(options);
  const body = [
    'AIM4PRICE ASSET DETAILS',
    ...(shareableAssets.length > 1 ? [safeShareName, `${shareableAssets.length} assets`] : []),
    '',
    ...shareableAssets.flatMap((asset, index) => [
      ...buildAssetBlock(asset, index, true),
      ...(index < shareableAssets.length - 1 ? ['', '------------------------------', ''] : []),
    ]),
    ...(options.shareUrl ? ['', 'View asset details:', options.shareUrl] : []),
    ...(attachmentLine ? ['', attachmentLine] : []),
    '',
    'Shared from Aim4price. Values are saved estimates and remain subject to inspection.',
  ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''));

  return {
    subject,
    body: body.join('\n').trim(),
  };
}

export function buildWhatsAppShareUrl(copy: ExternalAssetShareCopy, phone?: string): string {
  let number = String(phone || '').replace(/[^0-9]/g, '');
  if (/^0[0-9]{9}$/.test(number)) number = `27${number.slice(1)}`;
  if (number.startsWith('00')) number = number.slice(2);
  if (!/^[1-9][0-9]{7,14}$/.test(number)) number = '';
  return `https://wa.me/${number}?text=${encodeURIComponent(copy.body)}`;
}

export function buildEmailShareUrl(copy: ExternalAssetShareCopy, email?: string): string {
  const recipient = /^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email || '') ? email! : '';
  return `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(copy.subject)}&body=${encodeURIComponent(copy.body)}`;
}
