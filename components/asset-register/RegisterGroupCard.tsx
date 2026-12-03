import type { MouseEventHandler, ReactNode } from 'react';
import styles from '../../app/asset-register/page.module.css';
import CardVatToggle from '../CardVatToggle';

export type GroupAttention = { issues: number; updates: number; actions?: number; reminders?: number };

export function GroupAttentionPills({attention}: {attention: GroupAttention}) {
  if (!(attention.issues || attention.updates || attention.actions || attention.reminders)) return null;
  return <div className={styles.umbrellaAttentionPills} aria-label="Outstanding asset group updates">
    {attention.issues > 0 && <span className={styles.umbrellaIssuePill}>{attention.issues} to check</span>}
    {attention.updates > 0 && <span>{attention.updates} to note</span>}
    {!!attention.actions && <span>{attention.actions} to update</span>}
    {!!attention.reminders && <span>{attention.reminders} {attention.reminders === 1 ? 'reminder' : 'reminders'}</span>}
  </div>;
}

export default function RegisterGroupCard({name, subtitle, preview, collapsed, flagged, attention, rail, flagStatus, dropTarget,
  value, vatIncluded, onToggleVat, actions, onClick}: {
  name: string; subtitle: string; preview?: string; collapsed: boolean; flagged?: boolean;
  attention?: GroupAttention; rail?: ReactNode; flagStatus?: ReactNode; dropTarget?: boolean;
  value?: ReactNode; vatIncluded: boolean; onToggleVat: () => void; actions: ReactNode;
  onClick: MouseEventHandler<HTMLElement>;
}) {
  const hasUpdates = attention && (attention.updates || attention.actions || attention.reminders);
  const tone = attention?.issues ? styles.umbrellaNeedsAttention : hasUpdates ? styles.umbrellaHasUpdates : '';
  return <section className={`${styles.assetGroupHeader} ${styles.cardToggleSurface} ${flagged ? styles.assetGroupHeaderFlagged : ''} ${tone} ${collapsed ? styles.assetGroupHeaderCollapsed : ''}`} onClick={onClick}>
    <span aria-hidden="true" className={`${styles.controlTooltip} ${styles.cardToggleHint}`} data-tooltip={collapsed ? 'Open group' : 'Close group'}/>
    {dropTarget && <span className={styles.assetGroupDropPrompt} role="status">Drop asset here</span>}
    {rail === undefined ? <span className={styles.assetGroupUmbrella} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.assetGroupUmbrellaIcon}>
        <rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/>
        <rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>
      </svg>
    </span> : rail}
    <div className={styles.assetGroupIdentity}><div>
      <h2>{name}</h2><p>{subtitle}</p>
      {attention && <GroupAttentionPills attention={attention}/>}
      {collapsed && preview && <span className={styles.assetGroupPreview}>{preview}</span>}
      {flagStatus}
    </div></div>
    <div className={styles.assetGroupSummary}>
      {value !== undefined && <div className={styles.valueBlock}><div className={styles.assetValueVatDisplay}><div className={styles.assetValueVatText}>
        <span className={styles.assetGroupValueLabel}>Combined value</span>
        <div className={styles.assetValueVatAmountRow}><strong className={styles.assetGroupCombinedValue}>{value}</strong>
          <CardVatToggle included={vatIncluded} onToggle={onToggleVat}/>
        </div>
        <span>{vatIncluded ? 'Incl. VAT' : 'Excl. VAT'}</span>
      </div></div></div>}
      <div className={`${styles.assetHeaderActions} ${styles.assetGroupHeaderActions}`}>{actions}</div>
    </div>
  </section>;
}
