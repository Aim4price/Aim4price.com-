import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { ensureGuestLeadSchema } from '../../../../lib/guest-lead-schema';
import { getDb } from '../../../../lib/db';
import { parseShareAssetIds } from '../../../../lib/asset-share-snapshot';
import { requireBusinessOrigin, businessBody } from '../../../../lib/business-network-api';
import { normalizeExternalPermissions } from '../../../../lib/external-share-permissions';
import { specialistActions, licenceShareActions } from '../../../../lib/register-paperwork';
import { hashAssetSharePassword } from '../../../../lib/asset-share-links';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
    const session = await getServerSession({ allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        const ids = parseShareAssetIds(request.nextUrl.searchParams.getAll('assetId'));
        const umbrella = request.nextUrl.searchParams.get('umbrellaId') || null;
        if (umbrella && !/^[0-9a-f-]{36}$/i.test(umbrella))
            throw Error('Invalid asset group.');
        const offset = Math.max(0, Math.min(10000, Number(request.nextUrl.searchParams.get('offset')) || 0));
        await ensureGuestLeadSchema();
        const rows = (await getDb().query(`SELECT token,created_at,revoked_at,umbrella_name,(password_hash IS NOT NULL) AS protected,
    coalesce(include_photos,EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(snapshot)='array' THEN snapshot ELSE '[]'::jsonb END) item
      WHERE jsonb_typeof(item->'photoUrls')='array' AND item->'photoUrls'<>'[]'::jsonb)) AS include_photos,
    (lead_details->'includeFinanceFigures') AS include_finance_figures, (lead_details->'includeGroupFigures') AS include_group_figures,
    lead_details->>'audience' AS audience,lead_details->'roleActions' AS role_actions,
    lead_details->'downloadReports' AS download_reports,lead_details->'permissions' AS permissions,lead_details->>'recipientName' AS recipient_name,lead_details->>'recipientEmail' AS recipient_email
    FROM asset_share_links WHERE user_id=$1 AND history_deleted_at IS NULL AND (asset_ids && $2::uuid[] OR ($3::uuid IS NOT NULL AND umbrella_id=$3::uuid))
    ORDER BY created_at DESC,token LIMIT 6 OFFSET $4`, [session.user.id, ids, umbrella, Math.floor(offset)])).rows;
        return NextResponse.json({ shares: rows.slice(0, 5), hasMore: rows.length > 5 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    catch {
        return NextResponse.json({ error: 'Select saved assets to view sharing history.' }, { status: 400 });
    }
}

/** Remove a revoked link from its owner's History, retaining its denial and audit records. */
export async function DELETE(request: NextRequest) {
    const session = await getServerSession({ allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        requireBusinessOrigin(request);
        const { token } = await businessBody(request);
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
            return NextResponse.json({ error: 'Choose a valid shared link.' }, { status: 400 });
        await ensureGuestLeadSchema();
        const result = await getDb().query(`UPDATE asset_share_links
            SET history_deleted_at=coalesce(history_deleted_at,now())
            WHERE token=$1 AND user_id=$2 AND revoked_at IS NOT NULL RETURNING token`, [token, session.user.id]);
        if (!result.rows.length)
            return NextResponse.json({ error: 'Only your revoked links can be deleted from History.' }, { status: 409 });
        return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Unable to delete this link from History.' }, { status: 400 });
    }
}

/** Update permissions on an existing owner-controlled link without replacing its token. */
export async function PATCH(request: NextRequest) {
    const session = await getServerSession({ requireActive: true, allowDealerApp: true, allowOwnerApp: true });
    if (!session || !await getAssetRegisterAccountAccess(session))
        return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
    try {
        requireBusinessOrigin(request);
        const body = await businessBody(request);
        const { token, permissions } = body;
        const editsSpecialist = Object.hasOwn(body, 'roleActions') || Object.hasOwn(body, 'downloadReports') || Object.hasOwn(body,'includePhotos');
        const finance=body.audience==='Financier';
        const roleActions = finance ? Object.keys(specialistActions.Financier!).filter(key=>Array.isArray(body.roleActions) && body.roleActions.includes(key)) : licenceShareActions(body.roleActions);
        if (finance && (typeof body.includeFinanceFigures!=='boolean' || typeof body.includeGroupFigures!=='boolean' || (roleActions.includes('balance') && !body.includeFinanceFigures)))
            return NextResponse.json({error:'Choose valid finance permissions.'},{status:400});
        const validSelection = Array.isArray(body.roleActions)
            && new Set(body.roleActions).size === body.roleActions.length
            && body.roleActions.every(action => (!finance && action==='updateAsset') || roleActions.includes(action));
        if (editsSpecialist && (permissions || (Object.hasOwn(body,'includePhotos') && typeof body.includePhotos!=='boolean') || !validSelection || typeof body.downloadReports !== 'boolean'))
            return NextResponse.json({ error: 'Choose valid share permissions.' }, { status: 400 });
        const changesPassword = Object.prototype.hasOwnProperty.call(body, 'password');
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || (!permissions && !changesPassword && !editsSpecialist) || permissions && (typeof permissions !== 'object' || Array.isArray(permissions)))
            return NextResponse.json({ error: 'Choose a valid shared link and permissions.' }, { status: 400 });
        if (changesPassword && body.password !== '' && (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128))
            return NextResponse.json({ error: 'Use a password with 8–128 characters, or leave it blank to remove protection.' }, { status: 400 });
        const passwordHash = changesPassword ? await hashAssetSharePassword(body.password) : undefined;
        const normalized = permissions ? normalizeExternalPermissions(permissions) : null;
        // Only the capabilities exposed by the settings picker can change. Preserve
        // report delivery, recipient identity, approval mode and direct-update policy.
        const { reports, documents, allReports, directUpdates, ...editable } = normalized || {};
        await ensureGuestLeadSchema();
        const result = await getDb().query(`UPDATE asset_share_links
            SET lead_details=CASE WHEN $7::boolean THEN lead_details || $8::jsonb
                WHEN $3::boolean AND coalesce(lead_details->>'audience','Dealer') IN ('Owner','Dealer') THEN jsonb_set(
                coalesce(lead_details, '{"accessMode":"owner-approval"}'::jsonb),
                '{permissions}', coalesce(lead_details->'permissions','{}'::jsonb) || $4::jsonb) ELSE lead_details END,
                include_photos=coalesce($9::boolean,include_photos),
                password_hash=CASE WHEN $5::boolean THEN $6 ELSE password_hash END
            WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL AND history_deleted_at IS NULL
              AND (NOT $7::boolean OR lead_details->>'audience'=$10)
              AND (NOT $3::boolean OR coalesce(lead_details->>'audience','Dealer') NOT IN ('Licence renewal partner','Financier'))
            RETURNING lead_details->'roleActions' AS role_actions,lead_details->'downloadReports' AS download_reports,lead_details->'permissions' AS permissions,(password_hash IS NOT NULL) AS protected`, [token, session.user.id, !!normalized, JSON.stringify(editable), changesPassword, passwordHash||null, editsSpecialist, JSON.stringify({roleActions,downloadReports:body.downloadReports,...(finance ? {includeFinanceFigures:body.includeFinanceFigures,includeGroupFigures:body.includeGroupFigures} : {})}),editsSpecialist ? body.includePhotos ?? null : null,finance ? 'Financier' : 'Licence renewal partner']);
        if (!result.rows.length)
            return NextResponse.json({ error: 'This link is unavailable or its access has been revoked.' }, { status: 409 });
        if(changesPassword)await getDb().query('DELETE FROM asset_share_sessions WHERE share_token=$1',[token]);
        return NextResponse.json({ permissions: normalizeExternalPermissions(result.rows[0].permissions), roleActions: finance ? roleActions : licenceShareActions(result.rows[0].role_actions), downloadReports: result.rows[0].download_reports === true, protected:result.rows[0].protected }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Unable to update link settings. Please try again.' }, { status: 400 });
    }
}
