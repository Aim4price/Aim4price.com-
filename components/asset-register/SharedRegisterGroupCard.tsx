'use client';

import {cloneElement, useId, useState} from 'react';
import RegisterGroupCard from './RegisterGroupCard';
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
  const countLabel = counted.length === members.length ? 'Every asset counted'
    : counted.length === 1 && counted[0].group?.primary ? 'Only primary asset counted' : counted.length+' of '+members.length+' assets counted';
  const subtitle = [members.length+' grouped '+(members.length === 1 ? 'asset' : 'assets'),
    knownMembership && countLabel, group.combined && 'Combined group'].filter(Boolean).join(' · ');
  const preview = anchor.title + (members.length > 1 ? ' + '+(members.length - 1)+' more' : '');
  const permitted = members.filter(a => picker === 'manage' ? a.manage : a.shareControl);
  const toggle = () => setExpanded(current => !current);

  return <>
    <div className={owner.assetGroupHeaderRow} data-shared-register-group>
      <RegisterGroupCard rail={null} name={group.name} subtitle={subtitle} preview={preview} collapsed={!expanded}
        attention={{issues:messages.filter(m => m.attention === 'issue').length,updates:messages.filter(m => m.attention === 'update').length}}
        value={value === undefined ? undefined : formatAssetCardPrice(value,vatIncluded)}
        vatIncluded={vatIncluded} onToggleVat={() => setVatIncluded(current => !current)}
        onClick={event => {
          if (window.getSelection()?.toString() || (event.target as Element).closest('button,a,input,select,textarea,label,[role="button"]')) return;
          toggle();
        }}
        actions={<>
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
        </>}/>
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
