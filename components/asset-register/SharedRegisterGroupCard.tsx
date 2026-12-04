'use client';

import {Fragment, useId, useState} from 'react';
import CardVatToggle from '../CardVatToggle';
import RegisterGroupCard, {GroupAttentionPills} from './RegisterGroupCard';
import type {WorkspaceAsset} from './SharedRegisterWorkspace';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import {createPortal} from '../WebsitePortal';
import LicenceGroupDialog from './LicenceGroupDialog';
import LeadActionDialog from '../leads/LeadActionDialog';
import LeadManageButton from '../leads/LeadManageButton';
import owner from '../../app/asset-register/page.module.css';
import ui from './SharedRegisterWorkspace.module.css';

export default function SharedRegisterGroupCard({members, messages, specialistGroup, finance=false, guestReturnTo}: {
  members:WorkspaceAsset[]; messages:SharedRegisterMessage[]; specialistGroup?:WorkspaceAsset[]; finance?:boolean; guestReturnTo?:string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [vatIncluded, setVatIncluded] = useState(false);
  const [picker, setPicker] = useState<'share' | 'manage' | null>(null);
  const panelId = useId();
  const group = members[0].group!;
  const anchor = members.find(a => a.group?.primary) ?? members[0];
  const valuationMembers=finance && specialistGroup ? specialistGroup : members;
  const counted = valuationMembers.filter(a => a.group?.counted === true);
  const knownMembership = valuationMembers.every(a => typeof a.group?.counted === 'boolean');
  const valued = counted.filter(member => member.value != null);
  const knownSum = valued.reduce((sum,member)=>sum+Math.round(member.value!),0);
  const canTotal = knownMembership && valued.length === counted.length && valuationMembers.some(a => a.value != null);
  const value = canTotal ? knownSum : undefined;
  const remaining = members.length - 1;
  const attention = {
    issues: messages.filter(message => message.attention === 'issue').length,
    updates: messages.filter(message => message.attention === 'update').length,
  };
  const partialValueNote = canTotal && counted.length !== valuationMembers.length
    ? counted.length === 1 && counted[0].group?.primary ? 'Only primary asset counted' : counted.length+' of '+valuationMembers.length+' assets counted'
    : undefined;
  const permitted = members.filter(a => picker === 'manage' ? a.manage : a.shareControl);
  const canShareGroup = specialistGroup ? !!guestReturnTo || specialistGroup.some(a => finance ? a.financeExportToken : a.licenceExportToken) : members.some(a => a.shareControl);
  const toggle = () => setExpanded(current => !current);

  const actions = <>
    {canShareGroup && <button type="button" className={owner.optionsButton+' '+owner.cardOptionsButton}
      onClick={() => setPicker('share')} data-tooltip={specialistGroup ? 'Share group' : 'Share assets in this group'}>
      <svg className={owner.buttonIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.6 6.8-4.2m-6.8 7 6.8 4.2"/>
      </svg><span>{specialistGroup ? 'Share group' : 'Share'}</span>
    </button>}
    <button type="button" className={owner.expandButton+' '+owner.cardViewDetailsButton+' '+owner.controlTooltip}
      aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} data-tooltip={expanded ? 'Close group' : 'Open group'} onClick={toggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={owner.buttonIcon+' '+owner.assetDetailsChevron}>
        <path d={expanded ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'}/>
      </svg><span>{expanded ? 'Hide details' : 'Open'}</span>
    </button>
    {(specialistGroup || members.some(a => a.manage)) && <LeadManageButton label={specialistGroup ? 'Manage umbrella · '+group.name : 'Manage assets in '+group.name} onClick={() => setPicker('manage')}/>}
  </>;
  const financeTotal=value ?? (knownMembership && valued.length ? knownSum : undefined);
  const subtitle=[
    valuationMembers.length+' grouped '+(valuationMembers.length===1 ? 'asset' : 'assets'),
    !knownMembership ? '' : partialValueNote || (counted.length===valuationMembers.length ? 'Every asset counted' : counted.length+' counted'),
    group.combined ? 'Combined group' : '',
    financeTotal===undefined ? 'Group value unavailable' : value===undefined ? valued.length+' of '+counted.length+' counted values available' : '',
  ].filter(Boolean).join(' · ');
  const toggleSurface:React.MouseEventHandler<HTMLElement> = event => {
    if (!window.getSelection()?.toString() && !(event.target as Element).closest('button,a,input,select,textarea,label,[role="button"]')) toggle();
  };
  return <>
    <div className={ui.groupContainer} data-shared-register-group>
      <section className={finance ? ui.groupCard+' '+owner.ownerGroupFrame : ui.groupCard} aria-labelledby={panelId+'-title'}>
        {finance ? <RegisterGroupCard titleId={panelId+'-title'} name={group.name} subtitle={subtitle} collapsed={!expanded}
          preview={anchor.title} additionalAssetCount={remaining} attention={attention} actions={actions} onClick={toggleSurface}
          value={financeTotal===undefined ? undefined : formatAssetCardPrice(financeTotal,vatIncluded)}
          valueLabel={value===undefined ? 'Known asset value' : 'Combined value'} vatIncluded={vatIncluded} onToggleVat={()=>setVatIncluded(current=>!current)}/>
        : <div className={ui.groupSummary} onClick={toggleSurface}>
          <div className={ui.groupHeader}>
            <div className={ui.groupIdentity}>
              <h2 id={panelId+'-title'}>{group.name}</h2>
              <GroupAttentionPills attention={attention}/>
            </div>
            <div className={owner.assetHeaderActions+' '+ui.groupActions}>
              {actions}
            </div>
          </div>
          {(!expanded || value !== undefined) && <div className={ui.groupFooter}>
            {!expanded && <div className={ui.groupPreview}>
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
        </div>}
        {expanded && <div id={panelId} className={finance ? ui.groupMembers+' '+owner.ownerGroupMembers : ui.groupMembers}>
          {members.map(member => <Fragment key={member.id}>{member.card}</Fragment>)}
        </div>}
      </section>
    </div>
    {picker && createPortal(specialistGroup ? <LicenceGroupDialog finance={finance} key={JSON.stringify([picker,specialistGroup.map(a=>[a.id,finance ? a.financeExportToken : a.licenceExportToken])])} action={picker} members={specialistGroup} guestReturnTo={guestReturnTo} onClose={()=>setPicker(null)}/> : <LeadActionDialog title={picker === 'manage' ? 'Manage an asset' : 'Share an asset'} assetTitle={group.name} onClose={() => setPicker(null)}>
      <ul className={ui.memberActions}>{permitted.map(a => <li key={a.id}><strong>{a.title}</strong>
        {picker === 'share' ? a.shareControl : <LeadManageButton label={'Manage '+a.title} onClick={() => {setPicker(null);a.manage?.();}}/>}
      </li>)}</ul>
    </LeadActionDialog>, document.body)}
  </>;
}
