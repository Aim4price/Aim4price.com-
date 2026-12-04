import {createHash} from 'node:crypto';
import {NextRequest, NextResponse} from 'next/server';
import {readLeadPage} from '../../../lib/guest-leads';
import {externalLeadAccess} from '../../../lib/external-lead-access';
import {buildAudienceReport} from '../../../lib/register-audience-data';
import {audienceExport} from '../../../lib/register-audience-export';
import {unsharedBusinessDetails} from '../../../lib/register-paperwork';
import {getDb} from '../../../lib/db';
import {isTrustedRequestOrigin} from '../../../lib/trusted-request-origin';
import type {ReportRow} from '../../../lib/register-audience-report';

type GroupAudience='Licence renewal partner'|'Financier';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Member = {id:string; token:string};

async function loadGroup(key:string, members:Member[], date:string, audience:GroupAudience) {
  const byToken = new Map<string,string[]>();
  for (const {id, token} of members) {
    const ids = byToken.get(token);
    if (ids) ids.push(id); else byToken.set(token,[id]);
  }
  const byId = new Map<string,{row:ReportRow; photos:string[]}>();
  const reportedFacilities=new Set<string>();
  let owner:string | undefined;
  let name = '';
  for (const [token,ids] of byToken) {
    const lead = await readLeadPage(token);
    if (!lead || lead.details?.audience !== audience || lead.details.downloadReports !== true ||
        (owner && lead.ownerId !== owner)) return null;
    const {access,user,recipientProfile} = await externalLeadAccess(lead);
    if (!user || !['active','read-only','owner'].includes(access) || unsharedBusinessDetails(recipientProfile,audience)) return null;
    const selected = new Map(lead.share.assets.map(asset => [asset.assetId,asset]));
    if (ids.some(id => !selected.has(id))) return null;
    owner = lead.ownerId;
    if (tokenPattern.test(key)) {
      if (key !== token || !lead.share.umbrellaName) return null;
      name = lead.share.umbrellaName;
    }
    const report = await buildAudienceReport(owner, ids, audience, date, {
      ...lead.details, token, actorId:user.id, sharedValues:ids.map(id => selected.get(id)!),
    });
    ids.forEach((id,i)=>{
      const row=report.rows[i];
      if (audience==='Financier') {
        for (const facility of report.facilitiesByAsset?.[id] ?? []) {
          const key='Facility · '+facility.name;
          if (!facility.id || !Object.hasOwn(row,key)) continue;
          if (reportedFacilities.has(facility.id)) {
            delete row[key];
            delete row['Facility balance date · '+facility.name];
          } else reportedFacilities.add(facility.id);
        }
      }
      byId.set(id,{row,photos:selected.get(id)!.photoUrls});
    });
  }
  if (!name) {
    const {rows} = await getDb().query<{name:string}>(`
      SELECT g.name FROM asset_groups g JOIN asset_group_members m ON m.group_id=g.id
      WHERE g.user_id=$1 AND g.id=$2 AND m.asset_id=ANY($3::uuid[])
      GROUP BY g.id,g.name HAVING count(DISTINCT m.asset_id)=$4`,
      [owner,key,members.map(m => m.id),members.length]);
    if (!rows.length) return null;
    name = rows[0].name;
  }
  const entries = members.map(m => byId.get(m.id)!);
  const version = createHash('sha256').update(JSON.stringify([name,entries])).digest('hex');
  return {name,entries,version};
}

export async function groupReport(request:NextRequest,audience:GroupAudience) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return new Response(null,{status:403});
  const body = await request.json().catch(() => null);
  if (!body || typeof body.key !== 'string' || !(uuid.test(body.key) || tokenPattern.test(body.key)) ||
      !Array.isArray(body.members) || !body.members.length ||
      !body.members.every((m:Member) => m && typeof m.id === 'string' && uuid.test(m.id) && typeof m.token === 'string' && tokenPattern.test(m.token)) ||
      new Set(body.members.map((m:Member) => m.id)).size !== body.members.length ||
      !['preview','check','pdf'].includes(body.action) || (body.action === 'check' && typeof body.version !== 'string')) {
    return new Response(null,{status:400});
  }
  const date = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  const group = await loadGroup(body.key,body.members,date,audience);
  if (!group) return new Response(null,{status:403});
  if (body.version !== undefined && group.version !== body.version) return new Response(null,{status:409});
  if (body.action === 'check') return new Response(null,{status:204});
  if (body.action === 'preview') return NextResponse.json(group,{headers:{'Cache-Control':'private, no-store'}});
  const file = await audienceExport({audience,date,rows:group.entries.map(e=>e.row),summary:[]},'pdf',false,group.name);
  // A link or its download permission can change while the PDF renders.
  const current = await loadGroup(body.key,body.members,date,audience);
  if (current?.version !== group.version) return new Response(null,{status:409});
  return file;
}
