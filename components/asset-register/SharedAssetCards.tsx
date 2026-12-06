"use client";
import { assetValueMethodLabel, assetDisplayFacts, assetDetailLine } from '../../lib/asset-display-details';
import { creditAction,CreditNotice } from '../BusinessCreditControls';
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { SharedRegisterGroups } from '../../lib/shared-register-groups';
import type { PublicAssetShare } from "../../lib/asset-share-links";
import {useReceivedMember} from './ReceivedRegisterMember';
import SharedRegisterWorkspace, {type WorkspaceAsset} from './SharedRegisterWorkspace';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {sharedFactEditor,type FactEditor} from '../../lib/shared-fact-editor';
import AccountantAssetFacts from '../leads/AccountantAssetFacts';
import type {ReportRow} from '../../lib/register-audience-report';
import FinanceAssetFacts, {type FinanceFactSection} from "../leads/FinanceAssetFacts";
import LicenceAssetFacts from '../leads/LicenceAssetFacts';
import RoleAssetActions from '../RoleAssetActions';
import type {Audience} from '../../lib/register-paperwork';
import SharedAssetValueDialog from "../leads/SharedAssetValueDialog";
import AssetDetailIcon from "./AssetDetailIcon";
import SharedCardValue, {FinanceCardValue} from "../leads/SharedCardValue";
import SharedProblems from "../leads/SharedProblems";
import ExternalLeadActions, { type ExternalLeadActionData } from "./ExternalLeadActions";
import LeadManageDialog from "../leads/LeadManageDialog";
import BusinessAcceptanceForm from "../business-network/BusinessAcceptanceForm";
import { createPortal } from "../WebsitePortal";
import sharedStyles from "../../app/leads/shared-assets.module.css";
import SharedAssetExport from "../leads/SharedAssetExport";
import SharedAssetSend from "./SharedAssetSend";
import LeadManageButton from "../leads/LeadManageButton";
import LeadAssetCard from "../leads/LeadAssetCard";
import { useOutsideCardDismiss } from "../leads/useOutsideCardDismiss";
import LeadAssetDetails from "../leads/LeadAssetDetails";
import SharedAssetDocuments from "../leads/SharedAssetDocuments";
import SharedAssetFacts, {factStatusMark as statusMark} from "../leads/SharedAssetFacts";
import {useRouter} from "next/navigation";
import LeadPhotoViewerModal from "../LeadPhotoViewerModal";
import assetStyles from "../../app/asset-register/page.module.css";
import workspaceStyles from "../WorkspacePrimitives.module.css";
import leadStyles from "../../app/leads/page.module.css";
import styles from "./SharedAssetCards.module.css";

const cardDate = new Intl.DateTimeFormat('en-ZA', {
  day:'numeric', month:'short', year:'numeric', timeZone:'Africa/Johannesburg',
});

export type AudienceCardDetails = {
  actions?: string[];
  accounting?: {row:ReportRow;needsBooks:boolean};
  photoCategory?: string;
  editorSubtitle?: string;
  summary: string;
  position?:string;
  pledge?:string;
  expandedSummary?:string;
  balanceAsAt?:string;
  gap?:{field:string;prompt:string;caption:string};
  value: string;
  valueLabel: string;
  date: string;
  facts: [string, string | number][];
};
export default function SharedAssetCards({
  share,
  request,
  actions,
  enquiry,
  example = false,
  senderName = "",
  allowBusinessDetails = false,
  groups, workspaceMessages, readOwner, dealerDetails, roleAccess, guestReturnTo, creditToken, shareToken, initialAssetId, trackViews, audienceCards,
}: {
  example?: boolean;
  share: PublicAssetShare | null;
  request?: ReactNode;
  actions?: ReactNode;
  groups?: SharedRegisterGroups;
  workspaceMessages?: SharedRegisterMessage[];
  dealerDetails?:Record<string,Array<[string,string|number]>>;
  readOwner?: string;
  enquiry?: ExternalLeadActionData;
  senderName?: string;
  allowBusinessDetails?: boolean;
  audienceCards?: AudienceCardDetails[]; initialAssetId?: string; trackViews?: boolean;
  roleAccess?:{financeExportVersions?:Record<string,string>;audience:Audience;canDownload:boolean;actions:string[];showFiles:boolean;contact?:string;readOnly?:boolean};
  guestReturnTo?: string; creditToken?: string; shareToken?: string;
}) {
  const member=useReceivedMember();
  const router=useRouter();
  const openAttempt = useRef(0);
  function availabilityUrl(assetId?: string, includeReports = false) {
    if (!shareToken || !assetId) return undefined;
    const query = new URLSearchParams({asset:assetId});
    if (includeReports && roleAccess?.audience==='Accountant') query.set('accountingExport','1');
    if (includeReports && roleAccess?.audience === 'Licence renewal partner') query.set('licenceExport','1');
    if (includeReports && roleAccess?.audience === 'Financier') query.set('financeExport',roleAccess.financeExportVersions?.[assetId] || 'unavailable');
    if (includeReports && enquiry?.permissions.reports) {
      for (const report of enquiry.reports) query.append('report', report.id);
    }
    return `/api/asset-share-links/${shareToken}/activity?${query}`;
  }
  async function openAsset(index: number, assetId?: string) {
    const attempt = ++openAttempt.current;
    const url = availabilityUrl(assetId);
    if (url && !await fetch(url, {method:'HEAD', cache:'no-store'}).then(r => r.ok).catch(() => false)) {
      router.refresh();
      return;
    }
    if (attempt === openAttempt.current) setOpened(index);
  }
  const [creditError,setCreditError]=useState('');
  const manageBusy=useRef(false);
  const visit=useRef<{token:string;assetKey:string;requestId:string}|null>(null);
  const attempt=useRef<{assetKey:string;requestId:string}|null>(null);
  function closeVisit(){
    const current=visit.current;
    visit.current=null;attempt.current=null;
    if(current) void creditAction(current,'manage','close',current.requestId).catch(()=>{});
  }
  useEffect(()=>{
    window.addEventListener('pagehide',closeVisit);
    return ()=>{window.removeEventListener('pagehide',closeVisit);closeVisit();};
  },[creditToken]);
  async function openManage(index:number,editor?:FactEditor){
    if(!creditToken){setDirectEditor(editor);setManaged(index);return;}
    if(manageBusy.current || visit.current)return;
    manageBusy.current=true;
    const assetKey=share?.assets[index]?.assetId||String(index);
    if(attempt.current?.assetKey!==assetKey)attempt.current={assetKey,requestId:crypto.randomUUID()};
    const current={token:creditToken,...attempt.current};
    try{
      await creditAction(current,'manage','complete',current.requestId);
      visit.current=current;setDirectEditor(editor);setManaged(index);
    }catch(e){setCreditError(e instanceof Error?e.message:'Could not open Manage.');}
    finally{manageBusy.current=false;}
  }
  const [manageSuspended, setManageSuspended] = useState(false);
  const [valueAsset,setValueAsset]=useState<{id:string;title:string}|null>(null);
  const [vatIncluded,setVatIncluded]=useState<Record<string,boolean>>({});
  const [opened, setOpened] = useState<number | null>(null);
  function closeCard() {
    ++openAttempt.current;
    setOpened(null);
  }
  const openedCardRef = useOutsideCardDismiss(opened !== null, closeCard);
  const [directEditor,setDirectEditor] = useState<FactEditor>();
  const [managed, setManaged] = useState<number | null>(null);
  const [photoIndexes, setPhotoIndexes] = useState<Record<number, number>>({});
  const [photoViewer, setPhotoViewer] = useState<{
    assetIndex: number;
    photoIndex: number;
  } | null>(null);
  const selectionKey=share?.assets.map(asset=>asset.assetId||asset.title).join('|')||'';
  useEffect(()=>{
    closeVisit();
    ++openAttempt.current;
    setOpened(null);
    setManaged(null);
    setPhotoViewer(null);
  },[selectionKey, initialAssetId, shareToken]);
  const viewedId = initialAssetId ?? (opened === null ? undefined : share?.assets[opened]?.assetId);
  useEffect(()=>{
    if (trackViews && viewedId && shareToken) {
      void fetch(`/api/asset-share-links/${shareToken}/activity?asset=${encodeURIComponent(viewedId)}`, {method:'POST', keepalive:true}).catch(()=>{});
    }
  },[trackViews,shareToken,viewedId]);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const photoTrigger = useRef<HTMLElement | null>(null);
  const panelPrefix = useId();
  const asset = managed == null ? null : share?.assets[managed];
  const managedDetails = asset && managed !== null ? audienceCards?.[managed]?.summary ?? assetDetailLine(assetDisplayFacts(asset)) : "";
  const viewedAsset = photoViewer
    ? share?.assets[photoViewer.assetIndex]
    : null;
  const rows: WorkspaceAsset[] = share?.assets.flatMap((item,index) => {
    if (!share || (member && item.assetId!==member) || (initialAssetId && item.assetId !== initialAssetId)) return [];
    const audienceCard = audienceCards?.[index];
    const finance = roleAccess?.audience==='Financier' && !!audienceCard;
    const accounting=audienceCard?.accounting;
    const assetActions=audienceCard?.actions ?? roleAccess?.actions ?? [];
    const canManage=!accounting || assetActions.length>0;
    const canEdit=Boolean(shareToken && item.assetId && !roleAccess?.readOnly);
    const editFact=(editor:FactEditor,button:HTMLButtonElement)=>{trigger.current=button;void openManage(index,editor);};
    const accountingFacts=(purchase:boolean)=>accounting && <AccountantAssetFacts row={accounting.row} purchase={purchase}
      canClassify={canEdit && assetActions.includes('classify')} onEdit={editFact}/>;
    const bookValue=accounting && audienceCard && <><strong>{audienceCard.value}</strong>
      {audienceCard.date && <span className={styles.bookBasis}>{audienceCard.date}</span>}</>;
    const isOpen = opened === index;
    const audienceFacts = (section?:FinanceFactSection) => {
      if (!audienceCard || !roleAccess) return null;
      const editorFor = shareToken && item.assetId && !roleAccess.readOnly
        ? (label:string,value:string|number)=>sharedFactEditor(roleAccess.audience,label,audienceCard.actions ?? roleAccess.actions,value)
        : undefined;
      const onEdit = editFact;
      return section ? <FinanceAssetFacts facts={audienceCard.facts} section={section} editorFor={editorFor} onEdit={onEdit}/>
        : <LicenceAssetFacts facts={audienceCard.facts} licence={roleAccess.audience==='Licence renewal partner'} editorFor={editorFor} onEdit={onEdit}/>;
    };
    const gap = finance && !(isOpen && ['Financier','Agreement','Outstanding balance excl. VAT'].includes(audienceCard.gap?.field ?? '')) ? audienceCard.gap : undefined;
    const gapEditor = gap && shareToken && item.assetId && !roleAccess?.readOnly
      ? sharedFactEditor('Financier',gap.field,audienceCard?.actions ?? roleAccess?.actions ?? [],gap.field==='Status' ? 'Unknown' : '') : undefined;
    const balanceGap = gap?.field==='Outstanding balance excl. VAT';
    const gapAction = gap && gapEditor && <button type="button" className={balanceGap ? styles.inlineBalance : styles.financeGap}
      aria-label={balanceGap ? `${gap.caption}. ${gap.prompt}` : undefined}
      onClick={e=>{trigger.current=e.currentTarget;void openManage(index,gapEditor);}}>
      {balanceGap ? gap.caption : <><span aria-hidden="true">＋</span>{gap.prompt}</>}
    </button>;
    const details = audienceCard?.summary ?? assetDetailLine(assetDisplayFacts(item));
    const updated = item.updatedAtIso ? new Date(item.updatedAtIso) : undefined;
    const dated = updated && Number.isFinite(updated.getTime()) ? updated : new Date(share.createdAt);
    const showDetails = isOpen;
    const photoIndex = Math.min(photoIndexes[index] ?? 0, Math.max(0,item.photoUrls.length - 1));
    const shareControl = <SharedAssetExport disabled={Boolean(roleAccess && !roleAccess.canDownload && !guestReturnTo)}
                    details={audienceCard?.facts.map(([label,value]) => `${label}: ${value}`).join('\n')} availabilityUrl={availabilityUrl(item.assetId, true)} creditTarget={creditToken?{token:creditToken,assetKey:item.assetId||String(index)}:undefined} signInReturnTo={guestReturnTo} title={item.title} photos={item.photoUrls} asset={item} attachments={enquiry && enquiry.permissions.reports && ['owner','active','read-only'].includes(enquiry.access) ? enquiry.reports.map(report => ({name:report.label, url:`/api/asset-share-links/${enquiry.token}/reports/${report.id}`})) : []}/>;
    const card = (
      <article
        key={item.assetId || index}
        id={item.assetId ? `asset-${item.assetId}` : undefined}
        ref={isOpen ? openedCardRef : null}
        className={`${assetStyles.assetCardRow} ${sharedStyles.registerRow}`}
      >
        <LeadAssetCard registerLayout expanded={showDetails}
            identity={
              <>
                <h2>{item.title}</h2>
                {finance && isOpen ? <>
                  <p>{audienceCard.expandedSummary}</p>
                  {audienceCard.balanceAsAt && <p>Balance as at {audienceCard.balanceAsAt}</p>}
                </> : <>
                  {details && <p className={accounting ? styles.financePosition : undefined}>{accounting && <AssetDetailIcon kind="replacement"/>}{details}</p>}
                  {audienceCard?.pledge && <p>{audienceCard.pledge}</p>}
                  {audienceCard?.position && <p>{audienceCard.position}</p>}
                </>}
                {gapAction && !balanceGap ? gapAction : gap?.caption && <p>{gapAction || gap.caption}</p>}
                {!audienceCard && <div className={assetStyles.assetMetaRow}>
                  <span className={assetStyles.assetValueMethodLabel}>
                    {assetValueMethodLabel(item.selectedMethod)} value
                  </span>
                  <span className={assetStyles.assetSavedDateLabel}>
                    {Number.isFinite(dated.getTime()) && `${updated === dated ? 'Updated' : 'Shared'} ${cardDate.format(dated)}`}
                  </span>
                </div>}
              </>
            }
            aside={
              <>
                {accounting && audienceCard ? <div className={styles.accountingValue}>
                  <span>{audienceCard.valueLabel}</span>
                  {canEdit && assetActions.includes('books') ? <button type="button" className={styles.bookEdit}
                    aria-label={accounting.needsBooks ? 'Add net book value' : 'Edit net book value'}
                    onClick={e=>editFact({action:'books',paperworkKey:'carrying'},e.currentTarget)}>
                    {bookValue}
                    {accounting.needsBooks && <span>+ Add net book value</span>}
                  </button> : bookValue}
                </div> : finance ? <FinanceCardValue value={item.valueExVat}/> : audienceCard ? <div className={assetStyles.valueBlock}>
                  <div className={assetStyles.assetValueVatText}>
                    {audienceCard.value && <><strong>{audienceCard.value}</strong><span>{audienceCard.valueLabel}</span></>}
                    {audienceCard.date && <span>{audienceCard.date}</span>}
                  </div>
                </div> : <SharedCardValue onOpen={enquiry&&item.assetId&&(enquiry.access==='owner'||(enquiry.access==='active'&&enquiry.permissions.suggestValue))?()=>setValueAsset({id:item.assetId!,title:item.title}):undefined} value={item.valueExVat} included={!!vatIncluded[item.assetId||String(index)]} onToggle={()=>setVatIncluded(current=>({...current,[item.assetId||String(index)]:!current[item.assetId||String(index)]}))}/>}
                <div
                  className={`${assetStyles.assetHeaderActions} ${sharedStyles.registerActions}`}
                >
                  {shareControl}
                  <button type="button"
                    className={`${assetStyles.expandButton} ${assetStyles.cardViewDetailsButton} ${leadStyles.leadQuickActionButton}`}
                    aria-expanded={showDetails} aria-controls={`${panelPrefix}-${index}`}
                    onClick={() => {
                      if (showDetails) {
                        ++openAttempt.current;
                        setOpened(null);
                      } else void openAsset(index, item.assetId);
                    }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
                      className={`${assetStyles.buttonIcon} ${assetStyles.assetDetailsChevron}`}>
                      <path d={showDetails ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/>
                    </svg>
                    <span>{showDetails ? 'Hide details' : 'View details'}</span>
                  </button>
                  {canManage && <LeadManageButton
                    label={`Manage ${item.title}`}
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      void openManage(index);
                    }}
                  />}
                </div>
              </>
            }
          >
            {showDetails && <LeadAssetDetails
              id={`${panelPrefix}-${index}`}
              title={item.title}
              photos={item.photoUrls}
              familyLabel={finance ? audienceCard.photoCategory : accounting || roleAccess?.audience==='Licence renewal partner' ? 'No shared photos' : undefined}
              ownerEmptyPhoto={finance}
              onUploadPhotos={finance && canEdit && assetActions.includes('addPhotos')
                ? button => editFact({action:'addPhotos'}, button) : undefined}
              photoIndex={photoIndex}
              onPhotoIndexChange={(next) =>
                setPhotoIndexes((current) => ({
                  ...current,
                  [index]: next,
                }))
              }
              onOpenPhoto={(next) => {
                photoTrigger.current =
                  document.activeElement as HTMLElement;
                setPhotoViewer({
                  assetIndex: index,
                  photoIndex: next,
                });
              }}
              financeDetails={accounting ? accountingFacts(true) : finance && audienceFacts("finance")}
              positionDetails={finance && audienceFacts("position")}
              photoDetailsLabel={accounting ? "Acquisition details" : undefined}
              details={accounting ? accountingFacts(false) : audienceCard && roleAccess ? audienceFacts(finance ? "asset" : undefined) : <>
                {enquiry && item.assetId && (enquiry.permissions.loggedProblems || enquiry.access === 'owner') && ['owner','active','read-only'].includes(enquiry.access) && <SharedProblems endpoint={`/api/asset-share-links/${enquiry.token}/assets/${item.assetId}/problems`} assetTitle={item.title} notesOnly canWrite={enquiry.access !== 'read-only'}/>}

                {item.assetId && dealerDetails?.[item.assetId]?.map(([label,value])=><div className={assetStyles.assetDetailRow} key={label}><span>{label}</span><strong>{value}</strong></div>)}
                <SharedAssetFacts propertySize={item.propertySize} fieldRules={item.fieldRules} financeStatus={item.financeStatus} documentTarget={!roleAccess && item.assetId && enquiry && (enquiry.access === 'owner' || (enquiry.access === 'active' && enquiry.permissions.addDocuments)) ? {assetId:item.assetId,client:senderName || 'Client',canView:enquiry.access==='owner' || enquiry.permissions.updateDetails} : undefined} vatIncluded={!!vatIncluded[item.assetId||String(index)]} assetTitle={item.title} serial={item.serialNumber} year={item.yearModel} usage={item.usage} condition={item.condition} replacementPrice={item.replacementPriceExVat} marketAssessment={item.marketAssessment}
                  statuses={{finance:statusMark(item.financeStatus),insurance:statusMark(item.insuranceStatus),license:statusMark(item.licenseStatus),location:statusMark(item.mapped===undefined?'unknown':item.mapped?'yes':'no')}}
                  permissions={enquiry && item.assetId && ['active','owner'].includes(enquiry.access) ? {
                    serial:enquiry.access==='owner'||enquiry.permissions.serialNumber,
                    replacement:enquiry.access==='owner'||enquiry.permissions.replacementPrice,
                    market:enquiry.access==='owner'||enquiry.permissions.marketPrice,
                    year:enquiry.access==='owner'||enquiry.permissions.updateDetails||enquiry.permissions.yearModel,
                    usage:enquiry.access==='owner'||enquiry.permissions.updateDetails||enquiry.permissions.usage,
                    condition:enquiry.access==='owner'||enquiry.permissions.updateDetails||enquiry.permissions.condition,
                    finance:enquiry.access==='owner'||enquiry.permissions.updateDetails,
                    insurance:enquiry.access==='owner'||enquiry.permissions.updateDetails,
                    license:enquiry.access==='owner'||enquiry.permissions.updateDetails,
                    location:enquiry.access==='owner'||enquiry.permissions.location,
                  } : {}}
                  endpoint={`/api/asset-share-links/${enquiry?.token}/assets/${item.assetId}`} sourceId={`${enquiry?.token}:${item.assetId}`} externalShare={enquiry && item.assetId ? {token:enquiry.token,assetId:item.assetId}:undefined} directUpdates={enquiry?.access==='owner'||enquiry?.permissions.directUpdates} onSaved={()=>router.refresh()}/>
              </>}
            >
              {roleAccess && shareToken && item.assetId && (accounting || roleAccess.showFiles || assetActions.includes('upload')) && <SharedAssetDocuments key={shareToken+item.assetId}
                assetId={item.assetId} title={item.title} endpoint={`/api/asset-share-links/${shareToken}/assets/${item.assetId}/documents`}
                audience={roleAccess.audience} canDownload={roleAccess.canDownload} canView canAdd={assetActions.includes('upload') && !roleAccess.readOnly}
                guestReturnTo={guestReturnTo}/>}
              {enquiry && (enquiry.reply || enquiry.access==='owner' || guestReturnTo) && item.assetId && <SharedAssetSend creditTarget={creditToken?{token:creditToken,assetKey:item.assetId}:undefined} enquiry={enquiry} assetId={item.assetId} assetTitle={`${item.title}${senderName ? ` · ${senderName}` : ""}`}/>}
            </LeadAssetDetails>}
          </LeadAssetCard>
      </article>
    );
    const serial = audienceCard?.facts.find(([key]) => key === 'Serial / VIN')?.[1] ?? item.serialNumber;
    return [{id:item.assetId || String(index),title:item.title,year:item.yearModel?.toString(),condition:item.condition,
      search:[item.brandName,item.modelName,serial].join(' '), value:item.valueExVat,card,
      shareControl:roleAccess && !roleAccess.canDownload && !guestReturnTo ? undefined : shareControl,
      licenceExportToken:roleAccess?.audience === 'Licence renewal partner' && roleAccess.canDownload && !guestReturnTo ? shareToken : undefined,
      financeExportToken:roleAccess?.audience==='Financier' && roleAccess.canDownload && !guestReturnTo ? shareToken : undefined,
      manage:canManage ? () => void openManage(index) : undefined,
      group:initialAssetId ? undefined : share.umbrellaName ? {...groups?.[item.assetId || ''],key:shareToken || share.umbrellaName,name:share.umbrellaName} : groups?.[item.assetId || '']}];
  }) ?? [];
  function closeManage() {
    closeVisit();setManaged(null);setDirectEditor(undefined);setManageSuspended(false);
    trigger.current?.focus({preventScroll:true});
  }
  const uploadInManage = !roleAccess?.readOnly && (['Licence renewal partner','Financier','Accountant'].includes(roleAccess?.audience ?? ''));
  const roleActions = asset && audienceCards && roleAccess && shareToken && asset.assetId && <RoleAssetActions token={shareToken} id={asset.assetId} title={asset.title} assetSubtitle={audienceCards[managed!]?.editorSubtitle || managedDetails} direct={directEditor} onDirectClose={directEditor ? closeManage : undefined} onDialogChange={directEditor ? undefined : setManageSuspended} {...roleAccess} canUploadDocuments={(audienceCards[managed!]?.actions ?? roleAccess.actions).includes('upload') && !roleAccess.readOnly} actions={audienceCards[managed!]?.actions ?? roleAccess.actions} guestReturnTo={guestReturnTo}/>;
  return (
    <>

      {creditError&&<CreditNotice message={creditError} onClose={()=>setCreditError('')}/>}
      {valueAsset&&enquiry&&createPortal(<SharedAssetValueDialog endpoint={`/api/asset-share-links/${enquiry.token}/assets/${valueAsset.id}`} assetTitle={valueAsset.title} field="current" onClose={()=>setValueAsset(null)} onSaved={()=>router.refresh()}/>,document.body)}
      {member ? rows.map(row=>row.card) : <main className={`${assetStyles.page} ${leadStyles.leadsPage} ${leadStyles.dealerOwnerParity} ${leadStyles.dealerDesktopLeads} ${styles.page}`}>
      <section className={`${assetStyles.shell} ${workspaceStyles.shell}`}>
      {!share ? (
        <section className={styles.empty}>
          <h1>This link is no longer available</h1>
          <p>Ask the sender for a new asset link.</p>
        </section>
      ) : (
        <>
          {example && <header className={styles.shareHeader}>
            <div className={styles.intro}><h1>Example enquiry</h1><span>Fictional assets for illustration.</span></div>
            {request}
          </header>}
          <div className={`${assetStyles.registerPanel} ${sharedStyles.openedPanel}`}>
            {example ? <div className={leadStyles.leadStack}>{rows.map(row => row.card)}</div>
              : <SharedRegisterWorkspace key={shareToken || selectionKey} businessName={senderName || share.senderName || ''} assets={rows} messages={workspaceMessages} readOwner={readOwner} presented={shareToken} guestReturnTo={guestReturnTo}
                  report={roleAccess && shareToken ? {token:shareToken, audience:roleAccess.audience, canDownload:roleAccess.canDownload} : undefined}
                  />}
          </div>
          {allowBusinessDetails && (
            <details className={styles.businessDetails}>
              <summary>Add your business details</summary>
              <BusinessAcceptanceForm embedded />
            </details>
          )}
          {example && <p className={styles.note}>
            Only the details selected by the sender are shared. Values are saved
            estimates and remain subject to inspection.
          </p>}
        </>
      )}
      </section></main>}
      {viewedAsset && photoViewer && (
        <LeadPhotoViewerModal
          assetKey={`${panelPrefix}-${photoViewer.assetIndex}`}
          title={viewedAsset.title}
          urls={viewedAsset.photoUrls}
          initialIndex={photoViewer.photoIndex}
          onClose={() => {
            setPhotoViewer(null);
            photoTrigger.current?.focus();
          }}
        />
      )}
      {asset && (directEditor ? roleActions :
        createPortal(
          <LeadManageDialog suspended={manageSuspended} title={asset.title} description={managedDetails} onClose={closeManage}>
              {roleActions}
              {enquiry ? <ExternalLeadActions key={asset.assetId||managed} {...enquiry} onDialogChange={setManageSuspended} assetSubtitle={managedDetails} assetTitle={asset.title} assetIndex={managed!} assetId={asset.assetId} serialNumber={asset.serialNumber||''} replacementPrice={asset.replacementPriceExVat}/> : actions ? (
                <section aria-label="Enquiry actions">
                  <p className={styles.note}>
                    These actions apply to the shared enquiry.
                  </p>
                  {actions}
                </section>
              ) : audienceCards ? (
                !((audienceCards[managed!]?.actions ?? roleAccess?.actions)?.some(action=>action!=='upload' || uploadInManage)) &&
                  <p className={styles.note}>No management actions were shared for this asset.</p>
              ) : (
                <p className={styles.note}>
                  The sender has shared asset details only. No reports or reply
                  actions were included.
                </p>
              )}
              {visit.current && enquiry?.reply && asset.assetId && <div className={assetStyles.assetHeaderActions}>
                <SharedAssetSend enquiry={enquiry} assetId={asset.assetId} assetTitle={asset.title} creditTarget={{...visit.current,visitId:visit.current.requestId}} onDialogChange={setManageSuspended}/>
              </div>}
          </LeadManageDialog>,
          document.body,
        ))}
    </>
  );
}
