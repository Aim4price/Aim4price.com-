import { getAnyServerSession } from "../../lib/auth-session";
import { canUseEstimateBreakdown } from "../../lib/estimate-breakdown-access";
import { redirectAdminToAdmin } from "../../lib/account-access";
import EstimateReportPhotos from "./EstimateReportPhotos";
import ValuationClient from "./valuation-client";
import ValuationFlowPolish from "./ValuationFlowPolish";
import badgeStyles from "./advanced-badge-corner.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ValuationPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await getAnyServerSession();
  const breakdownAccess = Boolean(session?.user?.id && canUseEstimateBreakdown(session.user.email));
  if (!breakdownAccess) await redirectAdminToAdmin();
  const hasAssetContext = Boolean(searchParams.registerId || searchParams.conversion || searchParams.convertAssetId || searchParams.conversionAssetId)
    || searchParams.from === 'add-asset'
    || searchParams.marketplace === '1'
    || searchParams.marketplaceListing === '1';

  return (
    <div className={badgeStyles.scope} data-public-photo="estimate">
      <ValuationFlowPolish />
      <EstimateReportPhotos />
      <ValuationClient breakdownAccess={breakdownAccess} welcomeEnabled={!hasAssetContext} />
    </div>
  );
}
