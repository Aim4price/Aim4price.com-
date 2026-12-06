import { NextRequest, NextResponse } from 'next/server';
import { getOwnerAppAccess, ownerAppCanAccessAsset } from '../../../../../lib/owner-app-access';
import { getServerSession, isOwnerAppSession } from '../../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../../lib/asset-register-account-access';
import { getAssetRegisterItemById } from '../../../../../lib/asset-register-db';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { PaperworkValidationError, paperworkFields, validateAnswers, type PaperworkSection } from '../../../../../lib/register-paperwork';
import { bookFiguresOnDate, readPaperwork, savePaperwork } from '../../../../../lib/register-paperwork-db';

export const dynamic = 'force-dynamic';
type Context = { params: { assetId: string } };
const reply = (body: unknown, status = 200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

async function access(request: NextRequest, context: Context) {
  const session = await getServerSession({requireActive:true, allowOwnerApp:request.nextUrl.searchParams.get('section') === 'license'});
  if (!session || !await getAssetRegisterAccountAccess(session)) return reply({error:'Sign in to your register.'},403);
  const {assetId} = await context.params;
  if (isOwnerAppSession(session)) {
    const access = await getOwnerAppAccess();
    if (!access?.permissions.includes('manage_assets') || !ownerAppCanAccessAsset(access,assetId)) return reply({error:'Asset unavailable.'},403);
  }
  const section = request.nextUrl.searchParams.get('section') ?? '';
  if (!Object.hasOwn(paperworkFields,section) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(assetId)) return reply({error:'Invalid paperwork request.'},400);
  if (!await getAssetRegisterItemById(session.user.id,assetId)) return reply({error:'Asset unavailable.'},404);
  return {owner:session.user.id,assetId,section:section as PaperworkSection};
}

export async function GET(request: NextRequest, context: Context) {
  const scope = await access(request,context);
  if (scope instanceof Response) return scope;
  const date = request.nextUrl.searchParams.get('bookDate');
  if (date !== null) {
    if (scope.section !== 'accounting') return reply({error:'Choose Accounting to view book values.'},400);
    try { return reply({figures:await bookFiguresOnDate(scope.owner,scope.assetId,date)}); }
    catch (error) { if (error instanceof PaperworkValidationError) return reply({error:error.message},400); throw error; }
  }
  return reply(await readPaperwork(scope.owner,scope.assetId,scope.section));
}

export async function PUT(request: NextRequest, context: Context) {
  if (!isTrustedRequestOrigin(request.headers.get('origin'),request.nextUrl.origin)) return reply({error:'Invalid origin.'},403);
  const scope = await access(request,context);
  if (scope instanceof Response) return scope;
  const body = await request.json().catch(() => null);
  if (typeof body?.version !== 'string') return reply({error:'Missing revision.'},400);
  const expectedSite = body.expectedAssetSite;
  if (expectedSite !== undefined && (scope.section !== 'insurance' || typeof expectedSite !== 'string' || expectedSite.length > 2000)) return reply({error:'Invalid asset location.'},400);
  const expectedGroup=body.expectedGroupLimit;
  if (expectedGroup!==undefined && (scope.section!=='insurance' || typeof expectedGroup!=='string' || !/^([0-9]{1,12}(\.[0-9]{1,2})?)?$/.test(expectedGroup))) return reply({error:'Invalid group limit.'},400);
  let answers;
  try { answers = validateAnswers(scope.section,body.answers); }
  catch (error) { return reply({error:(error as Error).message},400); }
  try {
    await savePaperwork(scope.owner,scope.assetId,scope.owner,scope.section,answers,body.version,undefined,undefined,undefined,expectedSite,expectedGroup);
    const [record, item] = await Promise.all([
      readPaperwork(scope.owner, scope.assetId, scope.section),
      getAssetRegisterItemById(scope.owner, scope.assetId),
    ]);
    return reply({ ...record, item });
  } catch (error) {
    if (error instanceof PaperworkValidationError || error instanceof Error && (error.message.startsWith('Agreement end must') || error.message.startsWith('This field does not apply') || error.message.startsWith('Keep the recorded acquisition date') || error.message.startsWith('The owner must change') || error.message.startsWith('Enter the group reference') || error.message.startsWith('Enter a treatment name'))) return reply({error:error.message},400);
    if (error instanceof Error && error.message.startsWith('Another user')) return reply({error:error.message},409);
    return reply({error:'Could not save paperwork. Try again.'},500);
  }
}
