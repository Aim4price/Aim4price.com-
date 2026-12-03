import type { NextRequest } from 'next/server';
import { saveSharedContribution } from '../../../../../../../lib/shared-asset-contributions-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:NextRequest,{params}:{params:{token:string;assetId:string}}) {return saveSharedContribution(request,{...params,licencePhotos:request.nextUrl.searchParams.get('licence')==='1'},'photos');}
