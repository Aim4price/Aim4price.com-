import {accountingRows} from '../../lib/accountant-card';
import type {ReportRow} from '../../lib/register-audience-report';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import owner from '../asset-register/AssetCardDetails.module.css';
import styles from './FinanceDetails.module.css';

export default function AccountantAssetFacts({row,purchase,canClassify,onEdit}: {
  row:ReportRow; purchase:boolean; canClassify:boolean;
  onEdit:(editor:FactEditor,button:HTMLButtonElement)=>void;
}) {
  const rows=accountingRows(row);
  function render(fact:(typeof rows.purchase)[number]) {
    const label=<span className={owner.detailLabel}><AssetDetailIcon kind={fact.icon}/>{fact.label}</span>;
    if (canClassify && fact.key==='Accounting reference') return <button key={fact.key} type="button" className={styles.row}
      aria-label={fact.value ? 'Edit accounting reference' : 'Add reference'} onClick={e=>onEdit({action:'classify',paperworkKey:'reference'},e.currentTarget)}>
      {label}<strong>{fact.value || <span className={styles.gapAction}>+ Add reference</span>}</strong>
    </button>;
    return <div key={fact.key} className={styles.row}>{label}<strong>{fact.value || 'Not recorded'}</strong></div>;
  }
  return <div className={styles.facts}>
    {(purchase ? rows.purchase : rows.primary).map(render)}
    {!purchase && <details className={styles.disclosure}>
      <summary className={styles.row}><span className={owner.detailLabel}><AssetDetailIcon kind="info"/>More accounting details</span>
        <strong><span className={styles.chevron} aria-hidden="true"/></strong></summary>
      <div className={styles.facts}>{rows.more.length ? rows.more.map(render) : <p>No further accounting details recorded.</p>}</div>
    </details>}
  </div>;
}
