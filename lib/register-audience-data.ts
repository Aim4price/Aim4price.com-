import {financialPeriod} from './register-financial-period';
import {ensureAssetRegisterTables} from './asset-registers';
import {recordSummaryRows} from './partner-summary';
import {financeSummaryRows,type FacilityBalance} from './finance-summary';
import { getAssetRegisterItemsByRefs } from './asset-register-db';
import {dealerValuationExtras} from './dealer-asset-details';
import {dealerServiceFacts,attachUpcomingMaintenanceAlertsToAssets} from './asset-maintenance';
import {attachOpenIssueNoteStatusToAssets} from './asset-issue-notes';
import type {ExternalSharePermissions} from './external-share-permissions';
import {eligibleShareDocuments} from './register-share-documents';
import {listFinanceAgreements} from './accounting-collaboration';
import { licenceSummaryRows } from './licence-summary';
import { getDb } from './db';
import { audienceRow, audienceSummary, specialistSection } from './register-audience-report';
import {ownerAssetDetails, ownerOverview} from './register-owner-report';
import type {ReportTopic} from './register-audience-report';
import type { Answers, Audience, PaperworkSection } from './register-paperwork';

export async function accountingDisposals(owner:string,registerIds:string[],date:string) {
  await ensureAssetRegisterTables();
  const registers=await getDb().query('SELECT id,financial_year_end FROM asset_registers WHERE user_id=$1 AND id=ANY($2::uuid[])',[owner,registerIds]);
  const periods=registers.rows.map(row=>({id:row.id,start:financialPeriod(date,row.financial_year_end).start}));
  const result=await getDb().query(`SELECT DISTINCT e.asset_register_item_id AS id
    FROM asset_lifecycle_events e JOIN asset_register_items a ON a.id=e.asset_register_item_id AND a.user_id=e.owner_user_id
    JOIN jsonb_to_recordset($2::jsonb) AS p(id uuid,start date) ON p.id=e.register_id
    WHERE e.owner_user_id=$1 AND a.lifecycle_state='disposed'
    AND e.event_type='disposed' AND e.effective_date BETWEEN p.start AND $3::date`,[owner,JSON.stringify(periods),date]);
  return getAssetRegisterItemsByRefs(result.rows.map(row=>({userId:owner,assetId:row.id})));
}

export async function buildAudienceReport(owner:string,ids:string[],audience:Audience,date:string,scope?:{permissions?:ExternalSharePermissions;includeGroupFigures?:boolean;documentIds?:string[];token:string;actorId?:string;sharedValues?:ReadonlyArray<{assetId?:string;valueExVat?:number|null;replacementPriceExVat?:number|null;photoUrls?:string[]}>}) {
  const db = getDb();
  const assets = await getAssetRegisterItemsByRefs(ids.map(assetId => ({userId:owner,assetId})),Boolean(scope) || audience!=='Accountant');
  if (assets.length !== ids.length) throw Error('Asset selection changed.');
  const registerIds=[...new Set(assets.flatMap(a=>a.registerId ? [a.registerId] : []))];
  const registers = new Map<string,{name:string;start:string;end:string}>();
  if(registerIds.length) {
    await ensureAssetRegisterTables();
    const result=await db.query('SELECT id,business_name,financial_year_end FROM asset_registers WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY business_name,id',[owner,registerIds]);
    for(const r of result.rows)registers.set(r.id,{name:r.business_name,...financialPeriod(date,r.financial_year_end)});
  }
  const businessName=[...new Set(Array.from(registers.values(),r=>r.name))].join(' · ');
  const fullOwner = audience === 'Owner' && !scope;
  const section = specialistSection[audience];
  const paperwork: Record<PaperworkSection,Map<string,Answers>> = {
    finance:new Map(), accounting:new Map(), insurance:new Map(), license:new Map(),
  };
  const sections = fullOwner ? Object.keys(paperwork) : section ? [section] : [];
  if (sections.length) {
    const revisions = await db.query(`SELECT DISTINCT ON (asset_id,section) asset_id,section,answers
      FROM asset_paperwork_revisions WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND section=ANY($3::text[])
      ORDER BY asset_id,section,id DESC`,[owner,ids,sections]);
    for (const row of revisions.rows) {
      const {bookDate,carrying,accumulated,carryingVat,accumulatedVat,...answers} = row.answers;
      paperwork[row.section as PaperworkSection].set(row.asset_id,answers);
    }
  }
  if (audience === 'Accountant' || fullOwner) {
    const byAsset = paperwork.accounting;
    const figures = await db.query(`SELECT DISTINCT ON (asset_id) asset_id, amount::text, depreciation::text, day::text, carrying_vat_basis, depreciation_vat_basis FROM (
      SELECT asset_register_item_id AS asset_id, accounting_book_value AS amount, accumulated_depreciation AS depreciation,
        book_value_date AS day, created_at AS recorded, carrying_vat_basis, depreciation_vat_basis FROM asset_accounting_value_snapshots
        WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND book_value_date <= $3::date
      UNION ALL SELECT asset_register_item_id,carrying_value,accumulated_depreciation,as_at_date,updated_at,NULL,NULL FROM asset_accounting_values
        WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND as_at_date <= $3::date) f
      ORDER BY asset_id,day DESC,recorded DESC`,[owner,ids,date]);
    for (const row of figures.rows) byAsset.set(row.asset_id,{...byAsset.get(row.asset_id),carrying:row.amount,accumulated:row.depreciation,bookDate:row.day,carryingVat:row.carrying_vat_basis || '',accumulatedVat:row.depreciation_vat_basis || ''});
    const disposals=await db.query(`SELECT DISTINCT ON (asset_register_item_id) asset_register_item_id, effective_date::text, amount_ex_vat::text
      FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND event_type='disposed' AND effective_date <= $3::date
      ORDER BY asset_register_item_id,effective_date DESC,created_at DESC`,[owner,ids,date]);
    for(const row of disposals.rows) {
      const answers=byAsset.get(row.asset_register_item_id) ?? {};
      byAsset.set(row.asset_register_item_id,{...answers,disposalDate:answers.disposalDate || row.effective_date,proceeds:answers.proceeds || row.amount_ex_vat,proceedsVat:answers.proceeds ? answers.proceedsVat : row.amount_ex_vat != null ? 'Excluding VAT' : ''});
    }
  }
  if (audience==='Financier' || audience==='Accountant' || fullOwner) {
    const acquired = await db.query(`SELECT DISTINCT ON (asset_register_item_id) asset_register_item_id, effective_date::text, amount_ex_vat::text
      FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND event_type IN ('acquired','existing_added')
      ORDER BY asset_register_item_id,created_at DESC`,[owner,ids]);
    for (const row of acquired.rows) {
      for (const data of [paperwork.accounting, paperwork.finance]) {
        data.set(row.asset_register_item_id,{...data.get(row.asset_register_item_id), acquisitionDate:row.effective_date,acquisitionCost:row.amount_ex_vat});
      }
    }
  }
  const records = new Map(assets.map(asset => [asset.id,asset]));
  function rowsFor(role: Audience) {
    const section = specialistSection[role];
    return ids.map(id => {
      const asset=records.get(id)!;
      const row=audienceRow(asset,role,section ? paperwork[section].get(id) ?? {} : {},date);
      const register=registers.get(asset.registerId || '');
      if(register && registers.size>1)row.Register=register.name;
      if(register && role==='Accountant')Object.assign(row,{'Financial period start':register.start,'Financial year-end':register.end,'Reporting date':date});
      return row;
    });
  }
  const rows = rowsFor(audience);
  const topics: ReportTopic[] = [];
  const insuranceRows = fullOwner ? rowsFor('Insurer') : rows;
  const financeRows = fullOwner ? rowsFor('Financier') : rows;
  if (fullOwner) {
    for (const [i,id] of ids.entries()) ownerAssetDetails(rows[i],records.get(id)!);
    const licenceRows = rowsFor('Licence renewal partner');
    for (const [i,row] of licenceRows.entries()) rows[i]['Licence status'] = row.Status;
    topics.push({name:'Finance',rows:financeRows}, {name:'Accounting',rows:rowsFor('Accountant')},
      {name:'Insurance',rows:insuranceRows}, {name:'Licensing',rows:licenceRows});
  }
  const index=new Map(ids.map((id,i)=>[id,i]));
  if(audience==='Dealer') {
    const permitted=new Map(scope?.sharedValues?.filter(a=>a.valueExVat!=null || a.replacementPriceExVat!=null).map(a=>[a.assetId,a]));
    const valued=assets.filter(asset=>!scope || permitted.has(asset.id));
    const runs=valued.flatMap(a=>a.valuationRunId ? [a.valuationRunId] : []);
    const payloads=new Map();
    if(runs.length){
      const result=await db.query('SELECT id,valuation_payload FROM valuation_runs WHERE user_id=$1 AND id=ANY($2::bigint[])',[owner,runs]);
      for(const run of result.rows)payloads.set(Number(run.id),run.valuation_payload);
    }
    for(const asset of valued)Object.assign(rows[index.get(asset.id)!],dealerValuationExtras(asset,payloads.get(asset.valuationRunId),!scope || permitted.get(asset.id)?.valueExVat!=null,!scope || permitted.get(asset.id)?.replacementPriceExVat!=null));
    if(!scope || scope.permissions?.maintenanceReports) {
      for(const [id,details] of await dealerServiceFacts(owner,assets))Object.assign(rows[index.get(id)!],details);
    }
  }
  if(audience==='Dealer' || audience==='Owner'){
    if(!scope || scope.permissions?.maintenanceReports || scope.permissions?.addMaintenance){
      for(const asset of await attachUpcomingMaintenanceAlertsToAssets(owner,assets)){
        const row=rows[index.get(asset.id)!];row['Maintenance due']=asset.maintenanceAlerts.length;
        if(asset.maintenanceAlerts.length)row['Maintenance records']=asset.maintenanceAlerts.map(m=>[m.heading,m.dueDate,m.computedStatusLabel].filter(Boolean).join(' · ')).join('; ');
      }
    }
    if(!scope || scope.permissions?.loggedProblems){
      for(const asset of await attachOpenIssueNoteStatusToAssets(assets)){
        const row=rows[index.get(asset.id)!];row['Unresolved problems']=asset.issueNoteStatuses.length;
        if(asset.issueNoteStatuses.length)row['Problem records']=asset.issueNoteStatuses.map(issue=>issue.summary).join('; ');
      }
    }
  }
  if(scope && (audience==='Owner' || audience==='Dealer')) {
    const visible=new Map(scope.sharedValues?.map(asset=>[asset.assetId,asset]));
    for(const [id,i] of index) {
      const asset=visible.get(id);
      if(asset?.valueExVat==null) {
        delete rows[i]['Current value excl. VAT'];
        delete rows[i]['Current value incl. VAT'];
      }
      if(asset?.replacementPriceExVat==null)delete rows[i]['Replacement value excl. VAT'];
    }
  }
  const facilities:FacilityBalance[]=[];
  const summary = audience === 'Licence renewal partner' ? licenceSummaryRows(rows,date) : audience === 'Financier' ? [] : audienceSummary(audience,rows,date);
  const includeGroupFigures=!scope || scope.includeGroupFigures===true;
  if((audience==='Insurer' || fullOwner) && includeGroupFigures) {
    const references=[...new Set(insuranceRows.flatMap(row=>row.Status==='Insured' && row['How is it listed?']==='Under a group' && row['Group reference'] && row['Group reference']!=='Not recorded' ? [row['Group reference']] : []))];
    if(references.length) {
      const limits=await db.query('SELECT reference,amount::text FROM asset_insurance_group_limits WHERE owner_id=$1 AND reference=ANY($2::text[])',[owner,references]);
      for(const g of limits.rows){
        const row=insuranceRows.find(r=>r['Group reference']===g.reference);
        if(row)row['Group limit']=g.amount;
        summary.push({...(fullOwner ? {Section:'Insurance'} : {}),Metric:'Group limit · '+g.reference,Count:'R '+g.amount});
      }
    }
  }
  if((audience==='Financier' || fullOwner) && includeGroupFigures) {
    for(const facility of await listFinanceAgreements(owner)){
      if (facility.agreementStatus !== 'active') continue;
      const scoped=facility.links.filter(link=>{
        const i=index.get(link.assetId);
        if (i===undefined) return false;
        const row=financeRows[i];
        return link.linkRole === 'collateral_only' ? row['Pledged as security?']==='Yes' :
          row.Status === 'Financed' && row['Finance type']!=='Asset-specific finance';
      });
      if(!scoped.length || facility.outstandingBalance===null)continue;
      const row=financeRows[index.get(scoped[0].assetId)!];
      row['Facility · '+facility.agreementName]=facility.outstandingBalance;
      if (facility.latestBalanceDate) row['Facility balance date · '+facility.agreementName]=facility.latestBalanceDate;
      if (audience==='Financier') facilities.push({name:facility.agreementName,balance:Number(facility.outstandingBalance),date:facility.latestBalanceDate});
      else summary.push({Section:'Finance',Metric:'Facility · '+facility.agreementName+' · '+(facility.latestBalanceDate || 'Date not recorded'),Count:'R '+facility.outstandingBalance});
    }
  }
  if(audience==='Accountant' || fullOwner){
    for(const register of registers.values())summary.push({Section:'Accounting',Metric:'Reporting period · '+register.name,
      Count:register.start+' – '+date});
  }
  const documents:Array<{assetIndex:number;assetId:string;id:string;title:string}>=[];
  const selected=new Set(scope?.documentIds);
  if(scope?.actorId) {
    const own=await db.query('SELECT document_id FROM asset_share_uploaded_documents WHERE token=$1 AND actor_id=$2 AND asset_id=ANY($3::uuid[])',[scope.token,scope.actorId,ids]);
    for(const item of own.rows)selected.add(item.document_id);
  }
  if(!scope || selected.size){
    const index=new Map(ids.map((id,i)=>[id,i]));
    for(const doc of await eligibleShareDocuments(owner,ids,audience)){
      if(scope && !selected.has(doc.id))continue;
      const assetIndex=index.get(doc.assetId)!;
      const row=rows[assetIndex];
      if(scope)documents.push({assetIndex,assetId:doc.assetId,id:doc.id,title:doc.title});
      row.Documents=row.Documents ? row.Documents+', '+doc.title : doc.title;
    }
  }
  if(audience==='Owner'){
    const photos=new Set(scope ? scope.sharedValues?.filter(a=>a.photoUrls?.length).map(a=>a.assetId) : assets.filter(a=>a.photos?.length).map(a=>a.id));
    summary.push({Section:'Supporting',Metric:'Assets with photos',Count:ids.filter(id=>photos.has(id)).length},
      {Section:'Supporting',Metric:scope ? 'Assets with shared documents' : 'Assets with documents',Count:rows.filter(r=>r.Documents).length});
  }
  if (fullOwner) {
    const overview = ownerOverview(rows,topics,date);
    const roleByTopic = {Finance:'Financier', Accounting:'Accountant', Insurance:'Insurer', Licensing:'Licence renewal partner'} as const;
    const topicMetrics = topics.flatMap(topic =>
      audienceSummary(roleByTopic[topic.name],topic.rows,date).map(row=>({...row,Section:topic.name})));
    return {audience,date,rows,businessName,documents,topics,summary:[...overview,...topicMetrics,...summary.filter(row=>row.Section!=='Values')]};
  }
  return {audience,date,rows,businessName,documents,summary:audience==='Financier' ? financeSummaryRows(rows,date,facilities) : audience==='Insurer' || audience==='Accountant' ? recordSummaryRows(audience,summary,rows) : summary};
}
