import { NextRequest,NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { audiences } from '../../../../lib/register-paperwork';
import { accountingDisposals,buildAudienceReport } from '../../../../lib/register-audience-data';
import { audienceExport } from '../../../../lib/register-audience-export';
import { isTrustedRequestOrigin } from '../../../../lib/trusted-request-origin';

export async function POST(request:NextRequest) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return new Response(null,{status:403});
  const session = await getServerSession({requireActive:true});
  const account = await getAssetRegisterAccountAccess(session);
  if (!session || !account) return new Response(null,{status:403});
  const body = await request.json().catch(()=>null);
  if (!body || !audiences.includes(body.audience) || !Array.isArray(body.ids) ||
    body.ids.some((id:unknown)=>typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !Number.isFinite(Date.parse(body.date)) || new Date(body.date).toISOString().slice(0,10)!==body.date)
    return new Response(null,{status:400});
  if (body.disposals===true){
    if(body.audience!=='Accountant' || !Array.isArray(body.registerIds) ||
      body.registerIds.some((id:unknown)=>typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))return new Response(null,{status:400});
    return NextResponse.json({assets:await accountingDisposals(session.user.id,body.registerIds,body.date)},{headers:{'Cache-Control':'private, no-store'}});
  }
  const report = await buildAudienceReport(session.user.id,[...new Set<string>(body.ids)],body.audience,body.date);
  if(body.format && body.summary && JSON.stringify(report.summary)!==JSON.stringify(body.expectedSummary))return NextResponse.json({error:'The summary changed. Refresh it before downloading.'},{status:409});
  if (body.format==='pdf' || body.format==='xlsx') return audienceExport({...report, businessName:report.businessName || account.profile.businessName || account.profile.name},body.format,body.summary===true,typeof body.reportName === 'string' ? body.reportName.trim().slice(0,200) : '');
  return NextResponse.json(report,{headers:{'Cache-Control':'private, no-store'}});
}
