'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { PROPERTY_ASSET_SUBTYPES, GENERAL_ASSET_CATEGORIES, STOCK_ASSET_SUBTYPES } from '../../../../../lib/general-asset-catalogue';
import { assetFieldRules } from '../../../../../lib/asset-field-rules';
import AssetContextFields from '../../../../../components/asset-register/AssetContextFields';
import GroupedCurrencyInput, { normalizeCurrencyInput } from '../../../../../components/GroupedCurrencyInput';
import styles from '../../../owner-app.module.css';

type Register = { id: string; businessName: string };
type ApiResponse = {
  ok: boolean;
  registers?: Register[];
  redirectTo?: string;
  error?: string;
};

export default function OwnerManualAssetClient() {
  const [registers, setRegisters] = useState<Register[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [usageMetric, setUsageMetric] = useState('hours');
  const [assetKind, setAssetKind] = useState('equipment');
  const [propertySubtype, setPropertySubtype] = useState('building_structure');
  const [stockSubtype,setStockSubtype] = useState('');
  const [contentsSubtype,setContentsSubtype] = useState('');
  const [answers,setAnswers] = useState<Record<string,string>>({});
  const rules = assetFieldRules(assetKind, {propertyAssetSubtype:propertySubtype, generalAssetCategory:assetKind === 'manual' ? contentsSubtype : ''});
  const replacementRequired = assetKind !== 'stock' && !(assetKind === 'property' && propertySubtype === 'land');
  const [currentValue, setCurrentValue] = useState('');
  const [replacementPrice, setReplacementPrice] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadRegisters() {
      try {
        const response = await fetch('/api/owner-app/assets', {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as ApiResponse | null;
        if (response.status === 401) {
          window.location.replace('/owner-app/login');
          return;
        }
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'Failed to load your asset registers.');
        setRegisters(payload.registers ?? []);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Failed to load your asset registers.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadRegisters();
    return () => controller.abort();
  }, []);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    body.value = normalizeCurrencyInput(String(body.value ?? ''));
    body.replacementPriceExVat = normalizeCurrencyInput(String(body.replacementPriceExVat ?? ''));

    try {
      const response = await fetch('/api/owner-app/assets', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...body, contextAnswers: answers}),
      });
      const payload = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok || !payload?.ok || !payload.redirectTo) {
        throw new Error(payload?.error || 'Failed to create the asset.');
      }
      window.location.assign(payload.redirectTo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to create the asset.');
      setCreating(false);
    }
  }

  if (loading) return <div className={`${styles.content} ${styles.loading}`}>Loading asset registers…</div>;

  return (
    <div className={styles.content}>
      <section className={styles.flowIntro}>
        <h1>Add manual asset</h1>
        <p>Enter asset details.</p>
      </section>

      <form className={`${styles.section} ${styles.focusedForm}`} onSubmit={createAsset}>
        <div className={styles.formGrid}>
          <label className={`${styles.field} ${styles.fieldFull}`}>
            <span>Asset name</span>
            <input name="title" required />
          </label>
          <label className={styles.field}>
            <span>Register</span>
            <select name="registerId" required defaultValue="">
              <option value="" disabled>Choose register</option>
              {registers.map((register) => <option key={register.id} value={register.id}>{register.businessName}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>Asset type</span>
            <select name="kind" value={assetKind} onChange={event => setAssetKind(event.target.value)}>
              <option value="tractor">Tractor</option>
              <option value="equipment">Equipment</option>
              <option value="vehicle">Vehicle</option>
              <option value="boat">Boat</option>
              <option value="property">Property / Land / Building</option>
              <option value="tools">Tools</option>
              <option value="stock">Stock</option>
              <option value="manual">Furniture, appliances &amp; electronics</option>
              <option value="other">Other</option>
            </select>
          </label>
          {assetKind === 'property' ? <label className={styles.field}>
            <span>Property type</span>
            <select name="propertyAssetSubtype" value={propertySubtype} onChange={event => setPropertySubtype(event.target.value)}>
              {PROPERTY_ASSET_SUBTYPES.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label> : null}
          {assetKind === 'stock' && <label className={styles.field}><span>Stock type</span><select name="stockAssetSubtype" value={stockSubtype} onChange={event=>setStockSubtype(event.target.value)}><option value="">Choose type</option>{STOCK_ASSET_SUBTYPES.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
          {assetKind === 'manual' && <label className={styles.field}><span>Contents type</span><select name="generalAssetCategory" value={contentsSubtype} onChange={event=>setContentsSubtype(event.target.value)}><option value="">Choose type</option>{GENERAL_ASSET_CATEGORIES.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
          <AssetContextFields kind={assetKind} subtype={assetKind === 'manual' ? contentsSubtype : assetKind === 'stock' ? stockSubtype : propertySubtype} answers={answers} className={styles.field} onChange={setAnswers} />
          {rules.serial && <label className={styles.field}><span>Make</span><input name="brandName" /></label>}
          {rules.serial && <label className={styles.field}><span>Model</span><input name="modelName" /></label>}
          {rules.year && <label className={styles.field}><span>{rules.yearLabel}</span><input name="yearModel" inputMode="numeric" /></label>}
          {rules.serial && <label className={styles.field}><span>{rules.serialLabel}</span><input name="serialNumber" /></label>}
          <label className={styles.field}><span>Current value excl. VAT</span><span className={styles.currencyInput}><span aria-hidden="true">R</span><GroupedCurrencyInput name="value" value={currentValue} onValueChange={setCurrentValue} required /></span></label>
          {rules.replacement && <label className={styles.field}><span>{rules.replacementLabel} excl. VAT{replacementRequired ? '' : ' (optional)'}</span><span className={styles.currencyInput}><span aria-hidden="true">R</span><GroupedCurrencyInput name="replacementPriceExVat" value={replacementPrice} onValueChange={setReplacementPrice} required={replacementRequired} /></span></label>}
          {rules.usage && <><label className={styles.field}>
            <span>Usage type</span>
            <select name="usageMetric" value={usageMetric} onChange={(event) => setUsageMetric(event.target.value)}>
              <option value="hours">Hours</option>
              <option value="km">Kilometres</option>
              <option value="percentage">Percentage worked</option>
              <option value="not_applicable">Not applicable</option>
            </select>
          </label>
          <label className={styles.field}><span>{usageMetric === 'percentage' ? 'Percentage worked' : 'Current usage'}</span><input key={usageMetric} name="hours" required={usageMetric === 'percentage'} type="number" min="0" max={usageMetric === 'percentage' ? '100' : undefined} step="any" inputMode="decimal" disabled={usageMetric === 'not_applicable'} placeholder={usageMetric === 'not_applicable' ? 'Not applicable' : undefined} /></label>
          </>}
          {rules.condition && <label className={styles.field}>
            <span>Condition</span>
            <select name="condition" defaultValue="">
              <option value="">Not saved</option>
              <option value="excellent">Excellent</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
              <option value="used">Used</option>
              <option value="serious">Serious</option>
            </select>
          </label>}
          <label className={`${styles.field} ${styles.fieldFull}`}><span>Notes</span><textarea name="note" /></label>
        </div>

        {error ? <div className={styles.errorNotice}>{error}</div> : null}
        {!registers.length ? <div className={styles.errorNotice}>Create an asset register on the desktop site before adding an asset.</div> : null}

        <button type="submit" className={styles.primaryButton} disabled={creating || !registers.length}>
          {creating ? 'Adding asset…' : 'Add asset'}
        </button>
      </form>
    </div>
  );
}
