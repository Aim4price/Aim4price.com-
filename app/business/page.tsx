import AssetShareView from '../asset-share/[token]/AssetShareView';
import {receivedGrants} from '../../lib/received-grants';
import {registerInbox} from '../../lib/received-register';
import ReceivedRegisterView from '../leads/ReceivedRegisterView';
import BusinessSharedAssets from './BusinessSharedAssets';
import { notFound, redirect } from 'next/navigation';
import AppHeader from '../../components/AppHeader';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';
import { getServerSession } from '../../lib/auth-session';
import { readBusinessAccount } from '../../lib/business-accounts';
import { businessWorkspaceSummary } from '../../lib/business-workspaces';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={title:'Shared Assets | Aim4price',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function BusinessPage({searchParams}:{searchParams?:{returnTo?:string;details?:string;sender?:string;share?:string;asset?:string;group?:string;welcome?:string}}) {
 const returnTo=sharedEnquiryReturnTo(searchParams?.returnTo);
 const session=await getServerSession({requireActive:false});
 if(!session?.user)redirect('/business/join'+(returnTo?'?returnTo='+encodeURIComponent(returnTo):''));
 const account=await readBusinessAccount(session.user);
 if(!account)redirect('/account');
 if(searchParams?.details==='1')redirect('/account#account-details');
 const workspace=await businessWorkspaceSummary(session.user.id);
 const paused=account.profile.accountStatus!=='active'||!workspace||workspace.suspended;
 if (!paused && returnTo) redirect(returnTo);
 const verified = Boolean(session.user.emailVerified);
 const notice = paused ? 'Account access is paused. Contact Aim4price to review your access.' : !verified ? 'Verify your email in Account to view assets shared with you.' : '';
 if(!notice && searchParams?.sender)return <><AppHeader active="leads"/><ReceivedRegisterView viewer={session.user} owner={searchParams.sender}/></>;
 const token=searchParams?.share || searchParams?.group;
 if(!notice && token){
   const grants=(await receivedGrants(session.user)).filter(g=>g.source===token && g.enabled && (!searchParams?.asset || g.asset_id===searchParams.asset));
   if(!grants.length)notFound();
   return <><AppHeader active="leads"/><AssetShareView inline params={{token}} visibleIds={grants.map(g=>g.asset_id)} searchParams={{asset:searchParams?.asset}}/></>;
 }
 const inbox = notice ? {shares:[]} : await registerInbox(session.user);
 return <><AppHeader active="leads"/><BusinessSharedAssets {...inbox} notice={notice}/></>;
}
