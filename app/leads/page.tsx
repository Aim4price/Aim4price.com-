import Link from "next/link";
import { isBusinessService } from "../../lib/business-service-options";
import { notFound, redirect } from "next/navigation";
import { getAccountProfile } from "../../lib/account-profile";
import { requireActivePageAccess } from "../../lib/account-access";
import { isMiddlemanAccountSubtype } from "../../lib/middleman-account";
import { listAssetLeadsForUser } from "../../lib/partner-access";
import SharedEnquiryLanding from "../../components/SharedEnquiryLanding";
import AppHeader from "../../components/AppHeader";
import { sharedRegisterSnapshot } from "../../lib/shared-register-prototype";
import { receivedUmbrella } from "./shared-asset-rows";
import LeadsClient from "./leads-client";

export const runtime = "nodejs";

const PARTNER_ACCOUNT_TYPES = new Set(["dealer", "business"]);
const INITIAL_LEAD_BATCH_SIZE = 10;

export default async function LeadsPage({ searchParams }: { searchParams?: { asset?: string; group?: string; welcome?: string } }) {
  const { session } = await requireActivePageAccess({ allowBusiness: true });

  const profile = await getAccountProfile({
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  });

  if (isMiddlemanAccountSubtype(profile.accountSubtype)) redirect("/my-showroom");

  if (!PARTNER_ACCOUNT_TYPES.has(profile.accountType)) {
    redirect("/account");
  }

  const asset = searchParams?.asset;
  const group = searchParams?.group;
  if (asset || group) {
    const id = asset || group || '';
    if ((asset && group) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
    const members = await listAssetLeadsForUser(session.user.id, asset ? {receivedAsset:id} : {receivedGroup:id});
    if (!members.length) notFound();
    if (searchParams?.welcome === '1') {
      const first = members[0];
      const register = asset ? sharedRegisterSnapshot(first) : null;
      const title = register?.title || String(first.assetSnapshot.title || 'Shared asset');
      const destination = '/leads?' + new URLSearchParams(asset ? {asset:id} : {group:id});
      return <><AppHeader active="leads"/><SharedEnquiryLanding access="active" fullRegister={Boolean(register)} returnTo={destination}
        summary={{senderName:first.ownerBusinessName || first.ownerName, umbrellaName:group ? receivedUmbrella(first)?.name || 'Asset group' : register?.title || '',
          assetTitles:[title], assetCount:register?.assetCount ?? members.length}}/></>;
    }
    return <LeadsClient key={id + (asset ? 'asset' : 'group')} standalone={asset ? 'asset' : 'group'}
      meterBusinessCredits={profile.accountType === "business"} dealerWorkspaceMode
      allowDealerCosts={profile.accountType !== "business"} initialLeads={members} initialSessionUserId={session.user.id}/>;
  }

  const initialLeads = await listAssetLeadsForUser(session.user.id, { limit: INITIAL_LEAD_BATCH_SIZE + 1 });

  return (
    <><LeadsClient
      meterBusinessCredits={profile.accountType === "business"}
      dealerWorkspaceMode={profile.accountType === "dealer" || profile.accountType === "business"}
      allowDealerCosts={profile.accountType !== "business"}
      initialLeads={initialLeads.slice(0, INITIAL_LEAD_BATCH_SIZE)}
      initialLeadsHaveMore={initialLeads.length > INITIAL_LEAD_BATCH_SIZE}
      initialSessionUserId={session.user.id}
    />{(profile.accountType==='dealer' || isBusinessService(profile.accountSubtype)) && <p><Link href={profile.accountType==='dealer'?'/shared-enquiries':'/business'}>View assets received by shared link</Link></p>}</>
  );
}
