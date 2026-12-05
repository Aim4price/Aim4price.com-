'use client';

import AssetPriceRow from './AssetPriceRow';
import type {SavedSaleability} from '../../lib/asset-saleability';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import AssetDetailIcon from './AssetDetailIcon';
import styles from './AssetCardDetails.module.css';

type Props = {
  saved?: SavedSaleability;
  stale: boolean;
  included: boolean;
  loading: boolean;
  error: boolean;
  canCalculate: boolean;
  onCalculate: () => void;
};

export default function AssetMarketDetail({saved, stale, included, loading, error, canCalculate, onCalculate}: Props) {
  const needsUpdate = Boolean(saved && stale);
  const money = saved ? formatAssetCardPrice(saved.priceExVat, included) : null;
  return <div className={`${styles.marketDetail} ${needsUpdate ? styles.marketNeedsUpdate : ''}`} aria-label="Realistic Market Value">
    <AssetPriceRow label="Realistic market value" icon={needsUpdate ? "alert" : "market"} disabled={!canCalculate || (!saved && (loading || error))} onClick={onCalculate} data-tooltip={canCalculate ? (needsUpdate ? 'Review and update this asset’s realistic selling price.' : saved ? 'View or update this asset’s realistic selling price.' : 'Calculate a realistic selling price for this asset.') : undefined} data-tooltip-style="description" aria-haspopup={canCalculate?'dialog':undefined} aria-label={canCalculate ? (needsUpdate ? 'Update needed: open Realistic Market Value' : 'Open Realistic Market Value') : 'Realistic Market Value'}>
      {saved ? <>
        <strong aria-live="polite">{money}</strong>
        <small>{included ? 'Incl. VAT' : 'Excl. VAT'}</small>
        {needsUpdate ? <small className={styles.reviewNeeded} role="status">Update needed</small> : null}
      </> : loading ? <span role="status">Loading…</span> : error ? <span role="status">Unavailable. Reload to retry.</span> : canCalculate ? <span className={styles.calculateMarket}><AssetDetailIcon kind="calculator"/>Calculate</span> : <span>Not calculated</span>}
    </AssetPriceRow>
  </div>;
}
