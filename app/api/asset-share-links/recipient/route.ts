import {NextRequest,NextResponse} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {limitBusinessAction} from '../../../../lib/business-network';
import {registerShareRecipient} from '../../../../lib/register-share-recipient';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest) {
  const session=await getServerSession({requireActive:true});
  if (!session || !await getAssetRegisterAccountAccess(session)) return new Response(null,{status:403});
  await limitBusinessAction('register-recipient:'+session.user.id,30);
  const email=request.nextUrl.searchParams.get('email') || '';
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return new Response(null,{status:400});
  const recipient=await registerShareRecipient(email);
  if (!recipient) return new Response(null,{status:404});
  return NextResponse.json({email:recipient.email,name:recipient.name,audience:recipient.audience},{headers:{'Cache-Control':'private, no-store'}});
}
