import {createHash} from 'node:crypto';
import {getAccountProfile} from './account-profile';
import {accountAudience,unsharedBusinessDetails} from './register-paperwork';
import {externalLeadAccess} from './external-lead-access';
import type {LeadDetails} from './guest-leads';
import {getDb} from './db';
import {assetSharePasswordIsUnlocked} from './asset-share-links';
import {receivedGrants,latestGrants,type Grant,type ShareViewer} from './received-grants';
import {sharedRegisterActivity,type SharedRegisterMessage} from './shared-register-messages';
import {ensureDealerMaintenanceTrackerTables} from './dealer-maintenance-tracker';
import {ensureAssetMaintenanceTables} from './asset-maintenance';
import {ensureAssetHistorySchema} from './asset-history-schema';

export type RegisterAsset = {id:string;title:string;source:string;lead:boolean;serial:string;unavailable?:string;licenceExportToken?:string;financeExportToken?:string};
export type ReceivedRegister = {licensing?:boolean;financing?:boolean;owner:string;sender:string;date:string;assets:RegisterAsset[];viewed:boolean;unread:number;messages:SharedRegisterMessage[]};

export async function receivedRegisters(viewer:ShareViewer,owner?:string,presented?:string,ids?:string[]):Promise<ReceivedRegister[]> {
  const cards = await registerCards(viewer, await receivedGrants(viewer,owner,presented,ids));
  return loadRegisterUpdates(viewer, cards);
}

type RegisterCards = {registers:Map<string,ReceivedRegister>; current:Grant[]; history:Grant[]; protectedGrants:Grant[]};

export async function receivedRegisterEntry(viewer:ShareViewer,owner:string,presented?:string,ids?:string[]) {
  const cards=await registerCards(viewer,await receivedGrants(viewer,owner,presented,ids));
  const grants=[...cards.current,...cards.protectedGrants];
  if (!grants.length) return null;
  const first=grants[0];
  if (!presented && !first.lead && grants.every(g=>g.source===first.source) &&
      !cards.registers.get(owner)?.assets.some(asset => asset.unavailable))
    return {single:{token:first.source,ids:grants.map(g=>g.asset_id)}};
  const [register]=await loadRegisterUpdates(viewer,cards);
  const protectedShares=[...new Map(cards.protectedGrants.map(g=>[g.source,g])).values()].map(g=>({
    token:g.source,date:new Date(g.sent_at).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg'}),
  }));
  return {sender:first.sender,assetCount:grants.length,register,protectedShares};
}

async function deniedLinkSources(viewer:ShareViewer, history:Grant[]) {
  const denied=new Set<string>();
  const sourceAccess=new Map<string,Grant>();
  for(const g of history)if(!g.lead)sourceAccess.set(g.source,g);
  // Recipient verification, free-account eligibility and invitation identity also apply to inbox previews.
  const checks=new Map<string,Promise<boolean>>();
  await Promise.all([...sourceAccess.values()].map(async g=>{
    const details=g.settings as LeadDetails|null;
    const key=JSON.stringify([g.owner_id,!!details,details?.recipientEmail,details?.recipientUserId,details?.accessMode,!!details?.recipientWhatsApp]);
    let allowed=checks.get(key);
    if(!allowed){allowed=externalLeadAccess({ownerId:g.owner_id,details}).then(({user,access})=>user?.id===viewer.id && ['active','read-only'].includes(access));checks.set(key,allowed);}
    if(!await allowed)denied.add(g.source);
  }));
  return denied;
}

// Bell previews show the sender only. Asset details and message text stay behind the share's Open flow.
export async function receivedLinkSources(viewer:ShareViewer) {
  const history=await receivedGrants(viewer);
  const denied=await deniedLinkSources(viewer,history);
  const allowed=(g:Grant) => g.enabled && !denied.has(g.source);
  const visibleAssets=new Set([...latestGrants(history).values()].filter(allowed).map(g=>g.asset_id));
  return new Map(history.filter(g=>!g.lead && visibleAssets.has(g.asset_id) && allowed(g)).map(g=>[g.source,g]));
}

async function registerCards(viewer:ShareViewer, history:Grant[]):Promise<RegisterCards> {
  const registers = new Map<string,ReceivedRegister>();
  if (!history.length) return {registers,current:[],history:[],protectedGrants:[]};
  const locked=new Set<string>();
  const protectedSources=new Map(history.filter(g=>g.password_hash).map(g=>[g.source,g]));
  await Promise.all([...protectedSources.values()].map(async g=>{
    if (!await assetSharePasswordIsUnlocked(g.source,g.owner_id,g.password_hash)) locked.add(g.source);
  }));
  const denied=await deniedLinkSources(viewer,history);
  const eligible=[...latestGrants(history).values()].filter(g=>g.enabled && !denied.has(g.source));
  const protectedGrants=eligible.filter(g=>locked.has(g.source));
  const current=eligible.filter(g=>!locked.has(g.source));
  if (!current.length) return {registers,current,history:[],protectedGrants};
  const byAsset = new Set(current.map(grant => grant.asset_id));
  const permittedHistory = history.filter(grant => byAsset.has(grant.asset_id) && grant.enabled && !locked.has(grant.source) && !denied.has(grant.source));
  const owners = [...new Set(current.map(grant => grant.owner_id))];
  const [profile, opens] = await Promise.all([getAccountProfile(viewer),
    getDb().query('SELECT owner_id FROM received_register_views WHERE account_id=$1 AND owner_id=ANY($2::text[])',[viewer.id,owners]),
  ]);
  const opened = new Set(opens.rows.map(row => row.owner_id));
  for (const grant of permittedHistory) if (grant.viewed) opened.add(grant.owner_id);
  const viewerAudience=accountAudience(profile.accountType,profile.accountSubtype);
  for(const g of current){
    let register=registers.get(g.owner_id);
    if(!register){register={...(viewerAudience==='Licence renewal partner' ? {licensing:true} : viewerAudience==='Financier' ? {financing:true} : {}),owner:g.owner_id,sender:g.sender,date:new Date(g.sent_at).toISOString(),assets:[],viewed:opened.has(g.owner_id),unread:0,messages:[]};registers.set(g.owner_id,register);}
    const unavailable = unsharedBusinessDetails(profile, g.settings?.audience);
    register.assets.push({id:g.asset_id,title:g.title || 'Shared asset',source:g.source,lead:g.lead,
      serial:unavailable ? '' : g.serial || '', unavailable,
      ...(!unavailable && !g.lead && g.settings?.audience === 'Licence renewal partner' && g.settings.downloadReports === true
        ? {licenceExportToken:g.source} : {}),
      ...(!unavailable && !g.lead && g.settings?.audience==='Financier' && g.settings.downloadReports===true ? {financeExportToken:g.source} : {})});
  }
  return {registers,current,history:permittedHistory,protectedGrants};
}

async function loadRegisterUpdates(viewer:ShareViewer, {registers,current,history}:RegisterCards):Promise<ReceivedRegister[]> {
  if (!current.length) return [];
  // Sender messages belong to the recipient. Asset activity and notes belong to the current business view.
  const availableIds = new Set([...registers.values()].flatMap(register => register.assets.filter(a=>!a.unavailable).map(a=>a.id)));
  const available = current.filter(g => availableIds.has(g.asset_id));
  const visibleIds = available.map(grant => grant.asset_id);
  const db=getDb();
  await Promise.all([ensureDealerMaintenanceTrackerTables(),ensureAssetMaintenanceTables(),ensureAssetHistorySchema()]);
  const linkGrants = new Map(history.filter(grant => !grant.lead).map(grant => [grant.source,grant]));
  const [tracking,notes,reads,followUps]=await Promise.all([
    db.query('SELECT * FROM dealer_maintenance_access WHERE dealer_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND is_active',[viewer.id,visibleIds]),
    db.query(`SELECT n.id,n.note_text,n.asset_register_item_id,n.owner_user_id,n.created_at,p.display_name,
      e.token FROM asset_partner_notes n LEFT JOIN account_profiles p ON p.user_id=n.partner_user_id
      LEFT JOIN sharing_usage_events e ON e.account_id=n.partner_user_id AND e.metric='contribution' AND e.event_key='shared-note:'||n.id::text
      WHERE n.partner_user_id=$1 AND n.asset_register_item_id=ANY($2::uuid[])`,[viewer.id,visibleIds]),
    db.query('SELECT owner_id,event_id,dismissed FROM received_update_reads WHERE account_id=$1 AND owner_id=ANY($2::text[])',[viewer.id,[...new Set(current.map(g=>g.owner_id))]]),
    db.query<{id:string; token:string; body:string; created_at:Date}>(
      'SELECT id,token,body,created_at FROM asset_share_messages WHERE recipient_id=$1 AND token=ANY($2::text[])',
      [viewer.id,[...linkGrants.keys()]]),
  ]);
  for (const message of followUps.rows) {
    const grant = linkGrants.get(message.token)!;
    registers.get(grant.owner_id)!.messages.push({id:'message:'+message.id,assetTitle:'',title:'Sender message',
      text:message.body,author:grant.sender,date:new Date(message.created_at).toISOString()});
  }
  const seen=new Set(reads.rows.map(r=>JSON.stringify([r.owner_id,r.event_id])));
  const dismissed=new Set(reads.rows.filter(r=>r.dismissed).map(r=>JSON.stringify([r.owner_id,r.event_id])));
  const byAsset=new Map(current.map(g=>[g.asset_id,g]));
  const enabledNoteSources = new Set(history.map(g => JSON.stringify([g.source,g.asset_id])));
  const permissions=available.map(g=>{
    const t=tracking.rows.find(t=>t.asset_register_item_id===g.asset_id && t.owner_user_id===g.owner_id);
    const settings=g.settings as {permissions?:Record<string,boolean>;audience?:string;maintenanceTrackingEnabled?:boolean}|null;
    const p=settings?.permissions;
    const regular=!settings?.audience || ['Dealer','Owner'].includes(settings.audience);
    const tracked=regular && g.lead && settings?.maintenanceTrackingEnabled!==false;
    return {id:g.asset_id,title:g.title,problems:tracked ? !!t?.can_view_logged_problems : regular && !!p?.loggedProblems,
      maintenance:tracked ? !!t?.can_view_maintenance_reports : regular && !!p?.maintenanceReports,
      schedules:tracked ? !!t?.can_create_maintenance_schedules : regular && !!p?.maintenanceSchedules,
      history:tracked ? !!t?.can_view_history : regular && !!p?.history};
  });
  const deliveries=new Map<string,Map<string,Grant>>();
  for(const g of history){
    const key=JSON.stringify([g.owner_id,g.batch || g.source,g.message]);
    const members=deliveries.get(key) ?? new Map<string,Grant>();
    members.set(g.asset_id,g);
    deliveries.set(key,members);
  }
  for(const delivery of deliveries.values()){
    const members=[...delivery.values()];
    const g=members[0], register=registers.get(g.owner_id)!;
    const message=g.message?.trim(),hasMessage=message && (g.settings?.hasOpeningMessage===true || !/^please open the shared assets[.!]?$/i.test(message));
    register.messages.push({id:'share:'+createHash('sha256').update(g.batch || g.source).digest('hex'),assetId:members.length===1?g.asset_id:undefined,assetTitle:members.length===1?g.title:'',
      ...(hasMessage ? {title:'Sender message',text:message} : {
        kind:'share' as const,title:'Assets shared',text:members.length===1 ? g.title : `${members.length} assets shared`,
        sharedAssets:members.map(member=>member.title),
      }),author:g.sender,date:new Date(g.sent_at).toISOString()});
  }
  const [activity,schedules,changes]=await Promise.all([
    sharedRegisterActivity(permissions),
    db.query(`SELECT id,user_id,asset_register_item_id,title,status,due_date::text AS due,due_usage,usage_metric,source_scan_event_id,
        CASE WHEN status='done' THEN coalesce(completed_at,updated_at) ELSE created_at END AS event_date
      FROM asset_maintenance_records WHERE (status='upcoming' AND asset_register_item_id=ANY($1::uuid[]))
        OR (status='done' AND asset_register_item_id=ANY($2::uuid[]))`,[permissions.filter(a=>a.schedules).map(a=>a.id),permissions.filter(a=>a.maintenance).map(a=>a.id)]),
    db.query(`SELECT id,owner_id,asset_id,actor_name,created_at FROM asset_history_events h
      WHERE category='details' AND operation='UPDATE' AND record_table='asset_register_items' AND asset_id=ANY($1::uuid[])
      AND EXISTS(SELECT 1 FROM unnest(ARRAY['title','brand_name','model_name','year_model','hours','condition','serial_number']) field
        WHERE h.before_data->field IS DISTINCT FROM h.after_data->field)`,[permissions.filter(a=>a.history).map(a=>a.id)]),
  ]);
  const linkedCompletions=new Set(schedules.rows.filter(r=>r.status==='done' && r.source_scan_event_id).map(r=>'maintenance:'+r.source_scan_event_id));
  const events:SharedRegisterMessage[]=activity.filter(event=>!linkedCompletions.has(event.id));
  for(const row of schedules.rows){
    if(byAsset.get(row.asset_register_item_id)?.owner_id!==row.user_id)continue;
    const planned=row.status==='upcoming';
    const due=planned && (row.due || (row.due_usage!=null ? [row.due_usage,row.usage_metric].filter(Boolean).join(' ') : ''));
    events.push({kind:planned?'schedule':'maintenance',id:(planned?'schedule:':'service:')+row.id,assetId:row.asset_register_item_id,assetTitle:'',
      title:planned?'Maintenance scheduled':'Maintenance completed',text:[row.title || 'Maintenance',due].filter(Boolean).join(' · '),
      author:'',date:new Date(row.event_date).toISOString()});
  }
  for(const row of changes.rows){
    if(byAsset.get(row.asset_id)?.owner_id===row.owner_id)events.push({kind:'update',id:'activity:'+row.id,assetId:row.asset_id,assetTitle:'',
      title:'Asset update',text:'Asset details updated',author:row.actor_name || '',date:new Date(row.created_at).toISOString()});
  }
  for(const n of notes.rows){
    const g=byAsset.get(n.asset_register_item_id);
    if(!g || n.owner_user_id!==g.owner_id || (!g.lead && g.settings?.allowReply!==true))continue;
    if(n.token && !enabledNoteSources.has(JSON.stringify([n.token,g.asset_id])))continue;
    events.push({id:'note:'+n.id,assetId:g.asset_id,assetTitle:g.title,title:'Shared note',text:n.note_text,author:n.display_name || '',date:new Date(n.created_at).toISOString()});
  }
  for(const event of events){
    const g=byAsset.get(event.assetId || '');
    if(g)registers.get(g.owner_id)!.messages.push({...event,assetTitle:g.title});
  }
  for(const r of registers.values()){
    r.messages=[...new Map(r.messages.map(m=>[m.id,m])).values()]
      .filter(m=>!dismissed.has(JSON.stringify([r.owner,m.id]))).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
    const since=new Map<string,string>();
    for(const g of history)if(g.owner_id===r.owner)since.set(g.asset_id,new Date(g.sent_at).toISOString());
    for (const message of r.messages) {
      const withinShare = !message.assetId || message.date >= (since.get(message.assetId) || '');
      message.unread = withinShare && !seen.has(JSON.stringify([r.owner,message.id]));
    }
    r.unread = r.messages.filter(message => message.unread).length;
  }
  return [...registers.values()];
}

const INITIAL_REGISTER_COUNT = 10;

function inboxRow({owner,sender,date,viewed,unread,assets}: ReceivedRegister) {
  return {owner,sender,date,viewed,unread,assets:assets.map(({id,title,serial}) => ({id,title,serial}))};
}

function inboxEntries(cards:RegisterCards) {
  const rows=[...cards.registers.values()].map(inboxRow);
  const owners=new Set(rows.map(row=>row.owner));
  for (const grant of cards.protectedGrants) {
    if (owners.has(grant.owner_id)) continue;
    owners.add(grant.owner_id);
    rows.push({owner:grant.owner_id,sender:grant.sender,date:new Date(grant.sent_at).toISOString(),
      assets:[],viewed:grant.viewed,unread:0});
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date));
}

async function inboxRows(viewer: ShareViewer, grants: Grant[]) {
  const cards = await registerCards(viewer, grants);
  await loadRegisterUpdates(viewer, cards);
  return inboxEntries(cards);
}

export async function registerInbox(viewer: ShareViewer) {
  const history = await receivedGrants(viewer);
  const current = [...latestGrants(history).values()].filter(grant => grant.enabled);
  const senders = new Set(current.map(grant => grant.owner_id));
  const firstSenders = new Set([...senders].slice(0, INITIAL_REGISTER_COUNT));
  const initial: Grant[] = [];
  const rest: Grant[] = [];
  for (const grant of history) {
    if (senders.has(grant.owner_id)) (firstSenders.has(grant.owner_id) ? initial : rest).push(grant);
  }
  // Keep all grants from one sender together when calculating permissions and unread counts.
  const cards = await registerCards(viewer, initial);
  const shares = inboxEntries(cards);
  const unreadCounts = shares.length ? loadRegisterUpdates(viewer,cards).then(registers =>
    Object.fromEntries(registers.map(register => [register.owner,register.unread] as const))) : undefined;
  return {shares, unreadCounts, remaining:rest.length ? inboxRows(viewer, rest) : undefined};
}
