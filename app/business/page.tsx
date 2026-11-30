import SharedEnquiryLanding from "../../components/SharedEnquiryLanding";
import AssetShareView from '../asset-share/[token]/AssetShareView';
import { listReceivedSharedEnquiries } from '../../lib/guest-leads';
import BusinessSharedAssets from './BusinessSharedAssets';
import assetStyles from '../asset-register/page.module.css';
import { notFound, redirect } from 'next/navigation';
import AppHeader from '../../components/AppHeader';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';
import { getServerSession } from '../../lib/auth-session';
import { readBusinessAccount } from '../../lib/business-accounts';
import { businessWorkspaceSummary } from '../../lib/business-workspaces';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={title:'Shared Assets | Aim4price',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function BusinessPage({searchParams}:{searchParams?:{returnTo?:string;details?:string;share?:string;asset?:string;group?:string;welcome?:string}}) {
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
 const shares = paused || !verified ? [] : await listReceivedSharedEnquiries();
 const notice = paused ? 'Account access is paused. Contact Aim4price to review your access.' : !verified ? 'Verify your email in Account to view assets shared with you.' : '';
 const selectedShare = searchParams?.share && shares.find(share => share.token === searchParams.share);
 const selectedAsset = selectedShare && selectedShare.assets.find(asset => asset.id && asset.id === searchParams?.asset);
 const selectedGroup = searchParams?.group && shares.find(share => share.token === searchParams.group);
 if (!notice && searchParams?.welcome === '1') {
   const share = searchParams.share ? selectedShare : selectedGroup;
   if (!share || (searchParams.share && !selectedAsset)) notFound();
   const destination = '/business?' + new URLSearchParams(selectedAsset ? {share:share.token,asset:selectedAsset.id} : {group:share.token});
   return <><AppHeader active="leads"/><SharedEnquiryLanding access="active" returnTo={destination}
     summary={{senderName:share.sender, umbrellaName:selectedAsset ? '' : share.title,
       assetCount:selectedAsset ? 1 : share.assets.length, assetTitles:selectedAsset ? [selectedAsset.title] : []}}/></>;
 }
 if (!notice && searchParams?.share) {
   if (!selectedShare || !selectedAsset) notFound();
   const back = selectedShare.umbrella || selectedShare.assets.length > 1
     ? '/business?' + new URLSearchParams({group:selectedShare.token}) : '/business';
   return <><AppHeader active="leads"/><main className={assetStyles.page}><section className={assetStyles.shell}>
     <a className={assetStyles.secondaryButton} href={back}>Back</a>
     <AssetShareView inline params={{token:selectedShare.token}} searchParams={{open:'1',asset:selectedAsset.id}}/>
   </section></main></>;
 }
 if (!notice && searchParams?.group && !selectedGroup) notFound();
 return <><AppHeader active="leads"/><BusinessSharedAssets shares={shares} notice={notice} {...(searchParams?.group ? {groupToken:searchParams.group} : {})}/></>;
}
