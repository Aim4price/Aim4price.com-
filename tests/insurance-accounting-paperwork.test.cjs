const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {insuranceCoverOptions,insuranceCoverProfile,toggleCover}=load('lib/asset-insurance-cover.ts');
const {visibleQuestion,paperworkFields,bookFields,validateAnswers,actionFields}=load('lib/register-paperwork.ts');
const {audienceRow,audienceSummary}=load('lib/register-audience-report.ts');
const {recordSummaryRows,partnerSummary}=load('lib/partner-summary.ts');
const {audienceSheet}=load('lib/register-audience-export.ts',{'./report-pdf':{}});
const tractor={kind:'tractor',title:'Farm tractor',specsJson:{insurance_status:'no',insurancePolicyNumber:'OLD-123'},insuredValueExVat:480000};

const {straightLineEstimate,usesStraightLine}=load('lib/straight-line-estimate.ts');
test('straight-line estimates use completed service years and actual days through the reporting date',()=>{
  const asset={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',acquisitionCost:'110000',residual:'10000',residualVat:'No VAT',
    life:'5',start:'2024-01-01',vatBasis:'No VAT'};
  const estimate=(date,changes={})=>straightLineEstimate({...asset,...changes},date);
  assert.deepEqual(estimate('2024-12-31'),{carrying:'90000.00',accumulated:'20000.00',basis:'No VAT'});
  assert.equal(estimate('2024-06-30').accumulated,'9945.36');
  assert.equal(estimate('2023-12-01').accumulated,'0.00');
  assert.equal(estimate('2032-08-01').carrying,'10000.00');
  assert.equal(estimate('2025-02-28',{start:'2024-02-29'}).accumulated,'20000.00');
  assert.equal(estimate('2024-12-31',{life:'2.5'}).accumulated,'40000.00');
  assert.equal(estimate('2024-12-31',{residual:'11500',residualVat:'Including VAT',vatBasis:'Including VAT'}).carrying,'90000.00');
  assert.equal(estimate('2029-01-01',{residual:'0',residualVat:''}).carrying,'0.00');
  assert.equal(estimate('2024-12-31',{residual:'120000'}).accumulated,'0.00');
  assert.match(estimate('2024-12-31',{residual:''}).message,/residual value/);
  assert.match(estimate('2024-12-31',{residualVat:'Unknown'}).message,/VAT basis/);
  assert.match(estimate('2024-12-31',{life:'0',start:''}).message,/start date, useful life/);
  assert.match(estimate('2024-12-31',{disposition:'Disposed',disposalDate:'2024-07-01'}).message,/disposed/);
  assert.match(estimate('2023-01-01',{acquisitionDate:'2023-12-01'}).message,/acquisition/);
  assert.equal(usesStraightLine(asset),true);
  for (const changes of [{method:'Units of production'},{depreciates:'No'},{treatment:'Inventory'}]) assert.equal(usesStraightLine({...asset,...changes}),false);
});

test('cover follows the actual type and subtype, including legacy catalogue keys',()=>{
  for(const [kind,specs,cover] of [
    ['tractor',{},'Agricultural motor'],['vehicle',{},'Third party only'],['equipment',{basic_family_label:'Centre pivot'},'Irrigation equipment'],
    ['boat',{},'Hull & equipment'],['tools',{},'Tools & equipment'],['property',{property_asset_subtype:'land'},'Landowner liability'],
    ['property',{propertyAssetSubtype:'building_structure'},'Buildings'],['property',{property_asset_subtype:'solar_installation'},'Solar & power equipment'],
    ['stock',{stock_asset_subtype:'livestock'},'Livestock mortality'],['stock',{stockAssetSubtype:'produce'},'Stored produce'],
    ['manual',{general_asset_category:'portable_electronics'},'Portable all risks'],['manual',{generalAssetCategory:'computers_it'},'Electronic equipment'],
    ['other',{},'Accidental damage']]) {
    assert.ok(insuranceCoverOptions(insuranceCoverProfile({kind,specsJson:specs})).includes(cover),kind+' '+cover);
  }
  for (const [equipmentFamilyKey,equipmentFamilyLabel,specsJson,expected] of [
    ['tractors','Tractors',{},'tractor'],['','Tractors',{},'tractor'],['','',{basic_family_key:'compact_tractor'},'tractor'],
    ['mounted_tractor_forage_harvester','Mounted Forage Harvester',{},'equipment'],
    ['centre_pivot_irrigators','Centre Pivot Irrigators',{},'irrigation'],['bakkies_ldvs','Bakkies / LDVs',{},'vehicle'],
    ['heavy_haul_truck','Heavy-haul truck',{sector_key:'motor'},'vehicle'],
  ]) {
    assert.equal(insuranceCoverProfile({kind:'equipment',equipmentFamilyKey,equipmentFamilyLabel,specsJson}),expected);
  }
  assert.deepEqual(toggleCover(['Comprehensive motor','Accessories'],'Third party only'),['Accessories','Third party only']);
  assert.deepEqual(toggleCover(['Livestock theft'],'Livestock mortality'),['Livestock theft','Livestock mortality']);
});

test('agricultural motor keeps its section, cover level and per-cover limit basis independent',()=>{
  const {tractorScheduleOptions,liabilityOnly}=load('lib/asset-insurance-cover.ts');
  const {replaceCoverTerm,coverTerms}=load('lib/insurance-cover-terms.ts');
  const field=paperworkFields.insurance.flat().find(f=>f.key==='agriculturalMotorLevel');
  const answers={insuranceStatus:'Insured',cover:'Agricultural motor',listing:'Individually'};
  assert.ok(visibleQuestion(field,answers));
  assert.ok(!visibleQuestion(field,{...answers,insuranceStatus:'Not insured'}));
  assert.ok(!visibleQuestion(field,{...answers,cover:'Machinery damage'}));
  assert.ok(actionFields('insurance','cover').includes(field.key));
  assert.deepEqual(validateAnswers('insurance',{[field.key]:'Comprehensive'}),{[field.key]:'Comprehensive'});
  assert.throws(()=>validateAnswers('insurance',{[field.key]:'First loss'}));
  assert.ok(!tractorScheduleOptions('').includes('Third party only'));
  assert.ok(tractorScheduleOptions('Third party only').includes('Third party only'));
  assert.equal(liabilityOnly({...answers,agriculturalMotorLevel:'Third party only'}),true);
  assert.equal(liabilityOnly({...answers,cover:'Agricultural motor\nMachinery damage',agriculturalMotorLevel:'Third party only'}),false);
  const other={cover:'Theft',scope:'Group',limit:'200000'};
  const agricultural={cover:'Agricultural motor',limit:'0',excess:'1000'};
  const raw=replaceCoverTerm([other,agricultural],{...agricultural,basis:'First loss'});
  assert.deepEqual(coverTerms(raw),[other,{...agricultural,basis:'First loss'}]);
  const insured={...tractor,specsJson:{insuranceStatus:'yes'}};
  const row=audienceRow(insured,'Insurer',{...answers,agriculturalMotorLevel:'Comprehensive',coverTerms:raw});
  assert.equal(row[field.label],'Comprehensive');
  assert.equal(row['Confirmed cover type'],'Agricultural motor (Comprehensive)');
  assert.match(row['Cover terms · Agricultural motor'],/First loss.*R 0/);
  const older=audienceRow(insured,'Insurer',answers);
  assert.notEqual(older[field.label],'Comprehensive');
});

test('insurance status gates confirmed policy facts and omits retired cover requests',()=>{
  const old={listing:'Under a group',group:'Fleet',cover:'Fire',requested:'Machinery damage',excess:'1500',vatBasis:'Excluding VAT'};
  for(const [status,label] of [['no','Not insured'],['unknown','Unknown'],['not_applicable','Not applicable']]) {
    const row=audienceRow({...tractor,specsJson:{...tractor.specsJson,insurance_status:status}},'Insurer',old);
    assert.equal(row.Status,label);
    for(const key of ['Policy','Group reference','Renewal','Confirmed cover type','Individual sum insured excl. VAT']) assert.ok(!(key in row),key);
    assert.ok(!Object.hasOwn(row,'Requested cover'));
    const summary=recordSummaryRows('Insurer',audienceSummary('Insurer',[row],'2026-12-02'),[row]);
    assert.ok(!JSON.stringify(summary).includes('requested cover'));
    const preview=partnerSummary('Insurer',summary);
    assert.ok(!preview.sections.find(s=>s.name==='Asset list').columns.includes('Requested cover'));
    assert.equal(preview.sections.find(s=>s.name==='Asset list').groups[0].rows[0]['Confirmed cover'],'—');
    assert.ok(!JSON.stringify(audienceSheet('Assets','Insurance','2026-12-02',[row])).includes('OLD-123'));
  }
  assert.throws(()=>validateAnswers('insurance',{requested:'Fire'}),/Invalid paperwork field/);
  assert.ok(!actionFields('insurance','cover').includes('requested'));
  const active=audienceRow({...tractor,specsJson:{insuranceStatus:'yes'}},'Insurer',{listing:'Individually',cover:'Third party only',liabilityLimit:'1000000'});
  assert.equal(active['Confirmed cover type'],'Third party only');
  assert.equal(active['Liability limit'],'1000000');
  assert.ok(!Object.hasOwn(active,'Individual sum insured excl. VAT'));
  const groupField=paperworkFields.insurance.flat().find(f=>f.key==='groupLimit');
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Insured',listing:'Under a group'}),false);
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Insured',listing:'Under a group',group:'Fleet'}),true);
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Not insured',listing:'Under a group'}),false);
});

test('treatment, depreciation and disposal gate book figures in the form and report',()=>{
  const stale={depreciates:'Yes',method:'Straight line',carrying:'0',accumulated:'45000',bookDate:'2026-12-01',disposalDate:'2026-01-01',disposition:'Held'};
  for(const [treatment,books,depreciation] of [['Fixed asset',true,true],['Inventory',true,false],['Expensed',false,false],['Needs review',false,false],['Biological asset',true,true],['Investment property',true,true],['Other',true,true]]) {
    const answers={...stale,treatment};
    const row=audienceRow(tractor,'Accountant',answers);
    assert.equal(visibleQuestion(bookFields[0],answers),books);
    assert.equal(row['Carrying amount'],books?'0':undefined);
    assert.equal(row['Accumulated depreciation'],depreciation?'45000':undefined);
    assert.equal(row['Depreciation method'],depreciation?'Straight line':undefined);
    assert.equal(row['Disposal date'],undefined);
  }
  const old=audienceRow(tractor,'Accountant',{bookDate:'2025-01-01',carrying:'0',disposalDate:'2025-02-01'});
  assert.equal(old['Carrying amount'],'0');
  assert.equal(old['Disposal date'],'2025-02-01');
});

test('custom treatments and VAT bases reach accountant summaries and exports',()=>{
  const {specialistTreatment,treatmentChoices} = load('lib/accounting-paperwork.ts');
  assert.ok(!treatmentChoices(specialistTreatment(tractor),'').includes('Investment property'));
  assert.ok(treatmentChoices(specialistTreatment({kind:'property',specsJson:{propertyAssetSubtype:'building_structure'}}),'').includes('Investment property'));
  assert.ok(treatmentChoices(specialistTreatment({kind:'stock',specsJson:{stock_asset_subtype:'livestock'}}),'').includes('Biological asset'));
  const row=audienceRow(tractor,'Accountant',{treatment:'Other',customTreatment:'Leasehold interest',carrying:'10000',bookDate:'2026-12-02',carryingVat:'Including VAT'});
  const summary = recordSummaryRows('Accountant',[],[row])[0];
  assert.equal(summary.Treatment,'Other · Leasehold interest');
  assert.equal(summary['Carrying amount'],'10000');
  assert.equal(summary['VAT basis'],'Including VAT');
  assert.ok(JSON.stringify(audienceSheet('Assets','Accounting','2026-12-02',[row])).includes('Leasehold interest'));
  assert.ok(!actionFields('accounting','books').includes('customTreatment'));
  assert.ok(actionFields('accounting','books').includes('carryingVat'));
});

test('all four paperwork sections accept partial answers without waiting or review fields',()=>{
  const legacy={waiting:'Waiting for information',waitingField:'Other',waitingFor:'old pending item',waitingFrom:'old contact',reviewOn:'2026-12-03'};
  const actions={finance:['confirmStatus','agreement','balance','settle'],insurance:['cover'],license:['licence'],accounting:['classify','books','dispose']};
  const audiences={finance:'Financier',insurance:'Insurer',license:'Licence renewal partner',accounting:'Accountant'};
  for (const [section,grants] of Object.entries(actions)) {
    const keys=paperworkFields[section].flat().map(field=>field.key);
    for (const key of Object.keys(legacy)) {
      assert.ok(!keys.includes(key));
      for(const grant of grants) assert.ok(!actionFields(section,grant).includes(key));
    }
    assert.deepEqual(validateAnswers(section,{}),{});
    const row=audienceRow(tractor,audiences[section],legacy);
    assert.ok(!JSON.stringify(row).includes('old pending item'));
    assert.ok(!Object.hasOwn(row,'Follow-up'));
    const summary=audienceSummary(audiences[section],[row],'2026-12-03');
    assert.ok(!summary.some(entry=>entry.Action || String(entry.Metric).includes('Waiting for')));
  }
});

test('changing insurance status preserves history and keeps group limits attached to the right group',async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const {readFileSync}=require('node:fs');
  const db=new PGlite();
  const id='10000000-0000-4000-8000-000000000001';
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.exec(readFileSync('database/migrations/177-insurance-group-limit-history.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active','tractor')",[id]);
    let live={insuranceStatus:'Insured',insurancePolicyNumber:'First policy',insuredValueExVat:'40000'};
    const client={query:async(sql,args)=>{const r=await db.query(sql,args);return {...r,rowCount:r.rows.length};},release(){}};
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
      './asset-history-schema':{setAssetHistoryActor:async()=>{}},'./register-paperwork-live':{
        livePaperwork:async()=>({...live,coverProfile:'tractor'}),
        applyLivePaperwork:async(db,owner,id,section,previous,next)=>{live=Object.fromEntries(Object.keys(live).map(key=>[key,next[key]]));},
      }});
    const save=(answers,version)=>store.savePaperwork('owner',id,'owner','insurance',answers,version);
    let version=await save({insuranceStatus:'Not insured'},'');
    await db.query("UPDATE asset_paperwork_revisions SET answers=answers || $1::jsonb WHERE id=$2",[JSON.stringify({requested:'Theft',waiting:'Waiting for information',waitingFor:'Archived note',waitingFrom:'Broker',reviewOn:'2026-12-03'}),version]);
    const legacy=await store.readPaperwork('owner',id,'insurance');
    for (const key of ['requested','waiting','waitingFor','waitingFrom','reviewOn']) assert.ok(!Object.hasOwn(legacy.answers,key));
    assert.equal((await db.query('SELECT answers FROM asset_paperwork_revisions WHERE id=$1',[version])).rows[0].answers.waitingFor,'Archived note');
    assert.equal(live.insurancePolicyNumber,'');
    assert.equal(live.insuredValueExVat,'');
    await assert.rejects(save({cover:'Fire'},version),/does not apply/);
    version=await save({insuranceStatus:'Insured',listing:'Under a group',group:'Fleet A',groupLimit:'120000'},version);
    version=await save({group:'Fleet B'},version);
    let current=await store.readPaperwork('owner',id,'insurance');
    assert.equal(current.answers.groupLimit,'');
    version=await save({groupLimit:'0'},version);
    current=await store.readPaperwork('owner',id,'insurance');
    assert.equal(Number(current.answers.groupLimit),0);
    version=await save({groupLimit:''},version);
    version=await save({listing:'Individually',scheduledAmount:'11500',vatBasis:'Including VAT'},version);
    assert.equal(live.insuredValueExVat,'10000');
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'11500');
    await assert.rejects(save({scheduledAmount:'1'},''), /Another user/);
    version=await save({vatBasis:'Unknown'},version);
    assert.equal(live.insuredValueExVat,'');
    const unknown=(await store.readPaperwork('owner',id,'insurance')).answers;
    assert.equal(unknown.scheduledAmount,'11500');
    assert.equal(unknown.vatBasis,'Unknown');
    version=await save({scheduledAmount:'0',vatBasis:'No VAT'},version);
    assert.equal(live.insuredValueExVat,'0');
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'0');
    live.insuredValueExVat='42';
    const editedElsewhere=(await store.readPaperwork('owner',id,'insurance')).answers;
    assert.equal(editedElsewhere.scheduledAmount,'42');
    assert.equal(editedElsewhere.vatBasis,'Excluding VAT');
    version=await save({insuredValueExVat:'115',vatBasis:'Including VAT'},version);
    assert.equal(live.insuredValueExVat,'100');
    const damageTerms=JSON.stringify([{cover:'Agricultural motor',basis:'First loss',limit:'50000',excess:'1000'}]);
    version=await save({cover:'Agricultural motor',agriculturalMotorLevel:'Comprehensive',coverTerms:damageTerms},version);
    version=await save({agriculturalMotorLevel:'Third party only'},version);
    const liability=await store.readPaperwork('owner',id,'insurance');
    assert.deepEqual(JSON.parse(liability.answers.coverTerms),[{cover:'Agricultural motor',excess:'1000'}]);
    await save({insuranceStatus:'Not insured'},version);
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'');
    const limits=await db.query('SELECT DISTINCT ON(scope) scope[3] AS reference,amount FROM insurance_group_limit_history ORDER BY scope,id DESC');
    assert.deepEqual(limits.rows.filter(r=>r.amount!==null).map(r=>r.reference),['fleet a']);
    const history=await db.query('SELECT answers FROM asset_paperwork_revisions ORDER BY id');
    assert.equal(history.rows[0].answers.insurancePolicyNumber,'First policy');
    assert.equal(history.rows[1].answers.requested,'Theft');
    assert.ok(history.rows.slice(2).every(r=>!Object.hasOwn(r.answers,'requested')));
    assert.ok(history.rows.every(r=>!Object.hasOwn(r.answers,'coverProfile')));
  } finally {await db.close();}
});

test('individual insurance schedules preserve their basis and contribute only a known exclusive amount',()=>{
  const asset={...tractor,insuredValueExVat:11500,specsJson:{insuranceStatus:'yes'}};
  const legacy={listing:'Individually',vatBasis:'Including VAT',insuredValueExVat:'11500'};
  const row=audienceRow(asset,'Insurer',legacy);
  assert.equal(row['Sum insured as recorded'],'11500');
  assert.equal(row['Individual sum insured excl. VAT'],10000);
  const normalized=audienceRow({...asset,insuredValueExVat:10000},'Insurer',{...legacy,scheduledAmount:'11500',insuredValueExVat:'10000'});
  assert.deepEqual(normalized,row);
  const unknown=audienceRow({...asset,insuredValueExVat:null},'Insurer',{...legacy,vatBasis:'Unknown',scheduledAmount:'775',insuredValueExVat:''});
  assert.equal(unknown['Sum insured as recorded'],'775');
  assert.equal(unknown['Individual sum insured excl. VAT'],'Not available');
  const metrics=audienceSummary('Insurer',[row,unknown],'2026-12-02');
  assert.equal(metrics.find(r=>r.Metric==='Individual sums insured excl. VAT').Count.replace(/\s/g,''),'R10000');
  assert.ok(!metrics.some(r=>r.Metric==='Insured amount missing'));
});

test('accountant and owner totals keep separately recorded VAT bases and zeroes',()=>{
  const rows=[['11500','Including VAT'],['10000','Excluding VAT'],['0','No VAT'],['300','']].map(([carrying,carryingVat])=>
    audienceRow(tractor,'Accountant',{assetClass:'Tractors',treatment:'Fixed asset',depreciates:'Yes',carrying,carryingVat,accumulated:carrying,accumulatedVat:carryingVat}));
  const {ownerOverview}=load('lib/register-owner-report.ts');
  const owner=ownerOverview(rows,[{name:'Accounting',rows}],'2026-12-02');
  const accountant=audienceSummary('Accountant',rows,'2026-12-02');
  for (const [basis,amount] of [['Including VAT','R11500'],['Excluding VAT','R10000'],['No VAT','R0'],['VAT basis unknown','R300']]) {
    for(const [metrics,key] of [[owner,'Recorded carrying amounts'],[accountant,'Tractors · Carrying amount'],[accountant,'Tractors · Accumulated depreciation']]) {
      assert.equal(metrics.find(r=>r.Metric===key+' · '+basis).Count.replace(/\s/g,''),amount);
    }
  }
});

test('identically named insurance groups retain policy limits, history and disclosure permissions', async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const db=new PGlite();
  const sql=name=>require('node:fs').readFileSync('database/migrations/'+name+'.sql','utf8');
  const ids=[1,2,3].map(n=>'10000000-0000-4000-8000-00000000000'+n);
  const live=ids.map((_,i)=>({insuranceStatus:'Insured',insuranceInsurerName:'Farm Insurer',insurancePolicyNumber:i===1?'B':'A'}));
  const terms=JSON.stringify([{cover:'Theft',basis:'First loss',limit:'15000',scope:'This item',period:'Per event',confirmed:'2020-10-01'}]);
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text); CREATE TABLE asset_share_links(token text PRIMARY KEY)');
    await db.exec(sql('170-register-paperwork'));
    await db.exec(sql('177-insurance-group-limit-history'));
    await db.exec(sql('177-insurance-group-limit-history'));
    const client={release(){},async query(q,args){const r=await db.query(q,args);return {...r,rowCount:r.rows.length};}};
    const pool={getDb:()=>({...client,connect:async()=>client})};
    const store=load('lib/register-paperwork-db.ts',{'./db':pool,'./asset-history-schema':{setAssetHistoryActor:async()=>{}},
      './register-paperwork-live':{livePaperwork:async(_,id)=>live[ids.indexOf(id)],applyLivePaperwork:async()=>{}}});
    const assets=ids.map((id,i)=>({...tractor,id,title:'Test '+i,specsJson:live[i]}));
    const data=load('lib/register-audience-data.ts',{'./db':pool,'./asset-register-db':{getAssetRegisterItemsByRefs:async()=>assets},'./register-share-documents':{eligibleShareDocuments:async()=>[]}});
    const revisions=[];
    for (const [i,id] of ids.entries()) {
      await db.query("INSERT INTO asset_register_items VALUES ($1,'owner','active')",[id]);
      revisions.push(await store.savePaperwork('owner',id,'owner','insurance',{listing:'Under a group',group:'Fleet',cover:'Theft',coverTerms:terms,
        ...(i<2?{groupLimit:i===0?'150000':'450000'}:{})},''));
    }
    for (const [i,id] of ids.entries()) assert.equal(Number((await store.readPaperwork('owner',id,'insurance')).answers.groupLimit),i===1?450000:150000);
    await assert.rejects(store.savePaperwork('owner',ids[2],'owner','insurance',{groupLimit:'900000'},revisions[2],undefined,undefined,undefined,undefined,'123'),/Another user/);
    await db.exec("UPDATE asset_paperwork_revisions SET recorded_at='2020-10-01'; UPDATE insurance_group_limit_history SET recorded_at='2020-10-01'");
    await store.savePaperwork('owner',ids[0],'owner','insurance',{cover:'Fire',groupLimit:'300000'},revisions[0]);
    const past=await data.buildAudienceReport('owner',ids,'Insurer','2020-10-15');
    assert.equal(past.rows[0]['Confirmed cover type'],'Theft');
    assert.match(past.rows[0]['Cover terms · Theft'],/First loss/);
    assert.deepEqual(past.rows.map(r=>Number(r['Group limit']) || null),[150000,450000,null]);
    assert.equal(past.summary.filter(r=>String(r.Metric).startsWith('Group limit ·')).length,2);
    const privateReport=await data.buildAudienceReport('owner',ids,'Insurer','2020-10-15',{token:'sample'});
    assert.ok(!JSON.stringify(privateReport).includes('450000'));
    const before=await data.buildAudienceReport('owner',ids,'Insurer','2019-12-31');
    assert.equal(before.rows[0].Status,'Unknown');
    assert.ok(!('Group limit' in before.rows[0]));
  } finally {await db.close();}
});

test('partial answers use the selected depreciation method, licence subtype and cover',()=>{
  const {assetLicenceStatus}=load('lib/licence-share-readiness.ts');
  const pivot={kind:'equipment',specsJson:{familyKey:'centre_pivot_irrigator'}};
  assert.equal(assetLicenceStatus(pivot),'not_applicable');
  assert.equal(assetLicenceStatus({...pivot,specsJson:{...pivot.specsJson,licenseStatus:'yes'}}),'yes');
  const fields=paperworkFields.accounting.flat();
  const visible=(method,key)=>visibleQuestion(fields.find(f=>f.key===key),{treatment:'Fixed asset',depreciates:'Yes',method});
  assert.equal(visible('Units of production','unitName'),true);
  assert.equal(visible('Units of production','life'),false);
  assert.equal(visible('Straight-line','depreciationRate'),false);
  assert.equal(visible('Diminishing balance','depreciationRate'),true);
  assert.equal(visible('Other','methodOther'),true);
  const liability=paperworkFields.insurance.flat().find(f=>f.key==='liabilityLimit');
  assert.equal(visibleQuestion(liability,{insuranceStatus:'Insured',cover:'Comprehensive motor'}),true);
  assert.ok(!actionFields('finance','agreement').includes('financeStatus'));
  assert.deepEqual(actionFields('finance','confirmStatus'),['financeStatus']);
});

test('explicitly confirming the default insurance answer records it on the asset and preserves owner notes',async()=>{
  let patch;
  const {applyLivePaperwork}=load('lib/register-paperwork-live.ts',{
    './asset-register-db':{updateAssetRegisterItemStatusDetails:async(_owner,item)=>{patch=item;}},
    './asset-site-db':{},'./db':{},'./asset-lifecycle':{},
  });
  const current={insuranceStatus:'Not insured',insuranceNote:'Revisit in March'};
  await applyLivePaperwork({},'owner','asset','insurance',current,{...current},true);
  assert.equal(patch.specsJson.insuranceStatus,'no');
  assert.equal(patch.isInsured,false);
  assert.equal(Object.hasOwn(patch.specsJson,'insuranceNote'),false);
  const note=paperworkFields.insurance.flat().find(field=>field.key==='insuranceNote');
  assert.equal(visibleQuestion(note,current,true),true);
  assert.equal(visibleQuestion(note,current),false);
});

test('paperwork overviews preserve the purchase basis and distinguish deferred, optional and missing details',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const {insuranceTile}=load('components/insurance-paperwork-overview.ts');
  const context={documents:0,queuedDocuments:0,statusRecorded:true};
  const acquisition={acquisitionCost:'100000',acquisitionGross:'115000',acquisitionDate:'2026-12-01'};
  for(const [vatBasis, caption] of [['Including VAT','R 115 000 incl. VAT'],['Excluding VAT','R 100 000 excl. VAT'],['No VAT','R 100 000 no VAT']]) {
    assert.ok(accountingTile('Acquisition details',{...acquisition,vatBasis},context).caption.replace(/\s/g,' ').endsWith(caption));
  }
  assert.equal(accountingTile('Accounting treatment',{treatment:'Needs review'},context).state,'deferred');
  assert.equal(insuranceTile('Notes',{},true,context).state,'optional');
  const a={cover:'Agricultural motor',agriculturalMotorLevel:'Comprehensive'};
  for (const [terms,state] of [[{basis:'First loss'},'partial'],[{basis:'First loss',percent:'25'},'complete'],[{basis:'To confirm'},'deferred']]) {
    assert.equal(insuranceTile('Terms and limits',{...a,coverTerms:JSON.stringify([{cover:a.cover,...terms}])},true,context).state,state);
  }
});

test('depreciation setup and method-specific terms report progress independently',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const base={depreciates:'Yes',method:'Straight-line',start:'2025-01-01'};
  const tile=(topic,answers)=>accountingTile(topic,{...base,...answers},{documents:0,queuedDocuments:0});
  assert.equal(tile('Depreciation setup',{}).caption,'Straight-line · From 01/01/2025');
  assert.equal(tile('Depreciation terms',{residual:'0'}).state,'partial');
  assert.equal(tile('Depreciation terms',{life:'8'}).caption,'Useful life · 8 years');
  assert.equal(tile('Depreciation terms',{method:'Diminishing balance',depreciationRate:'20'}).caption,'Annual rate · 20%');
  assert.equal(tile('Depreciation terms',{method:'Units of production',estimatedUnits:'8000'}).state,'partial');
  assert.match(tile('Depreciation terms',{method:'Units of production',estimatedUnits:'8000',unitName:'hours'}).caption,/hours$/);
  assert.equal(tile('Depreciation terms',{method:'Other',residual:'0'}).caption,'Residual value · R 0');
});
