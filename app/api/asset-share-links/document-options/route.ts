import {NextRequest,NextResponse} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {eligibleShareDocuments} from '../../../../lib/register-share-documents';
import {parseShareAssetIds} from '../../../../lib/asset-share-snapshot';
import {audiences} from '../../../../lib/register-paperwork';
export async function POST(request:NextRequest) {
 const session=await getServerSession({requireActive:true});
 if(!session || !await getAssetRegisterAccountAccess(session))return new Response(null,{status:403});
 const body=await request.json();
 if(!audiences.includes(body.audience))return new Response(null,{status:400});
 let ids;try{ids=parseShareAssetIds(body.ids);}catch{return new Response(null,{status:400});}
 return NextResponse.json({documents:await eligibleShareDocuments(session.user.id,ids,body.audience)},{headers:{'Cache-Control':'private, no-store'}});
}
