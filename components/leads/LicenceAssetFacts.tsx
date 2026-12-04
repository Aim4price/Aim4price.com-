import financeLayout from "./FinanceDetails.module.css";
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

const assetLabels = ['Asset valuation excl. VAT','Replacement price excl. VAT','Valuation date','Make','Model','Year','Serial / VIN','Registration'];
const primaryFinanceFacts=new Set(['Confirmed settlement date','Status','Financier','Agreement','Finance type','Outstanding balance excl. VAT',
  'Balance as at','Monthly instalment excl. VAT','Instalment excl. VAT','Payment frequency','Payment schedule','Agreement end date',
  'Settlement quote amount','Settlement quote expiry']);

export default function LicenceAssetFacts({facts, licence=true, section, editorFor, onEdit}: {
  facts:[string,string|number][]; licence?:boolean; section?:'asset'|'finance'; editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  onEdit?:(editor:FactEditor, trigger:HTMLButtonElement)=>void;
}) {
  const finance = Boolean(section);
  function factRow([label,value]:[string,string|number]) {
    const editor = editorFor?.(label,value);
    const editable = editor && onEdit;
    const missing=finance && (value==='Not available' || value==='Unknown');
    const editLabel=missing ? (label==='Status' ? 'Confirm' : 'Add') : 'Edit';
    const unit = finance && label.endsWith(' excl. VAT') ? 'excl. VAT' : '';
    const name = unit ? label === 'Asset valuation excl. VAT' ? 'Current value' : label.replace(/ excl\. VAT$/,'') : label;
    const rowClass = finance ? financeLayout.row : styles.assetDetailRow;
    const content = <>
      {licence || finance ? <span className={layout.detailLabel}><AssetDetailIcon kind={finance ? financeIcon(label) : icons[label] || 'info'}/>{name}</span> : <span>{label}</span>}
      <strong>{finance ? <span className={unit && !missing ? financeLayout.amount : undefined}>{value}{unit && !missing && <small className={financeLayout.unit}> {unit}</small>}</span> : value}{editable && <span className={missing ? financeLayout.gapEdit : layout.factEdit} aria-hidden="true"><AssetActionIcon action="details"/> {editLabel}</span>}</strong>
    </>;
    return editable ? <button key={label} type="button" aria-label={`${editLabel} ${label}: ${value}`}
      className={`${rowClass} ${finance ? financeLayout.editable : styles.assetDetailRowButton} ${layout.editableFact}`}
      onClick={e=>onEdit(editor,e.currentTarget)}>{content}</button>
      : <div key={label} className={rowClass}>{content}</div>;
  }
  const primary=([label]:[string,string|number])=>primaryFinanceFacts.has(label) || label.startsWith('Facility · ');
  const financeFacts = facts.filter(([label])=>!assetLabels.includes(label));
  const main = section==='asset' ? assetLabels.flatMap(key=>facts.filter(([label])=>label===key))
    : section==='finance' ? financeFacts.filter(primary) : facts;
  const more = section==='finance' ? financeFacts.filter(fact=>!primary(fact)) : [];
  return <div className={finance ? financeLayout.facts : styles.assetPrimaryDetails}>
    {main.map(factRow)}
    {more.length>0 && <details className={layout.moreFinanceFacts}>
      <summary>More finance details</summary>
      <div className={financeLayout.facts}>{more.map(factRow)}</div>
    </details>}
  </div>;
}
