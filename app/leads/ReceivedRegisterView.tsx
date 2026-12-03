import {notFound} from 'next/navigation';
import {receivedRegisters} from '../../lib/received-register';
import type {ShareViewer} from '../../lib/received-grants';
import {listAssetLeadsForUser} from '../../lib/partner-access';
import {getAccountProfile} from '../../lib/account-profile';
import {sharedRegisterGroups} from '../../lib/shared-register-groups';
import AssetShareView from '../asset-share/[token]/AssetShareView';
import LeadsClient from './leads-client';
import SharedRegisterWorkspace from '../../components/asset-register/SharedRegisterWorkspace';
import ReceivedRegisterMember from '../../components/asset-register/ReceivedRegisterMember';
import ownerStyles from '../asset-register/page.module.css';
import sharedStyles from './shared-assets.module.css';
import leadStyles from './page.module.css';

export default async function ReceivedRegisterView({viewer,owner,ids,presented}:{viewer:ShareViewer;owner:string;ids?:string[];presented?:string}) {
  const [register]=await receivedRegisters(viewer,owner,presented,ids);
  if(!register)notFound();
  const first=register.assets[0];
  if(!first.lead && register.assets.every(a=>a.source===first.source) && !presented){
    return <AssetShareView inline params={{token:first.source}} visibleIds={register.assets.map(a=>a.id)}/>;
  }
  const groups=await sharedRegisterGroups(owner,register.assets.map(a=>a.id));
  const sources=new Map<string,React.ReactNode>();
  const linkIds=new Map<string,string[]>();
  for(const asset of register.assets)if(!asset.lead)linkIds.set(asset.source,[...(linkIds.get(asset.source)||[]),asset.id]);
  for(const [token,visibleIds] of linkIds)sources.set(token,<AssetShareView inline embedded params={{token}} visibleIds={visibleIds}/>);
  if(register.assets.some(a=>a.lead)){
    const [leads,profile]=await Promise.all([listAssetLeadsForUser(viewer.id,{receivedSender:owner,assetIds:register.assets.filter(a=>a.lead).map(a=>a.id)}),getAccountProfile(viewer)]);
    for(const lead of leads.filter(l=>l.ownerUserId===owner && l.partnerUserId===viewer.id)){
      sources.set(lead.id,<LeadsClient standalone="asset" initialLeads={[lead]} initialSessionUserId={viewer.id}
        meterBusinessCredits={profile.accountType==='business'} allowDealerCosts={profile.accountType!=='business'} dealerWorkspaceMode/>);
    }
  }
  const rows=register.assets.filter(a=>sources.has(a.source)).map(a=>({id:a.id,title:a.title,search:a.serial,group:groups[a.id],
    card:<ReceivedRegisterMember id={a.id}>{sources.get(a.source)}</ReceivedRegisterMember>}));
  return <main className={ownerStyles.page+' '+leadStyles.leadsPage+' '+leadStyles.dealerOwnerParity+' '+leadStyles.dealerDesktopLeads}>
    <section className={ownerStyles.shell}><section className={ownerStyles.registerPanel+' '+sharedStyles.openedPanel}>
      <SharedRegisterWorkspace businessName={register.sender} assets={rows} messages={register.messages} readOwner={owner} openedLinks={[...linkIds.keys()]} presented={presented} live={!presented}/>
    </section></section></main>;
}
