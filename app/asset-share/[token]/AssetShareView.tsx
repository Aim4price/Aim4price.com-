import {unsharedBusinessDetails} from '../../../lib/register-paperwork';
import SharedAudienceRegister from '../../../components/SharedAudienceRegister';
import {buildAudienceReport} from '../../../lib/register-audience-data';
import SharedEnquiryLive from '../../../components/SharedEnquiryLive';
import SharedEnquiryLanding from '../../../components/SharedEnquiryLanding';
import type {SharedRegisterMessage} from '../../../lib/shared-register-messages';
import { Suspense, type ReactElement } from 'react';
import AppHeader from '../../../components/AppHeader';
import { financeExportVersion, readLeadPage, readProtectedShareSenderName } from '../../../lib/guest-leads';
import { externalLeadAccess, leadAllows } from '../../../lib/external-lead-access';
import SharedAssetCards from '../../../components/asset-register/SharedAssetCards';
import { getAssetSharePasswordState } from '../../../lib/asset-share-links';
export async function resolveAssetShare(token:string) {
  const lead=await readLeadPage(token);
  return lead ? {lead,viewer:await externalLeadAccess(lead)} : null;
}
export default async function AssetShareView({ resolved,params, searchParams, inline = false, embedded = false, visibleIds }: { resolved?:Awaited<ReturnType<typeof resolveAssetShare>>; visibleIds?:string[]; embedded?:boolean; backHref?:string; inline?: boolean; params: { token: string }; searchParams?: { from?: string | string[]; open?: string | string[]; asset?: string } }) {
  const header = inline ? null : <Suspense fallback={null}><AppHeader active="none" /></Suspense>;
  if (!/^[A-Za-z0-9_-]{43}$/.test(params.token)) return <>{header}<SharedAssetCards share={null}/></>;
  const selected = typeof searchParams?.asset === 'string' && /^[0-9a-f-]{36}$/i.test(searchParams.asset) ? searchParams.asset : undefined;
  const returnTo=`/asset-share/${params.token}?open=1${selected ? '&asset='+selected : ''}`;
  const entryKey = JSON.stringify([params.token,selected,visibleIds?.slice().sort()]);
  const selection = selected ? (visibleIds ?? [selected]).filter(id => id === selected) : visibleIds;
  const passwordState = await getAssetSharePasswordState(params.token, selection);
  if (passwordState.exists && passwordState.protected && !passwordState.unlocked) {
    const senderName = await readProtectedShareSenderName(params.token);
    if (embedded) return null;
    return <>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access="locked" passwordToken={params.token}
      summary={{senderName,assetCount:passwordState.assetCount ?? 0}}/></>;
  }
  const opened=resolved===undefined ? await resolveAssetShare(params.token) : resolved;
  if (!opened) return <>{header}<SharedAssetCards share={null}/></>;
  const {lead,viewer:{access,user,business,recipientProfile}}=opened;
  const {share,details,reports}=lead;
  // Standard links share the asset page. Identity checks still govern every protected action.
  const standardLink = !details || (details.accessMode === 'signed-in' &&
    !details.recipientUserId && !details.recipientEmail && !details.recipientWhatsApp && !details.recipientName);
  const guestView = !user && access === 'sign-in' && standardLink;
  const canOpen = guestView || ['owner','active','read-only'].includes(access);
  const visible = share.assets.filter(asset => !selection || selection.includes(asset.assetId || ''));
  const summary = {senderName:share.senderName || details?.replyName || '',assetCount:visible.length};
  if (!canOpen) return embedded ? null : <>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access={access} summary={summary}/></>;
  function entry(content:ReactElement) {
    if (embedded) return content;
    return <>{header}<SharedEnquiryLanding key={entryKey} returnTo={returnTo} access={guestView?'guest-view':access} summary={summary}>
      <SharedEnquiryLive token={params.token} recordActivity={!guestView && access!=='owner'} guestOpening={guestView}/>
      {content}
    </SharedEnquiryLanding></>;
  }
  const unavailable = unsharedBusinessDetails(recipientProfile, details?.audience);
  const needsLatest = lead.superseded && (!visibleIds || visibleIds.some(id=>!share.assets.some(a=>a.assetId===id)));
  if (embedded && unavailable) return null;
  if (!embedded && user && access!=='owner' && (needsLatest || (visible.length > 0 && unavailable))) {
    const {default:ReceivedRegisterView}=await import('../../leads/ReceivedRegisterView');
    const ids=lead.originalIds.filter(id=>(!selected || id===selected) && (!visibleIds || visibleIds.includes(id)));
    return <>{header}<ReceivedRegisterView viewer={user} owner={lead.ownerId} ids={ids} presented={params.token}/></>;
  }
  const audience=details?.audience;
  if (!visible.length) return <>{header}<SharedAssetCards share={null}/></>;
  const ids=visible.flatMap(asset=>asset.assetId?[asset.assetId]:[]);
  const canDownload=details?.downloadReports === true && !guestView;
  const businessName = share.senderName || details?.replyName || '';
  const messages: SharedRegisterMessage[] = [];
  const request = details?.request?.trim();
  if (request && (details?.hasOpeningMessage || !/^please open the shared assets[.!]?$/i.test(request))) {
    messages.push({id:'request',assetTitle:visible.length === 1 ? visible[0].title : '', title:'Sender message', text:request, author:businessName,date:share.createdAt});
  }
  const specialist = audience && audience!=='Owner' && audience!=='Dealer';
  if (!embedded && user && access!=='owner') {
    const {receivedRegisters}=await import('../../../lib/received-register');
    const [register]=await receivedRegisters(user,lead.ownerId,params.token,ids);
    if(register)messages.splice(0,messages.length,...register.messages);
  } else if (!embedded && user && ids.length) {
    const scoped = visible.flatMap(a => a.assetId ? [{id:a.assetId,title:a.title}] : []);
    const problems = !specialist && (access === 'owner' || leadAllows(lead,'loggedProblems'));
    const maintenance = !specialist && (access === 'owner' || leadAllows(lead,'maintenanceReports'));
    if (problems || maintenance || details?.allowReply) {
      const {sharedRegisterActivity,sharedLinkNotes} = await import('../../../lib/shared-register-messages');
      const [activity,notes] = await Promise.all([
        sharedRegisterActivity(scoped.map(a => ({...a,problems,maintenance}))),
        details?.allowReply ? sharedLinkNotes(params.token, lead.ownerId, user.id, scoped) : [],
      ]);
      messages.push(...activity,...notes);
    }
  }
  const groups = ids.length > 1 || share.umbrellaName
    ? await (await import('../../../lib/shared-register-groups')).sharedRegisterGroups(lead.ownerId,ids,Boolean(share.umbrellaName)) : {};
  if (audience && specialist) {
    const scopedIds=visible.map(asset=>asset.assetId!);
    const report=await buildAudienceReport(lead.ownerId,scopedIds,audience,new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}),{...details,token:params.token,actorId:user?.id,sharedValues:visible});
    return entry(<SharedAudienceRegister financeExportVersions={audience==='Financier' && details && canDownload
      ? Object.fromEntries(visible.map(asset=>[asset.assetId!,financeExportVersion(details,asset.photoUrls)])) : undefined} groups={groups} report={report} fieldRules={visible.map(asset=>asset.fieldRules)} readOnly={access==='read-only'}
      businessName={businessName} umbrellaName={share.umbrellaName} messages={messages} ids={scopedIds} token={params.token} canDownload={canDownload} photos={visible.map(asset=>asset.photoUrls)} readOwner={!embedded && user && access!=='owner'?lead.ownerId:undefined} actions={details?.roleActions || []} showFiles={Boolean(details?.roleActions?.includes('viewDocuments') || details?.documentIds?.length || report.documents?.length)} guestReturnTo={guestView?returnTo:undefined}/>);
  }
  const dealerDetails:Record<string,Array<[string,string|number]>>={};
  if(audience==='Dealer' && !guestView) {
    const {dealerDetailLabels}=await import('../../../lib/dealer-asset-details');
    const report=await buildAudienceReport(lead.ownerId,ids,audience,new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}),{...details,token:params.token,actorId:user?.id,sharedValues:visible});
    report.rows.forEach((row,i)=>{dealerDetails[ids[i]]=dealerDetailLabels.flatMap(key=>row[key] ? [[key,row[key]] as [string,string|number]] : []);});
  }
  return entry(<SharedAssetCards dealerDetails={dealerDetails} groups={groups} workspaceMessages={messages} roleAccess={audience?{audience,canDownload,readOnly:access==='read-only',actions:details?.roleActions || [],showFiles:Boolean(details?.documentIds?.length)}:undefined} readOwner={!embedded && user && access!=='owner'?lead.ownerId:undefined} initialAssetId={selected} trackViews={Boolean(user && business)} shareToken={params.token} creditToken={business ? params.token : undefined} guestReturnTo={guestView ? returnTo : undefined} share={selected || visibleIds ? {...share,assets:visible} : share} senderName={businessName} enquiry={details?{token:params.token,access,reports:guestView ? [] : reports,reply:!guestView && details.allowReply?{email:details.replyEmail,phone:details.replyPhone,name:details.replyName}:undefined,permissions:{...details.permissions,reports:leadAllows(lead,'reports'),documents:leadAllows(lead,'documents'),serialNumber:leadAllows(lead,'serialNumber'),replacementPrice:leadAllows(lead,'replacementPrice')}}:undefined}/>);
}
