import {NextRequest,NextResponse} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getDb} from '../../../../lib/db';
import {receivedRegisters} from '../../../../lib/received-register';
import {isTrustedRequestOrigin} from '../../../../lib/trusted-request-origin';

export async function POST(request:NextRequest) {
  if(!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin))return new NextResponse(null,{status:403});
  const session=await getServerSession({requireActive:false,allowDealerApp:true,allowOwnerApp:true});
  const viewer=session?.user;
  if(!viewer)return new NextResponse(null,{status:401});
  const input=await request.json().catch(()=>null);
  if((input?.presented!==undefined && (typeof input.presented!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(input.presented))) || typeof input?.owner!=='string' || !Array.isArray(input.ids) || input.ids.some((id:unknown)=>typeof id!=='string'))return new NextResponse(null,{status:400});
  const [register]=await receivedRegisters(viewer,input.owner,input.presented);
  if(!register)return new NextResponse(null,{status:404});
  if (Array.isArray(input.openedLinks) && session) {
    const links=new Set(input.openedLinks);
    const opened=[...new Set(register.assets.filter(a=>!a.lead && links.has(a.source)).map(a=>a.source))];
    if (opened.length) await (await import('../../../../lib/share-history-messages')).recordShareOpening(opened,session);
  }
  const requested=new Set(input.ids);
  const ids=register.messages.filter(m=>requested.has(m.id)).map(m=>m.id);
  await getDb().query(`WITH opened AS (INSERT INTO received_register_views(account_id,owner_id) VALUES($1,$2) ON CONFLICT DO NOTHING)
    INSERT INTO received_update_reads(account_id,owner_id,event_id) SELECT $1,$2,unnest($3::text[]) ON CONFLICT DO NOTHING`,[viewer.id,input.owner,ids]);
  return new NextResponse(null,{status:204});
}
