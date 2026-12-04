import {savedDetail} from '../../lib/asset-display-details';
import {pledgeCaption} from '../../lib/finance-summary';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import owner from '../asset-register/AssetCardDetails.module.css';
import styles from './FinanceDetails.module.css';

const assetFields = ['Make','Model','Year','Registration','Replacement price excl. VAT'];
const balanceField = 'Outstanding balance excl. VAT';
const securityField = 'Pledged as security?';
const primaryFields = new Set([...assetFields,'Status','Financier','Agreement',securityField,'Finance type',balanceField,
  'Valuation date','Asset valuation excl. VAT']);
const icons:Record<string,string> = {
  Make:'replacement', Model:'replacement', Year:'year', Registration:'registration',
  'Replacement price excl. VAT':'replacement', Financier:'sharedBy', Agreement:'registration',
  [securityField]:'insurance', 'Finance type':'finance', 'Serial / VIN':'serial',
};
function fieldIcon(label:string) {
  if (icons[label]) return icons[label];
  if (/date|expiry|due|as at/i.test(label)) return 'year';
  if (/instalment|amount|balance|quote|balloon|facility ·/i.test(label)) return 'finance';
  if (/payment|frequency|term/i.test(label)) return 'recurring';
  if (/security|secure/i.test(label)) return 'insurance';
  return 'info';
}

export type FinanceFactSection = 'asset' | 'finance' | 'position';

export default function FinanceAssetFacts({facts,section,editorFor,onEdit}: {
  facts:[string,string|number][]; section:FinanceFactSection;
  editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  onEdit?:(editor:FactEditor,trigger:HTMLButtonElement)=>void;
}) {
  const values = Object.fromEntries(facts);
  const agreement = values.Status==='Financed' || values.Status==='Paid off';

  function row(key:string, label=key.replace(/ excl\. VAT$/,''), display?:string) {
    if (!Object.hasOwn(values,key)) return null;
    const raw = values[key];
    const value = savedDetail(display ?? raw);
    const editor = editorFor?.(key,raw);
    const missing = key === balanceField ? 'To confirm' : undefined;
    const action = value ? 'Edit' : key==='Agreement' ? 'Add reference' : 'Add '+label.toLowerCase();
    const content = <>
      <span className={owner.detailLabel}><AssetDetailIcon kind={fieldIcon(key)}/>{label}</span>
      <strong>{value ? <span>{value}{key.endsWith(' excl. VAT') && <small className={styles.unit}> excl. VAT</small>}</span>
        : missing ?? (editor && onEdit ? <span className={styles.gapAction}>+ {action}</span> : 'Not recorded')}</strong>
    </>;
    return editor && onEdit
      ? <button key={key} type="button" className={styles.row} aria-label={value ? `Edit ${label}: ${value}` : action}
          onClick={e=>onEdit(editor,e.currentTarget)}>{content}</button>
      : <div key={key} className={styles.row}>{content}</div>;
  }

  if (section==='asset') {
    return <div className={styles.facts}>{assetFields.map(key=>row(key))}</div>;
  }
  if (section==='finance') {
    if (!agreement) return null;
    return <div className={styles.facts}>
      {row('Finance type')}
      {row('Financier')}
      {row('Agreement')}
    </div>;
  }

  const pledged = pledgeCaption(values,true);
  const released = savedDetail(values['Security release date']);
  const security = pledged || (released ? 'Released · '+released : values[securityField]==='No' ? 'Not pledged' : '');
  const more = facts.filter(([key])=>!primaryFields.has(key));
  const frequency = savedDetail(values['Payment frequency']);
  const months = savedDetail(values['Term in months']);
  const terms = [frequency==='Other' ? savedDetail(values['Payment schedule']) || frequency : frequency,
    months && `${months} ${months==='1' ? 'month' : 'months'}`].filter(Boolean).join(' · ');
  const showTerms = agreement && values['Finance type']!=='Shared facility';
  return <div className={styles.facts}>
    {values.Status==='Financed' && values['Finance type']!=='Shared facility' && row(balanceField)}
    {more.length>0 && <details className={styles.disclosure}>
      <summary className={styles.row}>
        <span className={owner.detailLabel}><AssetDetailIcon kind={showTerms ? 'year' : 'info'}/>{showTerms ? 'Payment terms' : 'More details'}</span>
        <strong>{showTerms && terms || 'View details'}<span className={styles.chevron} aria-hidden="true"/></strong>
      </summary>
      <div className={styles.facts}>{more.map(([key])=>row(key))}</div>
    </details>}
    {row(securityField,'Security',security)}
  </div>;
}
