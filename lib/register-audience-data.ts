import {insuranceGroupScope} from './insurance-group-scope';
import {assetPhotoCategory} from './asset-display-details';
import {coverTerms} from './insurance-cover-terms';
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
import {financeFigureField,paperworkFields,type Answers,type Audience,type PaperworkSection} from './register-paperwork';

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

export async function buildAudienceReport(owner:string,ids:string[],audience:Audience,date:string,scope?:{permissions?:ExternalSharePermissions;includeGroupFigures?:boolean;includeFinanceFigures?:boolean;roleActions?:string[];documentIds?:string[];token:string;actorId?:string;sharedValues?:ReadonlyArray<{assetId?:string;valueExVat?:number|null;replacementPriceExVat?:number|null;sharesReplacementPrice?:boolean;photoUrls?:string[]}>}) {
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
  const historical=date < new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  const includeGroupFigures=!scope || scope.includeGroupFigures===true;
  const fullOwner = audience === 'Owner' && !scope;
  const section = specialistSection[audience];
  const paperwork: Record<PaperworkSection,Map<string,Answers>> = {
    finance:new Map(), accounting:new Map(), insurance:new Map(), license:new Map(),
  };
  const sections = fullOwner ? Object.keys(paperwork) : section ? [section] : [];
  if (sections.length) {
    const revisions = await db.query(`SELECT DISTINCT ON (asset_id,section) asset_id,section,answers
      FROM asset_paperwork_revisions WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND section=ANY($3::text[])
      AND recorded_at < (($4::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY asset_id,section,id DESC`,[owner,ids,sections,date]);
    for (const row of revisions.rows) {
      const {bookDate,carrying,accumulated,carryingVat,accumulatedVat,...answers} = row.answers;
      if (row.section==='accounting' && answers.bookDraft==='Yes' && (!bookDate || bookDate<=date)) {
        answers.provisionalBookStatus='Draft';
        answers.provisionalDate=bookDate;
        answers.provisionalCarryingVat=carryingVat;
        answers.provisionalDepreciationVat=accumulatedVat;
        if (carrying) answers.provisionalCarrying=carrying;
        if (accumulated) answers.provisionalDepreciation=accumulated;
      }
      if (row.section==='insurance' && answers.coverTerms && !includeGroupFigures)
        answers.coverTerms=JSON.stringify(coverTerms(answers.coverTerms).filter(term=>term.scope!=='Group'));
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
      AND created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY asset_register_item_id,effective_date DESC,created_at DESC`,[owner,ids,date]);
    for(const row of disposals.rows) {
      const answers=byAsset.get(row.asset_register_item_id) ?? {};
      byAsset.set(row.asset_register_item_id,{...answers,disposalDate:answers.disposalDate || row.effective_date,proceeds:answers.proceeds || row.amount_ex_vat,proceedsVat:answers.proceeds ? answers.proceedsVat : row.amount_ex_vat != null ? 'Excluding VAT' : ''});
    }
  }
  if (audience==='Financier' || audience==='Accountant' || fullOwner) {
    const acquired = await db.query(`SELECT DISTINCT ON (asset_register_item_id) asset_register_item_id, effective_date::text, amount_ex_vat::text
      FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND event_type IN ('acquired','existing_added')
      AND effective_date <= $3::date AND created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY asset_register_item_id,effective_date DESC,created_at DESC`,[owner,ids,date]);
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
      const answers=section ? paperwork[section].get(id) ?? {} : {};
      const row=audienceRow(asset,role,answers,date,historical && Boolean(section));
      if (historical && section) row['Paperwork recorded by']=date;
      const register=registers.get(asset.registerId || '');
      if(register && registers.size>1)row.Register=register.name;
      if(register && role==='Accountant')Object.assign(row,{'Financial period start':register.start,'Financial year-end':register.end,'Reporting date':date});
      return row;
    });
  }
  const rows = rowsFor(audience);
  if (audience==='Financier' && scope && !historical) {
    const shared = new Map(scope.sharedValues?.map(asset=>[asset.assetId,asset]));
    for (const [i,id] of ids.entries()) {
      const asset=shared.get(id);
      if (asset?.valueExVat!=null) rows[i]['Asset valuation excl. VAT']=asset.valueExVat;
      else for (const key of ['Asset valuation excl. VAT','Valuation date','Indicative loan-to-value %']) delete rows[i][key];
      if (asset?.replacementPriceExVat!=null) rows[i]['Replacement price excl. VAT']=asset.replacementPriceExVat;
      else if (!asset?.sharesReplacementPrice) delete rows[i]['Replacement price excl. VAT'];
      else rows[i]['Replacement price excl. VAT']='Not available';
    }
  }
  // Legacy finance links showed individual figures. New links store an explicit choice.
  if (audience==='Financier' && scope?.includeFinanceFigures===false) {
    const privateLabels = [...paperworkFields.finance.flat().filter(f=>financeFigureField(f.key)).map(f=>f.label),
      'Purchase amount excl. VAT','Indicative loan-to-value %'];
    for (const row of rows) for (const label of privateLabels) delete row[label];
  }
  const topics: ReportTopic[] = [];
  const insuranceRows = fullOwner ? rowsFor('Insurer') : rows;
  const financeRows = fullOwner ? rowsFor('Financier') : rows;
  if (fullOwner) {
    for (const [i,id] of ids.entries()) {
      if (!historical) ownerAssetDetails(rows[i],records.get(id)!);
      else {
        rows[i]['Finance status']=financeRows[i].Status;
        rows[i]['Insurance status']=insuranceRows[i].Status;
        rows[i]['Asset details']='Current register details';
      }
    }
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
  const facilitiesByAsset:Record<string,FacilityBalance[]>={};
  const summary = audience === 'Licence renewal partner' ? licenceSummaryRows(rows,date) : audience === 'Financier' ? [] : audienceSummary(audience,rows,date);
  if ((audience==='Insurer' || fullOwner) && includeGroupFigures) {
    const groups=new Map<string,{scope:string[];row:typeof rows[number]}>();
    insuranceRows.forEach((row,i)=>{
      if (row.Status!=='Insured' || row['How is it listed?']!=='Under a group' || !row['Group reference'] || row['Group reference']==='Not available') return;
      const scope=insuranceGroupScope(ids[i],{group:String(row['Group reference']),insuranceInsurerName:row.Insurer==='Not available'?'':String(row.Insurer),
        insurancePolicyNumber:row.Policy==='Not available'?'':String(row.Policy)});
      if (!groups.has(JSON.stringify(scope))) groups.set(JSON.stringify(scope),{scope,row});
    });
    if (groups.size) {
      const limits=await db.query(`SELECT DISTINCT ON (h.scope) h.scope,h.amount::text FROM insurance_group_limit_history h
        JOIN jsonb_array_elements($2::jsonb) requested ON to_jsonb(h.scope)=requested.value
        WHERE owner_id=$1 AND recorded_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg') ORDER BY h.scope,id DESC`,
        [owner,JSON.stringify(Array.from(groups.values(),g=>g.scope)),date]);
      for(const limit of limits.rows) {
        const group=groups.get(JSON.stringify(limit.scope));
        if (!group || limit.amount==null) continue;
        group.row['Group limit']=limit.amount;
        const name=[group.row['Group reference'],group.row.Insurer,group.row.Policy].filter(v=>v && v!=='Not available').join(' · ');
        summary.push({...(fullOwner ? {Section:'Insurance'} : {}),Metric:'Group limit · '+name,Count:'R '+Number(limit.amount).toLocaleString('en-ZA')});
      }
    }
  }
  if (historical && includeGroupFigures) {
    for (const row of financeRows) if ((audience==='Financier' || fullOwner) && row['Finance type']==='Shared facility') row['Facility balance']='Historical facility balance unavailable';
  }
  if((audience==='Financier' || fullOwner) && includeGroupFigures && !historical) {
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
      if (audience==='Financier') {
        const entry={id:facility.id,name:facility.agreementName,balance:Number(facility.outstandingBalance),date:facility.latestBalanceDate};
        facilities.push(entry);
        for (const link of scoped) (facilitiesByAsset[link.assetId] ??= []).push(entry);
      }
      else summary.push({Section:'Finance',Metric:'Facility · '+facility.agreementName+' · '+(facility.latestBalanceDate || 'Date not available'),Count:'R '+facility.outstandingBalance});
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
  const showFinanceFiles=audience==='Financier' && scope?.roleActions?.includes('viewDocuments');
  if(!scope || selected.size || showFinanceFiles){
    const index=new Map(ids.map((id,i)=>[id,i]));
    for(const doc of await eligibleShareDocuments(owner,ids,audience,historical ? date : undefined)){
      if(scope && !showFinanceFiles && !selected.has(doc.id))continue;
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
  const photoCategories = audience === 'Financier' && scope && !historical
    ? Object.fromEntries(assets.map(asset => [asset.id, assetPhotoCategory(asset)]))
    : undefined;
  return {audience,date,rows,businessName,documents,facilitiesByAsset,photoCategories,summary:audience==='Financier' ? financeSummaryRows(rows,date,facilities,scope?.includeFinanceFigures!==false) : audience==='Insurer' || audience==='Accountant' ? recordSummaryRows(audience,summary,rows) : summary};
}
