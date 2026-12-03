import {NextRequest,NextResponse} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getDb} from '../../../../lib/db';
import {receivedRegisters} from '../../../../lib/received-register';
import {isTrustedRequestOrigin} from '../../../../lib/trusted-request-origin';

export async function DELETE(request:NextRequest) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin))
    return new NextResponse(null,{status:403});
  const session=await getServerSession({requireActive:false,allowDealerApp:true,allowOwnerApp:true});
  if (!session?.user) return new NextResponse(null,{status:401});
  const input=await request.json().catch(()=>null);
  if (!input || typeof input.owner!=='string' || !input.owner || typeof input.id!=='string' || !input.id || input.id.length>160 ||
    (input.presented!==undefined && (typeof input.presented!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(input.presented))))
    return new NextResponse(null,{status:400});
  const [register]=await receivedRegisters(session.user,input.owner,input.presented);
  if (!register) return new NextResponse(null,{status:404});
  if (register.messages.some(message=>message.id===input.id)) {
    await getDb().query(`INSERT INTO received_update_reads(account_id,owner_id,event_id,dismissed) VALUES ($1,$2,$3,true)
      ON CONFLICT (account_id,owner_id,event_id) DO UPDATE SET dismissed=true`,[session.user.id,input.owner,input.id]);
  }
  return new NextResponse(null,{status:204});
}
