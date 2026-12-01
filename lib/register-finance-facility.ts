import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { assetFinanceStatus, isGroupFinance } from './asset-finance-status';
import { getDb } from './db';
import { updateAssetRegisterItemStatusDetails, type UpdateAssetRegisterItemStatusDetailsInput } from './asset-register-db';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type QueryClient = Pick<PoolClient, 'query'>;
export class FinanceFacilityError extends Error {}

// Earlier group edits copied the lender and agreement reference to each selected asset.
async function readLegacyGroup(db: QueryClient, owner: string, assetId: string) {
  const {rows} = await db.query(`WITH assets AS (
    SELECT id, specs_json AS specs,
      lower(trim(coalesce(specs_json->>'financeReferenceNumber', specs_json->>'finance_reference_number', ''))) AS reference,
      lower(trim(coalesce(specs_json->>'financierName', specs_json->>'financier_name', ''))) AS lender
    FROM asset_register_items WHERE user_id=$1 AND lifecycle_state='active'
  )
  SELECT candidate.* FROM assets anchor JOIN assets candidate USING (reference, lender)
  WHERE anchor.id=$2 AND anchor.reference<>'' AND anchor.lender<>''
    AND NOT EXISTS (SELECT 1 FROM asset_finance_agreement_assets m
      JOIN asset_finance_agreements a ON a.id=m.finance_agreement_id AND a.owner_user_id=$1
      WHERE m.owner_user_id=$1 AND m.asset_register_item_id=candidate.id
        AND m.link_role<>'collateral_only' AND a.agreement_status='active')
  ORDER BY candidate.id`, [owner, assetId]);
  const matches = rows.filter(({specs}) => isGroupFinance(specs.financeType ?? specs.finance_type) &&
    assetFinanceStatus({specsJson: specs, isFinanced: true}) === 'yes');
  const members = matches.map(({id}) => String(id));
  if (members.length < 2 || !members.includes(assetId)) return {id:'', members:[assetId], balance:'', day:'', version:''};
  const {reference, lender} = matches[0];
  const version = createHash('sha256').update(JSON.stringify([reference, lender, members])).digest('hex');
  return {id:'', members, balance:'', day:'', version};
}

export async function readFinanceFacility(owner: string, assetId: string, db: QueryClient = getDb()) {
  const {rows} = await db.query(`SELECT a.id, a.updated_at::text AS changed, a.agreement_name,
    ARRAY(SELECT jsonb_build_object('id', i.id, 'specs', i.specs_json) FROM asset_finance_agreement_assets m
      JOIN asset_register_items i ON i.id=m.asset_register_item_id AND i.user_id=m.owner_user_id
      WHERE m.finance_agreement_id=a.id AND m.owner_user_id=$1 AND m.link_role<>'collateral_only'
        AND i.lifecycle_state='active' ORDER BY m.asset_register_item_id) AS members,
    s.id AS snapshot, s.outstanding_balance::text AS balance, s.outstanding_balance_date::text AS day
    FROM asset_finance_agreement_assets l JOIN asset_finance_agreements a ON a.id=l.finance_agreement_id AND a.owner_user_id=$1
    LEFT JOIN LATERAL (SELECT * FROM asset_finance_agreement_snapshots WHERE finance_agreement_id=a.id
      AND owner_user_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1) s ON true
    WHERE l.owner_user_id=$1 AND l.asset_register_item_id=$2 AND l.link_role<>'collateral_only'
      AND a.agreement_status='active'`, [owner,assetId]);
  if (rows.length > 1) throw new FinanceFacilityError('This asset has several active agreements. Review its finance agreements first.');
  const row = rows[0];
  if (!row) return readLegacyGroup(db, owner, assetId);
  const members: string[] = (row?.members ?? []).filter((entry: {id: string; specs: Record<string, unknown> | null}) => {
    const specs = entry.specs ?? {};
    const type = specs.financeType ?? specs.finance_type;
    // Older agreement links predate the per-asset status and type.
    return entry.id === assetId || (assetFinanceStatus({specsJson: specs, isFinanced: true}) === 'yes' && (!type || isGroupFinance(type)));
  }).map((entry: {id: string}) => entry.id);
  return {id: String(row?.id ?? ''), members: members.length ? members : [assetId],
    balance: String(row?.balance ?? ''), day: String(row?.day ?? ''),
    version: row ? createHash('sha256').update(JSON.stringify({...row,members})).digest('hex') : ''};
}

export type FacilitySelection = {members: string[]; balance: string; day: string; version: string};

export async function saveFinanceFacility(owner: string, input: UpdateAssetRegisterItemStatusDetailsInput, selection: FacilitySelection) {
  if (!selection || !Array.isArray(selection.members) || selection.members.some(id => typeof id !== 'string' || !uuid.test(id))
      || typeof selection.version !== 'string' || typeof selection.balance !== 'string' || typeof selection.day !== 'string')
    throw new FinanceFacilityError('Review the facility details.');
  const ids = [...new Set(selection.members)].sort();
  if (!ids.includes(input.assetId) || ids.length < 2) throw new FinanceFacilityError('Choose at least two assets.');
  if (selection.balance && !/^\d{1,12}(\.\d{1,2})?$/.test(selection.balance)) throw new FinanceFacilityError('Enter a valid facility balance.');
  if (selection.day && (!/^\d{4}-\d{2}-\d{2}$/.test(selection.day) || !Number.isFinite(Date.parse(selection.day)) ||
    new Date(selection.day).toISOString().slice(0,10)!==selection.day)) throw new FinanceFacilityError('Enter a valid statement date.');
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['asset-finance:'+owner]);
    const current = await readFinanceFacility(owner,input.assetId,db);
    if (current.version !== selection.version) throw new FinanceFacilityError('The facility changed. Reopen Finance to review it.');
    const lockIds = [...new Set([...ids,...current.members])].sort();
    const assets = await db.query('SELECT id,title FROM asset_register_items WHERE user_id=$1 AND lifecycle_state=\'active\' AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE',[owner,lockIds]);
    if (assets.rowCount!==lockIds.length) throw new FinanceFacilityError('An asset is unavailable. Review your selection.');
    const other = await db.query(`SELECT 1 FROM asset_finance_agreement_assets l JOIN asset_finance_agreements a ON a.id=l.finance_agreement_id
      WHERE l.owner_user_id=$1 AND a.owner_user_id=$1 AND l.asset_register_item_id=ANY($2::uuid[]) AND a.agreement_status='active'
        AND l.link_role<>'collateral_only' AND a.id IS DISTINCT FROM $3::uuid LIMIT 1`,[owner,ids,current.id || null]);
    if (other.rowCount) throw new FinanceFacilityError('A selected asset already belongs to another agreement.');
    const ref = String(input.specsJson?.financeReferenceNumber ?? '').trim();
    const lender = String(input.specsJson?.financierName ?? '').trim();
    let facilityId = current.id;
    if (facilityId) {
      await db.query(`UPDATE asset_finance_agreements SET agreement_reference=$3,financier_name=$4,updated_at=now(),updated_by_user_id=$1
        WHERE id=$2 AND owner_user_id=$1`,[owner,facilityId,ref || null,lender || null]);
    } else {
      const name = ref || lender || String(assets.rows.find(row=>row.id===input.assetId)?.title || 'Finance agreement');
      const result = await db.query(`INSERT INTO asset_finance_agreements(owner_user_id,agreement_name,agreement_reference,financier_name,
        agreement_status,created_by_user_id,updated_by_user_id) VALUES($1,$2,$3,$4,'active',$1,$1) RETURNING id`,[owner,name,ref || null,lender || null]);
      facilityId = result.rows[0].id;
    }
    const removed = current.members.filter(id=>!ids.includes(id));
    if (removed.length) await db.query(`DELETE FROM asset_finance_agreement_assets WHERE owner_user_id=$1 AND finance_agreement_id=$2
      AND asset_register_item_id=ANY($3::uuid[]) AND link_role<>'collateral_only'`,[owner,facilityId,removed]);
    await db.query(`INSERT INTO asset_finance_agreement_assets(owner_user_id,finance_agreement_id,asset_register_item_id,link_role)
      SELECT $1,$2,id,'directly_financed' FROM unnest($3::uuid[]) id
      ON CONFLICT(finance_agreement_id,asset_register_item_id) DO UPDATE SET link_role=CASE WHEN asset_finance_agreement_assets.link_role='collateral_only'
        THEN 'directly_financed' ELSE asset_finance_agreement_assets.link_role END`,[owner,facilityId,ids]);
    if (selection.balance!==current.balance || selection.day!==current.day) {
      await db.query(`INSERT INTO asset_finance_agreement_snapshots(owner_user_id,finance_agreement_id,outstanding_balance,
        outstanding_balance_date,recorded_by_user_id,settlement_amount,settlement_valid_date)
        SELECT $1,$2,$3,$4,$1,s.settlement_amount,s.settlement_valid_date FROM (SELECT 1) anchor
        LEFT JOIN LATERAL (SELECT settlement_amount,settlement_valid_date FROM asset_finance_agreement_snapshots
          WHERE owner_user_id=$1 AND finance_agreement_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1) s ON true`,
        [owner,facilityId,selection.balance || null,selection.day || null]);
    }
    const linked = [];
    for (const assetId of ids) {
      const specsJson = {financeStatus:'yes',finance_status:'yes',financeType:'bulk_group',finance_type:'bulk_group',
        financeReferenceNumber:ref,finance_reference_number:ref,financierName:lender,financier_name:lender,
        financeCurrentOutstandingExVat:null,finance_current_outstanding_ex_vat:null};
      linked.push(await updateAssetRegisterItemStatusDetails(owner,{...(assetId===input.assetId ? input : {}),assetId,isFinanced:true,
        specsJson:{...(assetId===input.assetId ? input.specsJson : {}),...specsJson}},db));
    }
    for (const assetId of removed) {
      // Removing a facility link does not establish that the asset is paid off.
      linked.push(await updateAssetRegisterItemStatusDetails(owner,{assetId,specsJson:{financeType:'unknown',finance_type:'unknown',
        financeReferenceNumber:'',finance_reference_number:''}},db));
    }
    await db.query('COMMIT');
    return linked;
  } catch (e) {
    await db.query('ROLLBACK');
    if ((e as {code?:string}).code==='23505') throw new FinanceFacilityError('This reference belongs to another agreement.');
    throw e;
  } finally { db.release(); }
}
