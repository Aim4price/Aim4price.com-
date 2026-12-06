import {liabilityOnly} from './asset-insurance-cover';
import {coverTerms,withoutVehicleValues} from './insurance-cover-terms';
import {insuranceGroupScope} from './insurance-group-scope';
import {isNoBase, siteContextKeys} from './asset-site';
import {writeAssetSite} from './asset-site-db';
import {insuranceSchedule, scheduledAmountExVat} from './insurance-schedule';
import {purchaseExVat} from './accounting-paperwork';
import {financeQuestionApplies, ownFinancePledge, pledgePurpose} from './asset-finance-status';
import { licenceApplies } from './licence-share-readiness';
import type { PoolClient } from 'pg';
import { getDb } from './db';
import {applyLivePaperwork,livePaperwork} from './register-paperwork-live';
import {setAssetHistoryActor} from './asset-history-schema';
import { PaperworkValidationError, validateDeregistrationDates, isRetiredPaperworkField, paperworkFields, visibleQuestion, bookFields, validateAnswers, type Answers, type PaperworkSection } from './register-paperwork';

export async function readBookFigures(owner: string, assetId: string, asAt?: string, db: Pick<PoolClient,'query'> = getDb()): Promise<Answers> {
  const {rows} = await db.query(`SELECT amount::text, depreciation::text, day::text, carrying_vat_basis, depreciation_vat_basis FROM (
    SELECT accounting_book_value AS amount, accumulated_depreciation AS depreciation, book_value_date AS day,
      created_at AS recorded, carrying_vat_basis, depreciation_vat_basis FROM asset_accounting_value_snapshots WHERE owner_user_id=$1 AND asset_register_item_id=$2
    UNION ALL
    SELECT carrying_value, accumulated_depreciation, as_at_date, updated_at, NULL, NULL FROM asset_accounting_values
      WHERE owner_user_id=$1 AND asset_register_item_id=$2) figures
    WHERE ($3::date IS NULL OR day <= $3::date) ORDER BY day DESC, recorded DESC LIMIT 1`,[owner,assetId,asAt || null]);
  const row = rows[0];
  return row ? {carrying:row.amount, accumulated:row.depreciation ?? '', bookDate:row.day, carryingVat:row.carrying_vat_basis ?? '', accumulatedVat:row.depreciation_vat_basis ?? ''} : {};
}

export async function bookFiguresOnDate(owner:string, assetId:string, date:string) {
  try {
    if (!date || !validateAnswers('accounting',{bookDate:date}).bookDate) throw Error();
  } catch { throw new PaperworkValidationError('Enter a valid reporting date.'); }
  const figures = await readBookFigures(owner,assetId,date);
  return figures.bookDate === date ? figures : null;
}

export async function readPaperwork(owner: string, assetId: string, section: PaperworkSection, db: Pick<PoolClient,'query'> = getDb()) {
  const {rows} = await db.query('SELECT r.id::text AS version, r.answers FROM asset_paperwork_revisions r WHERE owner_id=$1 AND asset_id=$2 AND section=$3 ORDER BY r.id DESC LIMIT 1',[owner,assetId,section]);
  const saved: Answers = rows[0]?.answers ?? {};
  const live = await livePaperwork(owner,assetId,section,'release' in db ? db as PoolClient : undefined);
  const answers = {...saved,...live};
  for (const key of Object.keys(answers)) {
    if (isRetiredPaperworkField(section,key)) delete answers[key];
  }
  if (section === 'insurance') {
    delete answers.requested;
    Object.assign(answers, insuranceSchedule(saved, live.insuredValueExVat));
  }
  if (section === 'finance' && (answers.securityPurpose || answers.securityAgreement)) {
    answers.securityPurpose = pledgePurpose(answers.securityPurpose, answers.securityAgreement);
    delete answers.securityAgreement;
  }
  if(section==='finance' && !answers.paymentFrequency && answers.financeMonthlyPaymentExVat) answers.paymentFrequency='Monthly';
  if(section==='insurance' && answers.insuranceStatus==='Insured' && answers.group && answers.listing==='Under a group'){
    const group=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',[owner,insuranceGroupScope(assetId,answers)]);
    answers.groupLimit=group.rows[0]?.amount || '';
  }
  if (section === 'accounting') {
    if (saved.acquisitionCost && !live.acquisitionDate && !live.acquisitionCost) answers.acquisitionCost=saved.acquisitionCost;
    if (saved.bookDraft !== 'Yes') Object.assign(answers, await readBookFigures(owner,assetId,undefined,db));
  }
  return {answers,version:String(rows[0]?.version ?? '')};
}

export async function savePaperwork(owner: string, assetId: string, actor: string, section: PaperworkSection, answers: Answers, version: string, lock?: (db:PoolClient)=>Promise<void>, action?: string, expected?: Answers, expectedAssetSite?: string, expectedGroupLimit?: string) {
  const db = await getDb().connect();
  try {
    await db.query('BEGIN');
    const asset = await db.query("SELECT id, to_jsonb(asset_register_items)->>'kind' AS kind FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
    if (!asset.rowCount) throw Error('Asset unavailable.');
    if(lock)await lock(db);
    await setAssetHistoryActor(db,actor,actor,'Paperwork');
    const current = await readPaperwork(owner,assetId,section,db);
    if (current.version !== version || expected && Object.keys(answers).some(key=>(current.answers[key] ?? '')!==expected[key])) throw Error('Another user updated these details. Reopen the section to review their changes.');
    if (section==='finance' && Object.hasOwn(answers,'financeStatus') && (action!=='confirmStatus' || current.answers.financeStatus!=='Unknown' || current.answers.sharedFacility==='Yes'))
      throw Error('The owner must change an existing finance status.');
    if (section==='finance' && action==='agreement' && current.answers.pledged==='Yes' && Object.hasOwn(answers,'pledged') && answers.pledged!=='Yes')
      throw Error('Record the security release using the settlement and release action.');
    if (section === 'finance' && action && Object.keys(answers).some(key =>
        !financeQuestionApplies(key,current.answers.financeStatus,current.answers.sharedFacility==='Yes',{...current.answers,...answers})))
      throw Error('The finance status has changed. Reopen the asset to review its available actions.');
    if (section==='finance' && answers.settled && answers.settled!==current.answers.settled &&
        !financeQuestionApplies('settled',current.answers.financeStatus,current.answers.sharedFacility==='Yes'))
      throw Error('This field does not apply to the current finance status.');
    if(actor!==owner && current.answers.sharedFacility==='Yes' && answers.financeCurrentOutstandingExVat!==undefined && answers.financeCurrentOutstandingExVat!==current.answers.financeCurrentOutstandingExVat)throw Error('Record a facility balance in the finance agreement.');
    const confirmedStatus = (section === 'insurance' || section === 'license') && Object.hasOwn(answers,section+'Status');
    const groupLimitPatch = answers.groupLimit;
    const bookUpdate = section === 'accounting' && bookFields.some(field=>Object.hasOwn(answers,field.key));
    if (section === 'insurance' || section === 'accounting') {
      const next = {...current.answers,...answers};
      // Accept the field used for schedule entry by earlier clients.
      if (section === 'insurance' && answers.insuredValueExVat !== undefined && answers.scheduledAmount === undefined) {
        next.scheduledAmount = answers.insuredValueExVat;
      }
      if (section === 'accounting') {
        const treatment = next.treatment;
        if (['Biological asset','Investment property'].includes(treatment) && treatment !== current.answers.treatment && treatment !== current.answers.specialistTreatment)
          throw Error('This field does not apply to this asset type.');
        if (treatment === 'Other' && !next.customTreatment?.trim() && (current.answers.treatment !== 'Other' || Object.hasOwn(answers,'customTreatment')))
          throw Error('Enter a treatment name.');
        if (treatment !== 'Other') next.customTreatment = '';
        if (current.answers.treatment && treatment !== current.answers.treatment && !Object.hasOwn(answers,'depreciates')) next.depreciates = '';
      }
      if (section === 'accounting' && next.acquisitionGross && (next.vatBasis !== 'Including VAT' ||
          !next.acquisitionCost || Number(purchaseExVat(next.acquisitionGross)) !== Number(next.acquisitionCost))) next.acquisitionGross = '';
      const fields = [...paperworkFields[section].flat(),...(section === 'accounting' ? bookFields : [])];
      for (const field of fields) {
        const ownerNote = section === 'insurance' && field.key === 'insuranceNote';
        if (visibleQuestion(field,next,ownerNote && actor === owner && !action)) continue;
        if (answers[field.key]) throw Error('This field does not apply to the selection: '+field.label+'.');
        // A partner updating an inactive policy cannot replace or clear the owner's note.
        if (ownerNote) {
          next.insuranceNote = current.answers.insuranceNote || '';
          continue;
        }
        const pendingListing=field.insurance==='individual' && next.insuranceStatus==='Insured' && next.listing!=='Under a group' && !liabilityOnly(next);
        if ((section === 'insurance' && !pendingListing) || ['proceeds','proceedsVat','disposalDate','disposalReference'].includes(field.key)) next[field.key] = '';
      }
      if (section === 'insurance') {
        const names=new Set((next.cover || '').split('\n'));
        let terms=coverTerms(next.coverTerms);
        if (Object.hasOwn(answers,'coverTerms') && action) {
          const restricted=coverTerms(current.answers.coverTerms).filter(term=>term.scope==='Group');
          if (terms.some(term=>term.scope==='Group' || restricted.some(existing=>existing.cover===term.cover)))
            throw Error('Group limits are managed by the owner.');
          terms=[...terms,...restricted];
        }
        terms=terms.filter(term=>names.has(term.cover));
        if (next.agriculturalMotorLevel==='Third party only' && (Object.hasOwn(answers,'agriculturalMotorLevel') || Object.hasOwn(answers,'coverTerms'))) {
          terms=terms.map(term=>{
            if (term.cover!=='Agricultural motor' || (action && term.scope==='Group')) return term;
            return withoutVehicleValues(term);
          }).filter(term=>Object.keys(term).length>1);
        }
        next.coverTerms=terms.length ? JSON.stringify(terms) : '';
        if (Object.hasOwn(answers,'usualLocation') && isNoBase(next.usualLocation) && next.usualLocation !== current.answers.usualLocation && current.answers.siteAllowsNoBase === 'no')
          throw Error('This field does not apply to a fixed site.');
        if (expectedAssetSite !== undefined) {
          if (actor !== owner || action || !Object.hasOwn(answers,'usualLocation') || !next.usualLocation || next.insuranceStatus !== 'Insured')
            throw Error('This field does not apply to the current insurance record.');
          await writeAssetSite(db,owner,assetId,expectedAssetSite,next.usualLocation);
        }
        if (next.scheduledAmount && !next.vatBasis) next.vatBasis = 'Excluding VAT';
        next.insuredValueExVat = scheduledAmountExVat(next.scheduledAmount, next.vatBasis);
      }
      if (section === 'insurance' && !current.version && Object.keys(current.answers).some(key =>
        key !== 'coverProfile' && current.answers[key] && next[key] === '')) {
        const {coverProfile, groupLimit, ...history} = current.answers;
        for (const key of siteContextKeys) delete history[key];
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(history),actor]);
      }
      answers = next;
    }
    if (section === 'license') {
      const next = {...current.answers, ...answers};
      if (asset.rows[0].kind && !licenceApplies(asset.rows[0].kind) && next.licenseStatus !== 'Not applicable')
        throw Error('This field does not apply to the current licence status.');
      for (const field of paperworkFields.license.flat()) {
        if (visibleQuestion(field,next,actor === owner && !action)) continue;
        if (answers[field.key] && answers[field.key] !== current.answers[field.key])
          throw Error('This field does not apply to the current licence status.');
        // Keep the registration identifier and the owner’s note across status changes.
        if (field.key === 'licenseNote') next.licenseNote = current.answers.licenseNote || '';
        else if (field.key !== 'licenseRegistrationNumber') next[field.key] = '';
      }
      validateDeregistrationDates(next, answers);
      if (!current.version && current.answers.licenseStatus && next.licenseStatus !== current.answers.licenseStatus &&
          Object.entries(current.answers).some(([key,value]) => key !== 'licenseStatus' && value)) {
        await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5)',
          [owner,assetId,section,JSON.stringify(current.answers),actor]);
      }
      answers = next;
    } else if (section === 'finance') {
      const next = {...current.answers,...answers};
      if (answers.securityPurpose === ownFinancePledge && !['Financed', 'Paid off'].includes(next.financeStatus)) {
        throw new PaperworkValidationError('Choose a pledge that applies to the current finance status.');
      }
      if (answers.paymentFrequency!==undefined) {
        if (!current.answers.paymentFrequency && next.paymentFrequency==='Monthly' && !next.financeMonthlyPaymentExVat)
          next.financeMonthlyPaymentExVat=current.answers.scheduledInstalment || '';
        if (next.paymentFrequency && next.paymentFrequency!=='Monthly') next.financeMonthlyPaymentExVat='';
        else if (next.paymentFrequency==='Monthly') next.scheduledInstalment='';
        if (next.paymentFrequency!=='Other') next.paymentFrequencyOther='';
      }
      for (const key of ['scheduledInstalment','financeMonthlyPaymentExVat','paymentFrequencyOther']) {
        const field=paperworkFields.finance.flat().find(field=>field.key===key)!;
        if (answers[key] && !visibleQuestion(field,next)) throw Error('This field does not apply to the payment schedule.');
      }
      if ((answers.agreementStart || answers.agreementEnd) && next.agreementStart && next.agreementEnd && next.agreementEnd<next.agreementStart)
        throw Error('Agreement end must be on or after the start date.');
      const renewedPledge = answers.pledged==='Yes' && current.answers.pledged!=='Yes';
      if (renewedPledge) next.released='';
      for (const field of paperworkFields.finance.flat()) {
        if (!field.key.startsWith('security')) continue;
        if (next.pledged!=='Yes' || !visibleQuestion(field,next)) {
          if (answers[field.key]) throw Error('This field does not apply to the current pledge.');
          next[field.key]='';
        } else if (renewedPledge && !Object.hasOwn(answers,field.key)) next[field.key]='';
      }
      if (next.sharedFacility!=='Yes' && (next.pledged!=='Yes' || renewedPledge) && !Object.hasOwn(answers,'facility')) next.facility='';
      answers=next;
    }
    if (section==='insurance' && groupLimitPatch !== undefined && actor===owner && answers.insuranceStatus==='Insured' && answers.listing==='Under a group') {
      if (groupLimitPatch && !answers.group) throw Error('Enter the group reference before saving a group limit.');
      const scope = insuranceGroupScope(assetId,answers);
      // Several assets can edit one policy limit. Lock the shared scope, then
      // compare against the amount shown when the owner opened the form.
      if (answers.group) {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[owner,JSON.stringify(scope)]);
        if (expectedGroupLimit!==undefined) {
          const latest=await db.query('SELECT amount::text FROM insurance_group_limit_history WHERE owner_id=$1 AND scope=$2::text[] ORDER BY id DESC LIMIT 1',[owner,scope]);
          const amount=latest.rows[0]?.amount ?? '';
          if ((amount==='')!==(expectedGroupLimit==='') || Number(amount)!==Number(expectedGroupLimit))
            throw Error('Another user updated this group limit. Reopen to review the saved amount.');
        }
      }
      if (answers.group && (groupLimitPatch !== current.answers.groupLimit || JSON.stringify(scope)!==JSON.stringify(insuranceGroupScope(assetId,current.answers)))) {
        await db.query('INSERT INTO insurance_group_limit_history(owner_id,scope,amount) VALUES($1,$2,$3)',[owner,scope,groupLimitPatch || null]);
      }
    }
    delete answers.groupLimit;
    for (const key of siteContextKeys) delete answers[key];
    delete answers.coverProfile;
    delete answers.specialistTreatment;
    await applyLivePaperwork(db,owner,assetId,section,current.answers,answers,confirmedStatus);
    if (bookUpdate) answers.bookDraft=(answers.bookDate && answers.carrying) ? 'No' : 'Yes';
    if (bookUpdate && answers.bookDraft==='No' && (current.answers.bookDraft==='Yes' || bookFields.some(({key}) => (answers[key] ?? '') !== (current.answers[key] ?? '')))) {
      await db.query(`INSERT INTO asset_accounting_value_snapshots(owner_user_id,asset_register_item_id,accounting_book_value,
        book_value_date,accumulated_depreciation,recorded_by_user_id,carrying_vat_basis,depreciation_vat_basis) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [owner,assetId,answers.carrying,answers.bookDate,visibleQuestion(bookFields[2],answers) ? answers.accumulated || null : null,actor,answers.carryingVat || null,
          visibleQuestion(bookFields[2],answers) && answers.accumulated ? answers.accumulatedVat || null : null]);
    }
    const {rows} = await db.query('INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES($1,$2,$3,$4,$5) RETURNING id::text',[owner,assetId,section,JSON.stringify(answers),actor]);
    await db.query('COMMIT');
    return rows[0].id as string;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
