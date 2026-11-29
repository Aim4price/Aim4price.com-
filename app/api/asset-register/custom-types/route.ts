import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../../lib/db';
import { ensureAssetRegisterTables } from '../../../../lib/asset-registers';
import { resolveOwnerWorkspaceContext } from '../../../../lib/owner-workspace-access';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const workspace = await resolveOwnerWorkspaceContext(request);
  if (!workspace.ok) return workspace.response;
  await ensureAssetRegisterTables();
  const result = await getDb().query<{ name: string }>(
    'select name from public.asset_custom_types where user_id = $1 order by name_key',
    [workspace.context.ownerUserId],
  );
  return NextResponse.json({ names: result.rows.map(row => row.name) });
}

async function readTypeName(request: NextRequest): Promise<string> {
  const body = await request.json().catch(() => null);
  return typeof body?.name === 'string' ? body.name.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
}

export async function POST(request: NextRequest) {
  const workspace = await resolveOwnerWorkspaceContext(request);
  if (!workspace.ok) return workspace.response;
  const name = await readTypeName(request);
  if (!name || name.length > 40) {
    return NextResponse.json({ error: 'Enter a type name of up to 40 characters.' }, { status: 400 });
  }
  await ensureAssetRegisterTables();
  const result = await getDb().query<{ name: string }>(
    `insert into public.asset_custom_types (user_id, name_key, name) values ($1, $2, $3)
     on conflict (user_id, name_key) do update set name = asset_custom_types.name returning name`,
    [workspace.context.ownerUserId, name.toLowerCase(), name],
  );
  return NextResponse.json({ name: result.rows[0].name });
}

export async function DELETE(request: NextRequest) {
  const workspace = await resolveOwnerWorkspaceContext(request);
  if (!workspace.ok) return workspace.response;
  const name = await readTypeName(request);
  if (!name || name.length > 40) {
    return NextResponse.json({ error: 'Choose a saved type.' }, { status: 400 });
  }
  await ensureAssetRegisterTables();
  await getDb().query(
    'delete from public.asset_custom_types where user_id = $1 and name_key = $2',
    [workspace.context.ownerUserId, name.toLowerCase()],
  );
  return new NextResponse(null, { status: 204 });
}
