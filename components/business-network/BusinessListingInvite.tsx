'use client';
import { audienceDisplayLabel } from '../../lib/asset-partner-labels';
import { type ExternalShareFileSource } from '../../lib/external-file-share';
import AssetAccessSettingsDialog from '../asset-register/AssetAccessSettingsDialog';
import assetStyles from '../../app/asset-register/page.module.css';
import { DealerMaintenancePermissionPicker, SharePermissionGrid, type SharePermissionGroup } from '../DealerMaintenanceAccessSettings';
import ShareDisclaimer from '../asset-register/ShareDisclaimer';
import ShareDisclosureDialog from '../asset-register/ShareDisclosureDialog';

import { useEffect, useId, useRef, useState } from 'react';
import ShareLinkPasswordStep from '../asset-register/ShareLinkPasswordStep';
import ShareLinkDelivery from '../asset-register/ShareLinkDelivery';
import styles from './BusinessListingInvite.module.css';
import ShareRecipientDialog from '../asset-register/ShareRecipientDialog';
import {specialistActions,type Audience} from '../../lib/register-paperwork';
import { EMPTY_EXTERNAL_PERMISSIONS, normalizeExternalPermissions, assetLinkPermissions, readOnlyAssetLinkPermissions, type ExternalSharePermissions } from '../../lib/external-share-permissions';

type SpecialistAudience = Exclude<Audience, 'Dealer' | 'Owner'>;

const specialistSections: Record<SpecialistAudience, {
  details: string; secondary?: string; secondaryActions: string[]; disclosure?: string;
}> = {
  Financier: {details: 'Finance agreement', secondary: 'Balances and settlements',
    secondaryActions: ['balance', 'settle'], disclosure: 'Include shared facility balances'},
  Accountant: {details: 'Acquisition and disposal', secondary: 'Book figures', secondaryActions: ['books']},
  Insurer: {details: 'Insurance details', secondary: 'Group insurance', secondaryActions: [], disclosure: 'Include group insurance limits'},
  'Licence renewal partner': {details: 'Licence details', secondaryActions: []},
};

function SpecialistPermissionPicker({ audience, actions, onActionsChange, downloadReports, onDownloadReportsChange,
  includeGroupFigures, onGroupFiguresChange }: {
  audience: SpecialistAudience;
  actions: string[];
  onActionsChange: (actions: string[]) => void;
  downloadReports: boolean;
  onDownloadReportsChange: (enabled: boolean) => void;
  includeGroupFigures: boolean;
  onGroupFiguresChange: (enabled: boolean) => void;
}) {
  const labels = specialistActions[audience]!;
  const section = specialistSections[audience];
  const actionKeys = Object.keys(labels);
  const detailKeys = actionKeys.filter(key => key !== 'upload' && key !== 'history' && !section.secondaryActions.includes(key));
  function actionChoice(key: string) {
    return {
      label: labels[key], checked: actions.includes(key),
      onChange: (checked: boolean) => onActionsChange(checked ? [...actions, key] : actions.filter(action => action !== key)),
    };
  }
  const groups: SharePermissionGroup[] = [
    {title: section.details, choices: detailKeys.map(actionChoice)},
    ...(section.secondary ? [{title: section.secondary, choices: section.secondaryActions.map(actionChoice),
      disclosure: section.disclosure ? {label: section.disclosure, checked: includeGroupFigures, onChange: onGroupFiguresChange} : undefined}] : []),
    {title: 'Documents', choices: [actionChoice('upload')]},
    {title: 'History and reports', choices: [actionChoice('history'),
      {label: 'Download reports', checked: downloadReports, onChange: onDownloadReportsChange}]},
  ];
  return <SharePermissionGrid groups={groups} onSelectAll={checked => {
    onActionsChange(checked ? actionKeys : []);
    onDownloadReportsChange(checked);
  }} />;
}

export type BusinessListingInviteProps = { internalRecipient?: {id:string;name:string;audience:Audience}; onShared?: () => void; sendLink?: boolean; onDismiss?: () => void; senderName?: string; umbrellaId?: string; assetIds: string[]; includePhotos?: boolean; reportAssets?: {id:string;title:string}[]; reportUmbrellaName?: string; registerName?: string; onChooseReport?: (assetId:string|null, onComplete:(source:ExternalShareFileSource|null)=>void)=>void };
export default function BusinessListingInvite(props: BusinessListingInviteProps) {
  if (props.sendLink && !props.internalRecipient) return <AssetLinkInvite {...props} />;
  return <BusinessListingInviteForm {...props} audience={props.internalRecipient?.audience ?? null} />;
}

function AssetLinkInvite(props: BusinessListingInviteProps) {
  const titleId = useId();
  const [selection] = useState(() => ({ assetIds: [...props.assetIds], umbrellaId: props.umbrellaId }));
  const [recipient, setRecipient] = useState<Exclude<Audience, 'Owner'> | null>(null);
  const [financeStep, setFinanceStep] = useState(false);

  if (!recipient) {
    return <ShareRecipientDialog titleId={titleId} title="Who will receive this link?"
      financeStep={financeStep} onFinance={() => setFinanceStep(true)} onSelect={setRecipient}
      onClose={() => financeStep ? setFinanceStep(false) : props.onDismiss?.()} />;
  }

  return <BusinessListingInviteForm {...props} {...selection} audience={recipient} onBackToRecipients={() => setRecipient(null)} />;
}

function BusinessListingInviteForm({ audience, onBackToRecipients, internalRecipient, onShared, sendLink = false, onDismiss, assetIds, umbrellaId, reportAssets = [], reportUmbrellaName, registerName, onChooseReport }: BusinessListingInviteProps & { audience: Audience | null; onBackToRecipients?: () => void }) {
  const titleId = useId();
  const descriptionId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [roleActions,setRoleActions]=useState<string[]>([]);
  const [includeGroupFigures,setIncludeGroupFigures]=useState(false);
  const [downloadReports,setDownloadReports] = useState(false);
  const specialist = audience !== 'Owner' && audience !== 'Dealer' ? audience : null;
  const [step, setStep] = useState<'permissions'|'password'|'message'|'recipient'>('permissions');
  const [permissions, setPermissions] = useState<ExternalSharePermissions>(sendLink ? EMPTY_EXTERNAL_PERMISSIONS : assetLinkPermissions());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opening = useRef(false);
  const [selection, setSelection] = useState<{assetIds: string[]; includePhotos: boolean; umbrellaId?: string} | null>(sendLink ? {assetIds: [...assetIds], includePhotos:true, umbrellaId} : null);
  const [message,setMessage] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [protectLink, setProtectLink] = useState(false);
  const [password, setPassword] = useState('');
  const requestVersion = useRef(0);
  useEffect(() => () => { requestVersion.current++; }, []);
  const [senderName, setSenderName] = useState('');
  const [link, setLink] = useState('');
  const copy = {
    subject: sendLink ? 'Shared assets on Aim4price' : 'An invitation to the Aim4price business directory',
    body: `${senderName || 'We'} would like to share asset details and requests with you through Aim4price. Open the enquiry to view the selected assets.\n\nView the enquiry here:\n${link}`,
  };

  function open() {
    if (!assetIds.length) { setError('Select the assets you want to include in this enquiry.'); return; }
    setSelection({assetIds: [...assetIds], includePhotos:true, ...(umbrellaId ? { umbrellaId } : {})});
    setStep('permissions'); setPermissions(assetLinkPermissions()); setMessage('');
    setAccepted(false); setLink(''); setProtectLink(false); setPassword(''); setError('');
  }

  function close() {
    if (busy) return;
    if (onBackToRecipients && !link && step === 'permissions') { onBackToRecipients(); return; }
    if (!link && (step === 'recipient' || step === 'message')) { backFromReview(); return; }
    requestVersion.current++;
    setSelection(null); setLink(''); setAccepted(false);
    opening.current = false; setBusy(false);
    trigger.current?.focus();
    if (internalRecipient && link) onShared?.();
    else onDismiss?.();
  }

  function backFromReview() {
    setAccepted(false);
    setStep(step === 'recipient' && sendLink ? 'message' : internalRecipient ? 'permissions' : 'password');
  }

  async function prepare() {
    if (!accepted || !selection) return;
    if (opening.current) return;
    const version = ++requestVersion.current;
    opening.current = true;
    setBusy(true); setError('');
    try {
      if (!selection.assetIds.length) throw new Error('Select the assets you want to include in this enquiry.');
      const url = new URL('/business-network/accept', window.location.origin);
      let response: Response;
      {
        const form = new FormData();
        form.set('assetIds', JSON.stringify(selection.assetIds));
        form.set('includePhotos', String(selection.includePhotos));
        if (selection.umbrellaId) form.set('umbrellaId', selection.umbrellaId);
        if (internalRecipient) form.set('internalRecipientId',internalRecipient.id);
        form.set('details', JSON.stringify({ accessMode: 'signed-in', recipientName: '', recipientEmail: '', hasOpeningMessage: Boolean(message.trim()), request: message.trim() || 'Please open the shared assets.', replyPhone: '', allowReply: Boolean(audience), ...(audience ? {audience,registerName,downloadReports,roleActions,includeGroupFigures} : {}), permissions }));
        form.set('password', protectLink ? password : '');
        response = await fetch('/api/asset-share-links/leads', { method: 'POST', body: form });
      }
      const data = await response.json();
      if (!response.ok || !data.share?.token) throw new Error(data.error || 'Unable to prepare the enquiry. Please try again.');
      url.searchParams.set('share', data.share.token);
      if (version === requestVersion.current) setSenderName(typeof data.share.sender_name === 'string' ? data.share.sender_name.trim().slice(0, 120) : '');
      if (version === requestVersion.current) setLink(sendLink ? new URL(`/asset-share/${data.share.token}`, window.location.origin).href : url.href);
    } catch (cause) {
      if (version === requestVersion.current) setError(cause instanceof Error ? cause.message : 'Unable to prepare the enquiry. Please try again.');
    } finally { if (version === requestVersion.current) { opening.current = false; setBusy(false); } }
  }

  function viewOnly() {
    setPermissions(sendLink ? EMPTY_EXTERNAL_PERMISSIONS : readOnlyAssetLinkPermissions(permissions));
    setRoleActions([]);setDownloadReports(false);setAccepted(false);setStep(internalRecipient?'message':'password');
  }
  if(internalRecipient && link) return <AssetAccessSettingsDialog shareLayout title="Assets shared" assetTitle={internalRecipient.name} onClose={close}
    footer={<button type="button" className={assetStyles.primaryButton} onClick={close}>Done</button>}>
    <p>The {audienceDisplayLabel(internalRecipient.audience)} view is available in the recipient’s Shared Assets.</p></AssetAccessSettingsDialog>;
  const assetTitle = reportUmbrellaName || (selection?.assetIds.length === 1
    ? reportAssets.find(asset => asset.id === selection.assetIds[0])?.title || 'Selected asset'
    : `${selection?.assetIds.length ?? 0} selected assets`);
  const Dialog = !link && (step === 'permissions' || step === 'password') ? AssetAccessSettingsDialog : ShareDisclosureDialog;
  return <>
    {!sendLink && <button ref={trigger} type="button" className={styles.trigger} aria-haspopup="dialog" disabled={busy} onClick={() => void open()}>
      <span>{busy ? 'Preparing enquiry…' : 'Business not listed?'}</span><span aria-hidden="true">+</span>
    </button>}
    {error && !selection && <p role="alert">{error}</p>}
    {selection && <Dialog key={link ? 'delivery' : step === 'message' ? 'message' : step === 'recipient' ? 'review' : 'settings'} shareLayout linkSettings onViewOnly={step==='permissions'?viewOnly:undefined} assetTitle={sendLink && internalRecipient && step === 'permissions' ? `${internalRecipient.name} · ${assetTitle}` : assetTitle} guideLayout={!link && step === 'password'} className={styles.inviteDialog} subheader={!link && (step === 'recipient' || step === 'message') ? <p className={assetStyles.assetLinkSubject}>{assetTitle}</p> : undefined} title={link ? (sendLink ? "Send link" : "Invite a business") : step === 'permissions' ? "Asset link settings" : step === 'password' ? "Protect your asset link" : step === 'message' ? "Add a message" : "Before you share"} titleId={titleId} descriptionId={step === 'permissions' || link ? descriptionId : undefined} closeLabel={sendLink ? "Back to share options" : "Close business invitation"} onClose={close} footer={!link && step === 'permissions' ? (<div data-access-actions className={`${assetStyles.formActions} ${assetStyles.exportActions} ${assetStyles.quoteTrackingSettingsActions}`}>
            {!sendLink && <button type="button" className={assetStyles.secondaryButton} onClick={viewOnly}>Continue view only</button>}
            <button type="button" className={assetStyles.primaryButton} onClick={()=>setStep(internalRecipient?'message':'password')}>Continue</button>
          </div>) : !link && step === 'password' ? (<div data-access-actions className={`${assetStyles.formActions} ${assetStyles.exportActions} ${assetStyles.quoteTrackingSettingsActions}`}>
            <button type="button" className={assetStyles.secondaryButton} onClick={()=>{setStep('permissions');setAccepted(false);}}>Back</button>
            <button type="button" className={assetStyles.primaryButton} disabled={protectLink && password.length < 8} onClick={()=>setStep(sendLink ? 'message' : 'recipient')}>Continue</button>
          </div>) : undefined}>
        {!link && step === 'permissions' && <>
          {!specialist && <DealerMaintenancePermissionPicker
            reportDownloads={sendLink ? {enabled: downloadReports, onChange: setDownloadReports} : undefined}
            marketPrice={{enabled:permissions.marketPrice===true,onChange:enabled=>setPermissions(current=>({...current,marketPrice:enabled}))}}
            value={{canUpdateDetails:permissions.updateDetails===true,canAccessLocation:permissions.location===true,canViewHistory:permissions.history===true,canSuggestCurrentValue:permissions.suggestValue===true,canUpdateYear:permissions.yearModel===true,canUpdateUsage:permissions.usage===true,canUpdateCondition:permissions.condition===true,canAddMaintenance:permissions.addMaintenance===true,canViewParts:permissions.viewParts===true,canAddParts:permissions.addParts===true,canAddDocuments:permissions.addDocuments===true,canAddPhotos:permissions.addPhotos===true,canAddCosts:permissions.addCosts===true,canViewLoggedProblems:permissions.loggedProblems===true,canViewMaintenanceReports:permissions.maintenanceReports===true,canViewCostOfOwnership:permissions.costOfOwnership===true,canCreateMaintenanceSchedules:permissions.maintenanceSchedules===true,canUpdateSerial:permissions.serialNumber,canUpdateReplacementPrice:permissions.replacementPrice}}
            onChange={(value,marketPriceEnabled)=>{if(sendLink)setRoleActions(old=>value.canAddDocuments?[...new Set([...old,'upload'])]:old.filter(a=>a!=='upload'));setPermissions((sendLink ? normalizeExternalPermissions : assetLinkPermissions)({directUpdates:true,updateDetails:value.canUpdateDetails,location:value.canAccessLocation,history:value.canViewHistory,suggestValue:value.canSuggestCurrentValue,marketPrice:marketPriceEnabled ?? permissions.marketPrice,yearModel:value.canUpdateYear,usage:value.canUpdateUsage,condition:value.canUpdateCondition,addMaintenance:value.canAddMaintenance,viewParts:value.canViewParts,addParts:value.canAddParts,addDocuments:value.canAddDocuments,addPhotos:value.canAddPhotos,addCosts:value.canAddCosts,loggedProblems:value.canViewLoggedProblems,maintenanceReports:value.canViewMaintenanceReports,costOfOwnership:value.canViewCostOfOwnership,maintenanceSchedules:value.canCreateMaintenanceSchedules,serialNumber:value.canUpdateSerial,replacementPrice:value.canUpdateReplacementPrice}));setAccepted(false);}}
          />}
          {sendLink && specialist && <SpecialistPermissionPicker audience={specialist}
            actions={roleActions} onActionsChange={setRoleActions}
            downloadReports={downloadReports} onDownloadReportsChange={setDownloadReports}
            includeGroupFigures={includeGroupFigures} onGroupFiguresChange={setIncludeGroupFigures} />}
        </>}
        {!link && step === 'password' && <ShareLinkPasswordStep
          choice={protectLink ? 'set' : 'none'}
          password={password}
          onChoiceChange={choice => {
            setProtectLink(choice === 'set');
            if (choice === 'none') setPassword('');
            setAccepted(false);
          }}
          onPasswordChange={value => { setPassword(value); setAccepted(false); }}
        />}
        {!link && step === 'message' && <div className={styles.reviewForm}>
          <label className={styles.messageField}>Message (optional)
            <textarea autoFocus rows={4} maxLength={3000} value={message} onChange={e=>{setMessage(e.target.value);setAccepted(false);}}
              placeholder="Please quote on the assets I’ve shared."/>
          </label>
          <p>{internalRecipient ? `Shown to ${internalRecipient.name} in Messages & Notes.` : 'Anyone who can open this link can read this message.'}</p>
          <div className={styles.confirmActions}>
            <button type="button" className={assetStyles.secondaryButton} onClick={backFromReview}>Back</button>
            <button type="button" className={assetStyles.primaryButton} onClick={()=>setStep('recipient')}>Continue</button>
          </div>
        </div>}
        {!link && step === 'recipient' && <form className={styles.reviewForm} onSubmit={e=>{e.preventDefault();void prepare();}}>
          <fieldset disabled={busy}>
            <ShareDisclaimer standalone accepted={accepted} onChange={setAccepted} disabled={busy} disclosure={internalRecipient ? `${internalRecipient.name} can open these assets in their Aim4price account with the permissions you selected.` : `Anyone with ${protectLink ? 'the link and password' : 'the link'} can view the selected asset details and included photos. Recipients can forward the link. They must sign in to use the actions you allow. Report downloads follow the permissions you selected.`} />
            {message.trim() && <p className={styles.messagePreview}><strong>Your message</strong>{message.trim()}</p>}
            <footer className={styles.confirmActions}>
              <button type="button" className={assetStyles.secondaryButton} onClick={backFromReview}>Back</button>
              <button type="submit" data-step-action="primary" className={assetStyles.primaryButton} disabled={!accepted || busy}>
                {busy ? (internalRecipient ? 'Sharing assets…' : 'Creating link…') : internalRecipient ? 'Share assets' : sendLink ? 'Create asset link' : 'Create invitation link'}
              </button>
            </footer>
          </fieldset>
        </form>}


        {error && <p role="alert">{error}</p>}
        {link && <>
        <ShareLinkDelivery linkLabel={sendLink?"Asset link":"Business invitation link"} copiedMessage={sendLink?"Asset link copied.":"Invitation link copied."} descriptionId={descriptionId} link={link} copy={copy} description={`${selection.assetIds.length === 1 ? 'The selected asset' : `All ${selection.assetIds.length} selected assets`} will be shared with the same permissions.`} hint={`Choose the recipient in WhatsApp or your email app. ${protectLink?'Send the link password separately. ':''}Anyone with this link can view the assets. Recipients sign in to use the permissions you selected. New free accounts verify their email once. You can revoke the link in History.`} previewLabel="Preview enquiry" />
        </>}
      </Dialog>}
  </>;
}
