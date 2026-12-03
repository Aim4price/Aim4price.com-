'use client';

import {cloneElement, useId, useState} from 'react';
import CardVatToggle from '../CardVatToggle';
import {GroupAttentionPills} from './RegisterGroupCard';
import AssetOptionIcon from './AssetOptionIcon';
import type {WorkspaceAsset} from './SharedRegisterWorkspace';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import {createPortal} from '../WebsitePortal';
import LeadActionDialog from '../leads/LeadActionDialog';
import LeadManageButton from '../leads/LeadManageButton';
import owner from '../../app/asset-register/page.module.css';
import ui from './SharedRegisterWorkspace.module.css';

export default function SharedRegisterGroupCard({members, messages}: {members:WorkspaceAsset[]; messages:SharedRegisterMessage[]}) {
  const [expanded, setExpanded] = useState(false);
  const [vatIncluded, setVatIncluded] = useState(false);
  const [picker, setPicker] = useState<'share' | 'manage' | null>(null);
  const panelId = useId();
  const group = members[0].group!;
  const anchor = members.find(a => a.group?.primary) ?? members[0];
  const counted = members.filter(a => a.group?.counted === true);
  const knownMembership = members.every(a => typeof a.group?.counted === 'boolean');
  const canTotal = knownMembership && counted.every(a => a.value != null) && members.some(a => a.value != null);
  const value = canTotal ? counted.reduce((sum, a) => sum + Math.round(a.value!), 0) : undefined;
  const remaining = members.length - 1;
  const attention = {
    issues: messages.filter(message => message.attention === 'issue').length,
    updates: messages.filter(message => message.attention === 'update').length,
  };
  const partialValueNote = canTotal && counted.length !== members.length
    ? counted.length === 1 && counted[0].group?.primary ? 'Only primary asset counted' : counted.length+' of '+members.length+' assets counted'
    : undefined;
  const permitted = members.filter(a => picker === 'manage' ? a.manage : a.shareControl);
  const toggle = () => setExpanded(current => !current);

  return <>
    <div className={ui.groupContainer} data-shared-register-group>
      <section className={ui.groupCard} aria-labelledby={panelId+'-title'} onClick={event => {
        if (window.getSelection()?.toString() || (event.target as Element).closest('button,a,input,select,textarea,label,[role="button"]')) return;
        toggle();
      }}>
        <div className={ui.groupHeader}>
          <div className={ui.groupIdentity}>
            <span className={ui.groupIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
                <path d="m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4"/>
              </svg>
            </span>
            <div><h2 id={panelId+'-title'}>{group.name}</h2><GroupAttentionPills attention={attention}/></div>
          </div>
          <div className={owner.assetHeaderActions+' '+ui.groupActions}>
            {members.some(a => a.shareControl) && <button type="button" className={owner.optionsButton+' '+owner.cardOptionsButton}
              onClick={() => setPicker('share')} data-tooltip="Share assets in this group">
              <svg className={owner.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.6 6.8-4.2m-6.8 7 6.8 4.2"/>
              </svg><span>Share</span>
            </button>}
            <button type="button" className={owner.expandButton+' '+owner.cardViewDetailsButton+' '+owner.controlTooltip}
              aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} data-tooltip={expanded ? 'Close group' : 'Open group'} onClick={toggle}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={owner.buttonIcon+' '+owner.assetDetailsChevron}>
                <path d={expanded ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'}/>
              </svg><span>{expanded ? 'Hide details' : 'Open'}</span>
            </button>
            {members.some(a => a.manage) && <LeadManageButton label={'Manage assets in '+group.name} onClick={() => setPicker('manage')}/>}
          </div>
        </div>
        {(!expanded || value !== undefined) && <div className={ui.groupFooter}>
          {!expanded && <div className={ui.groupPreview}>
            {/^tractors?$/i.test(group.name.trim())
              ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="7" cy="16.5" r="4.5"/><circle cx="19" cy="18" r="3"/>
                  <path d="M4 4h8M6 4l-1 8m6-8 2 7h5l2 4m-9 2h5M16 11V8"/>
                </svg>
              : <AssetOptionIcon value="box"/>}
            <strong>{anchor.title}</strong>
            {remaining > 0 && <span className={ui.groupMore}>+{remaining} more</span>}
          </div>}
          {value !== undefined && <div className={ui.groupValue}>
            <small>Combined value</small>
            <strong>{formatAssetCardPrice(value,vatIncluded)} <small>{vatIncluded ? 'Incl. VAT' : 'Excl. VAT'}</small></strong>
            {partialValueNote && <small>{partialValueNote}</small>}
            <CardVatToggle included={vatIncluded} onToggle={() => setVatIncluded(current => !current)}/>
          </div>}
        </div>}
      </section>
    </div>
    {expanded && <div id={panelId} className={owner.assetList}>{members.map((member,index) => cloneElement(member.card,{
      key:member.id, className:[member.card.props.className,owner.assetGroupMemberRow,index === members.length-1 && owner.assetGroupMemberRowLast].filter(Boolean).join(' '),
    }))}</div>}
    {picker && createPortal(<LeadActionDialog title={picker === 'manage' ? 'Manage an asset' : 'Share an asset'} assetTitle={group.name} onClose={() => setPicker(null)}>
      <ul className={ui.memberActions}>{permitted.map(a => <li key={a.id}><strong>{a.title}</strong>
        {picker === 'share' ? a.shareControl : <LeadManageButton label={'Manage '+a.title} onClick={() => {setPicker(null);a.manage?.();}}/>}
      </li>)}</ul>
    </LeadActionDialog>, document.body)}
  </>;
}
