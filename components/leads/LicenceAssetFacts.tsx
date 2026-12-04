import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetActionIcon from '../asset-register/AssetActionIcon';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import layout from '../asset-register/AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

const icons: Record<string, string> = {
  'Serial / VIN': 'serial', Make: 'replacement', Model: 'market', Year: 'year',
  Status: 'license', Registration: 'registration', Expiry: 'year', Register: 'sharedBy',
  'Licence type': 'license', 'Deregistration submitted': 'year',
  'Confirmed deregistration date': 'year', 'Deregistration reference': 'registration',
};

function financeIcon(label:string) {
  if (label==='Replacement price excl. VAT') return 'replacement';
  if (label==='Asset valuation excl. VAT') return 'market';
  if (label==='Status') return 'status';
  if (label==='Financier' || label==='Security holder') return 'sharedBy';
  if (label==='Agreement' || label.endsWith('reference')) return 'registration';
  if (/date|expiry|due|as at/i.test(label)) return 'year';
  if (/frequency|schedule/i.test(label)) return 'recurring';
  if (/pledged|secure/i.test(label)) return 'insurance';
  if (/amount|value|instalment|balance|quote|balloon|facility ·/i.test(label)) return 'finance';
  return icons[label] || 'info';
}

const primaryFinanceFacts=new Set(['Asset valuation excl. VAT','Replacement price excl. VAT','Valuation date','Confirmed settlement date','Serial / VIN','Status','Financier','Agreement','Finance type','Outstanding balance excl. VAT',
  'Balance as at','Monthly instalment excl. VAT','Instalment excl. VAT','Payment frequency','Payment schedule','Agreement end date',
  'Settlement quote amount','Settlement quote expiry']);

export default function LicenceAssetFacts({facts, licence=true, finance=false, editorFor, onEdit}: {
  facts:[string,string|number][]; licence?:boolean; finance?:boolean; editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  onEdit?:(editor:FactEditor, trigger:HTMLButtonElement)=>void;
}) {
  function factRow([label,value]:[string,string|number]) {
    const editor = editorFor?.(label,value);
    const editable = editor && onEdit;
    const missing=finance && (value==='Not available' || value==='Unknown');
    const editLabel=missing ? (label==='Status' ? 'Confirm' : 'Add') : 'Edit';
    const content = <>
      {licence || finance ? <span className={layout.detailLabel}><AssetDetailIcon kind={finance ? financeIcon(label) : icons[label] || 'info'}/>{label}</span> : <span>{label}</span>}
      <strong>{value}{editable && <span className={layout.factEdit} aria-hidden="true"><AssetActionIcon action="details"/> {editLabel}</span>}</strong>
    </>;
    return editable ? <button key={label} type="button" aria-label={`${editLabel} ${label}: ${value}`}
      className={`${styles.assetDetailRow} ${styles.assetDetailRowButton} ${layout.editableFact}`}
      onClick={e=>onEdit(editor,e.currentTarget)}>{content}</button>
      : <div key={label} className={styles.assetDetailRow}>{content}</div>;
  }
  const primary=([label]:[string,string|number])=>primaryFinanceFacts.has(label) || label.startsWith('Facility · ');
  const more=finance ? facts.filter(fact=>!primary(fact)) : [];
  return <div className={styles.assetPrimaryDetails}>
    {(finance ? facts.filter(primary) : facts).map(factRow)}
    {more.length>0 && <details className={layout.moreFinanceFacts}>
      <summary>More finance details</summary>
      <div className={styles.assetPrimaryDetails}>{more.map(factRow)}</div>
    </details>}
  </div>;
}
