import type {NextRequest} from 'next/server';
import {getServerSession} from '../../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../../lib/asset-register-account-access';
import {businessBody,businessError,businessJson,requireBusinessOrigin} from '../../../../../lib/business-network-api';
import {shareAudience,sendShareMessage} from '../../../../../lib/share-history-messages';

export const dynamic='force-dynamic';
type Context={params:{token:string}};
async function sender() {
  const session=await getServerSession({requireActive:true,allowOwnerApp:true,allowDealerApp:true});
  return session && await getAssetRegisterAccountAccess(session) ? session.user.id : null;
}
export async function GET(_request:NextRequest,{params}:Context) {
  const owner=await sender();
  if (!owner) return businessJson({error:'Sign in to manage this share.'},403);
  const people=await shareAudience(owner,params.token);
  return people ? businessJson({people}) : businessJson({error:'Share unavailable.'},404);
}
export async function POST(request:NextRequest,{params}:Context) {
  try {
    requireBusinessOrigin(request);
    const owner=await sender();
    if (!owner) return businessJson({error:'Sign in to manage this share.'},403);
    const {recipient,id,message}=await businessBody(request,30000);
    if (typeof recipient!=='string' || !recipient || typeof id!=='string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      || typeof message!=='string' || !message.trim() || message.trim().length>3000) return businessJson({error:'Enter a message of up to 3,000 characters and choose a recipient.'},400);
    await sendShareMessage(owner,params.token,recipient,id,message.trim());
    return businessJson({ok:true});
  } catch (error) { return businessError(error); }
}
