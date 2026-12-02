import {financeQuestionApplies} from './asset-finance-status';
import { currentLicenceAnswers } from './register-paperwork';
import { licenceApplies } from './licence-share-readiness';
import type { PoolClient } from 'pg';
import { getDb } from './db';
import {applyLivePaperwork,livePaperwork} from './register-paperwork-live';
import {setAssetHistoryActor} from './asset-history-schema';
import { paperworkFields, visibleQuestion, bookFields, type Answers, type PaperworkSection } from './register-paperwork';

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
  const saved: Answers = rows[0]?.answers ?? {};
  const live = await livePaperwork(owner,assetId,section,'release' in db ? db as PoolClient : undefined);
  const answers = section === 'license' ? currentLicenceAnswers(saved,live) : {...saved,...live};
  if (section === 'insurance') delete answers.requested;
  if(section==='insurance' && answers.insuranceStatus==='Insured' && answers.group && answers.listing==='Under a group'){
    const group=await db.query('SELECT amount::text FROM asset_insurance_group_limits WHERE owner_id=$1 AND reference=$2',[owner,answers.group]);
    answers.groupLimit=group.rows[0]?.amount || '';
  }
  if (section === 'accounting') Object.assign(answers, await readBookFigures(owner,assetId,undefined,db));
  return {answers,version:String(rows[0]?.id ?? '')};
}

export async function savePaperwork(owner: string, assetId: string, actor: string, section: PaperworkSection, answers: Answers, version: string, lock?: (db:PoolClient)=>Promise<void>, action?: string) {
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    const asset = await db.query("SELECT id, to_jsonb(asset_register_items)->>'kind' AS kind FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
    if (!asset.rowCount) throw Error('Asset unavailable.');
    if(lock)await lock(db);
    await setAssetHistoryActor(db,actor,actor,'Paperwork');
    const current = await readPaperwork(owner,assetId,section,db);
    if (current.version !== version) throw Error('Another user updated these details. Reopen the section to review their changes.');
    if (section === 'license' && action === 'renew' && !['Licensed','Expired'].includes(current.answers.licenseStatus))
      throw Error('Renewals apply only to licensed or expired discs.');
    if (section === 'finance' && action && Object.keys(answers).some(key =>
        !financeQuestionApplies(key,current.answers.financeStatus,current.answers.sharedFacility==='Yes',{...current.answers,...answers})))
      throw Error('The finance status has changed. Reopen the asset to review its available actions.');
    if(actor!==owner && current.answers.sharedFacility==='Yes' && answers.financeCurrentOutstandingExVat!==undefined && answers.financeCurrentOutstandingExVat!==current.answers.financeCurrentOutstandingExVat)throw Error('Record a facility balance in the finance agreement.');
    const groupLimitPatch = answers.groupLimit;
    const bookUpdate = section === 'accounting' && bookFields.some(field=>Object.hasOwn(answers,field.key));
    if (section === 'insurance' || section === 'accounting') {
      const next = {...current.answers,...answers};
      const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
      for (const field of fields) {
        if (visibleQuestion(field,next)) continue;
        if (answers[field.key]) throw Error('This field does not apply to the selection: '+field.label+'.');
        if (section === 'insurance' || ['proceeds','disposalDate','disposalReference'].includes(field.key)) next[field.key] = '';
      }
      if (section === 'insurance' && !current.version && Object.keys(current.answers).some(key =>
        key !== 'coverProfile' && current.answers[key] && next[key] === '')) {
        const {coverProfile, groupLimit, ...history} = current.answers;
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(history),actor]);
      }
      answers = next;
    }
    const renewed=section==='license' && answers.licenseRenewalDate && current.answers.licenseRenewalDate &&
      answers.licenseRenewalDate>current.answers.licenseRenewalDate && current.answers.submitted==='Yes' && !Object.hasOwn(answers,'submitted');
    if (section === 'license') {
      const next = {...current.answers, ...answers};
      if (asset.rows[0].kind && !licenceApplies(asset.rows[0].kind) && next.licenseStatus !== 'Not applicable')
        throw Error('This field does not apply to the current licence status.');
      for (const field of paperworkFields.license.flat()) {
        if (visibleQuestion(field,next)) continue;
        if (answers[field.key] && answers[field.key] !== current.answers[field.key])
          throw Error('This field does not apply to the current licence status.');
        // Retain the asset identifier when its licence status changes.
        if (field.key !== 'licenseRegistrationNumber') next[field.key] = '';
      }
      if (!current.version && current.answers.licenseStatus && next.licenseStatus !== current.answers.licenseStatus &&
          Object.entries(current.answers).some(([key,value]) => key !== 'licenseStatus' && value)) {
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(current.answers),actor]);
      }
      answers = next;
    } else if (section === 'finance') {
      answers={...current.answers,...answers};
    }
    if(renewed){answers.submitted='No';answers.submissionDate='';answers.renewalNote='';}
    if (section==='insurance' && actor===owner && answers.insuranceStatus==='Insured' && answers.listing==='Under a group' && groupLimitPatch && (groupLimitPatch!==current.answers.groupLimit || answers.group!==current.answers.group)) {
      if(!answers.group)throw Error('Enter the group reference before saving a group limit.');
      await db.query('INSERT INTO asset_insurance_group_limits(owner_id,reference,amount) VALUES($1,$2,$3) ON CONFLICT(owner_id,reference) DO UPDATE SET amount=EXCLUDED.amount',[owner,answers.group,answers.groupLimit]);
    }
    if (section==='insurance' && actor===owner && groupLimitPatch==='' && answers.group && answers.group===current.answers.group &&
        current.answers.groupLimit && answers.insuranceStatus==='Insured' && answers.listing==='Under a group') {
      await db.query('DELETE FROM asset_insurance_group_limits WHERE owner_id=$1 AND reference=$2',[owner,answers.group]);
    }
    delete answers.groupLimit;
    delete answers.coverProfile;
    await applyLivePaperwork(db,owner,assetId,section,current.answers,answers);
    if (bookUpdate && answers.bookDate && bookFields.some(({key}) => (answers[key] ?? '') !== (current.answers[key] ?? ''))) {
      await db.query(`INSERT INTO asset_accounting_value_snapshots(owner_user_id,asset_register_item_id,accounting_book_value,
        book_value_date,accumulated_depreciation,recorded_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
        [owner,assetId,answers.carrying,answers.bookDate,visibleQuestion(bookFields[2],answers) ? answers.accumulated || null : null,actor]);
    }
    const {rows} = await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5) RETURNING id::text',[owner,assetId,section,JSON.stringify(answers),actor]);
    await db.query('COMMIT');
    return rows[0].id as string;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
