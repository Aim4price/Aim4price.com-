import type { PoolClient } from 'pg';
import { getDb } from './db';
import {applyLivePaperwork,livePaperwork} from './register-paperwork-live';
import {setAssetHistoryActor} from './asset-history-schema';
import { bookFields, type Answers, type PaperworkSection } from './register-paperwork';

export async function readBookFigures(owner: string, assetId: string, asAt?: string, db: Pick<PoolClient,'query'> = getDb()): Promise<Answers> {
  const {rows} = await db.query(`SELECT amount::text, depreciation::text, day::text FROM (
    SELECT accounting_book_value AS amount, accumulated_depreciation AS depreciation, book_value_date AS day,
      created_at AS recorded FROM asset_accounting_value_snapshots WHERE owner_user_id=$1 AND asset_register_item_id=$2
    UNION ALL
    SELECT carrying_value, accumulated_depreciation, as_at_date, updated_at FROM asset_accounting_values
      WHERE owner_user_id=$1 AND asset_register_item_id=$2) figures
    WHERE ($3::date IS NULL OR day <= $3::date) ORDER BY day DESC, recorded DESC LIMIT 1`,[owner,assetId,asAt || null]);
  const row = rows[0];
  return row ? {carrying:row.amount, accumulated:row.depreciation ?? '', bookDate:row.day} : {};
}

export async function readPaperwork(owner: string, assetId: string, section: PaperworkSection, db: Pick<PoolClient,'query'> = getDb()) {
  const {rows} = await db.query('SELECT id::text, answers FROM asset_paperwork_revisions WHERE owner_id=$1 AND asset_id=$2 AND section=$3 ORDER BY id DESC LIMIT 1',[owner,assetId,section]);
  const answers: Answers = {...rows[0]?.answers};
  Object.assign(answers,await livePaperwork(owner,assetId,section,'release' in db ? db as PoolClient : undefined));
  if(section==='insurance' && answers.group && answers.listing==='Under a group'){
    const group=await db.query('SELECT amount::text FROM asset_insurance_group_limits WHERE owner_id=$1 AND reference=$2',[owner,answers.group]);
    answers.groupLimit=group.rows[0]?.amount || '';
  }
  if (section === 'accounting') Object.assign(answers, await readBookFigures(owner,assetId,undefined,db));
  return {answers,version:String(rows[0]?.id ?? '')};
}

export async function savePaperwork(owner: string, assetId: string, actor: string, section: PaperworkSection, answers: Answers, version: string, lock?: (db:PoolClient)=>Promise<void>) {
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    const asset = await db.query("SELECT id FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
    if (!asset.rowCount) throw Error('Asset unavailable.');
    if(lock)await lock(db);
    await setAssetHistoryActor(db,actor,actor,'Paperwork');
    const current = await readPaperwork(owner,assetId,section,db);
    if (current.version !== version) throw Error('Another user updated these details. Reopen the section to review their changes.');
    if(actor!==owner && current.answers.sharedFacility==='Yes' && answers.financeCurrentOutstandingExVat!==undefined && answers.financeCurrentOutstandingExVat!==current.answers.financeCurrentOutstandingExVat)throw Error('Record a facility balance in the finance agreement.');
    const renewed=section==='license' && answers.licenseRenewalDate && current.answers.licenseRenewalDate &&
      answers.licenseRenewalDate>current.answers.licenseRenewalDate && current.answers.submitted==='Yes' && !Object.hasOwn(answers,'submitted');
    answers={...current.answers,...answers};
    if(renewed){answers.submitted='No';answers.submissionDate='';}
    if (section==='insurance' && actor===owner && answers.listing==='Under a group' && answers.groupLimit && answers.groupLimit!==current.answers.groupLimit) {
      if(!answers.group)throw Error('Enter the group reference before saving a group limit.');
      await db.query('INSERT INTO asset_insurance_group_limits(owner_id,reference,amount) VALUES($1,$2,$3) ON CONFLICT(owner_id,reference) DO UPDATE SET amount=EXCLUDED.amount',[owner,answers.group,answers.groupLimit]);
    }
    delete answers.groupLimit;
    await applyLivePaperwork(db,owner,assetId,section,current.answers,answers);
    if (section === 'accounting' && answers.bookDate && bookFields.some(({key}) => (answers[key] ?? '') !== (current.answers[key] ?? ''))) {
      await db.query(`INSERT INTO asset_accounting_value_snapshots(owner_user_id,asset_register_item_id,accounting_book_value,
        book_value_date,accumulated_depreciation,recorded_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
        [owner,assetId,answers.carrying,answers.bookDate,answers.accumulated || null,actor]);
    }
    const {rows} = await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5) RETURNING id::text',[owner,assetId,section,JSON.stringify(answers),actor]);
    await db.query('COMMIT');
    return rows[0].id as string;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
