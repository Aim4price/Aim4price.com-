import {NextRequest,NextResponse} from 'next/server';
import {unsharedBusinessDetails} from '../../../../../lib/register-paperwork';
import {readLeadPage} from '../../../../../lib/guest-leads';
import {externalLeadAccess} from '../../../../../lib/external-lead-access';
import {buildAudienceReport} from '../../../../../lib/register-audience-data';
import {audienceExport} from '../../../../../lib/register-audience-export';
import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';

export async function POST(request:NextRequest,{params}:{params:{token:string}}) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return new Response(null,{status:403});
  const lead=await readLeadPage(params.token);
  const audience=lead?.details?.audience;
  if (!lead || !audience) return new Response(null,{status:404});
  const {access,user,recipientProfile}=await externalLeadAccess(lead);
  if((audience==='Financier' || audience==='Accountant') && unsharedBusinessDetails(recipientProfile,audience))return new Response(null,{status:403});
  const guest=!user && access==='sign-in' && lead.details?.accessMode==='signed-in' && !lead.details.recipientEmail && !lead.details.recipientUserId && !lead.details.recipientWhatsApp && !lead.details.recipientName;
  if (!guest && !['active','owner','read-only'].includes(access)) return new Response(null,{status:403});
  const body=await request.json().catch(()=>null);
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !Number.isFinite(Date.parse(body.date)) || new Date(body.date).toISOString().slice(0,10)!==body.date) return new Response(null,{status:400});
  if (body.format && (!lead.details?.downloadReports || guest || !['xlsx','pdf'].includes(body.format))) return new Response(null,{status:403});
  const ids=lead.share.assets.flatMap(asset=>asset.assetId?[asset.assetId]:[]);
  const selected=Array.isArray(body.ids)?new Set(body.ids):new Set(ids);
  if([...selected].some(id=>typeof id!=='string'||!ids.includes(id)))return new Response(null,{status:403});
  const report=await buildAudienceReport(lead.ownerId,ids.filter(id=>selected.has(id)),audience,body.date,{...lead.details,token:params.token,actorId:user?.id,sharedValues:lead.share.assets});
  if(body.format && body.summary && JSON.stringify(report.summary)!==JSON.stringify(body.expectedSummary))return NextResponse.json({error:'The summary changed. Refresh it before downloading.'},{status:409});
  if (body.format) {
    const file=await audienceExport({...report, businessName:report.businessName || lead.share.senderName || lead.details?.replyName},body.format,body.summary===true,'', new URL('/api/asset-share-links/'+encodeURIComponent(params.token)+'/assets/',request.headers.get('origin')!).href);
    const current=await readLeadPage(params.token);
    if(!current?.details?.downloadReports || JSON.stringify(current.details)!==JSON.stringify(lead.details) || JSON.stringify(current.share.assets)!==JSON.stringify(lead.share.assets) || current.details.audience!==audience || [...selected].some(id=>!current.share.assets.some(asset=>asset.assetId===id)))return new Response(null,{status:403});
    if(!['active','owner','read-only'].includes((await externalLeadAccess(current)).access))return new Response(null,{status:403});
    return file;
  }
  return NextResponse.json({audience,date:report.date,summary:report.summary},{headers:{'Cache-Control':'private, no-store'}});
}
