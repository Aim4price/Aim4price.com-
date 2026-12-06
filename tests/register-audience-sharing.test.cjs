const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
const policy = load('lib/register-paperwork.ts');
const {audienceRow} = load('lib/register-audience-report.ts');
const id = '10000000-0000-4000-8000-000000000001';
const item = {id,title:'Landini',serialNumber:'L-1',kind:'tractor',yearModel:2024,photos:[],specsJson:{financeType:'bulk_group',financeCurrentOutstandingExVat:987654,insuranceStatus:'yes',licenseStatus:'expired'},insuredValueExVat:0,value:600000,replacementPriceExVat:1500000};

test('internal accounts resolve to the same six audiences as external links', () => {
  assert.deepEqual([['owner','farmer'],['business','machinery-dealer'],['business','insurance-services'],['finance','bank'],['finance','accountant'],['business','licensing-services']].map(args=>policy.accountAudience(...args)),policy.audiences);
  for (const subtype of ['maintenance-services','machinery-dealer','equipment-middleman']) assert.equal(policy.accountAudience('business',subtype),'Dealer');
  assert.equal(policy.accountAudience('business','unknown'),null);
});

test('licence, agreement, quote, disposal and upload have disjoint write scopes',()=>{
  assert.deepEqual(policy.actionFields('license','renew'),[]);
  assert.ok(policy.actionFields('license','licence').includes('licenseRenewalDate'));
  assert.ok(!Object.hasOwn(policy.specialistActions['Licence renewal partner'],'renew'));
  for (const key of ['submitted','submissionDate','renewalNote','renewalReference']) {
    assert.throws(()=>policy.validateAnswers('license',{[key]:'old'}),/Invalid paperwork field/);
  }
  assert.ok(!policy.actionFields('finance','balance').includes('settled'));
  assert.ok(!policy.actionFields('finance','agreement').includes('released'));
  assert.ok(!policy.actionFields('accounting','dispose').includes('carrying'));
  assert.deepEqual(policy.actionFields('accounting','upload'),[]);
  assert.ok(policy.documentForAudience('Accountant','ownership','invoice-proof-of-purchase'));
  assert.ok(!policy.documentForAudience('Insurer','finance','finance-statement'));
});

test('projections retain zero, suppress private group balances and never substitute market value for book value',()=>{
  const insurance=audienceRow(item,'Insurer',{listing:'Individually'});
  assert.equal(insurance['Individual sum insured excl. VAT'],0);
  assert.equal(audienceRow(item,'Insurer',{listing:'Under a group'})['Individual sum insured excl. VAT'],'Group cover');
  assert.ok(!JSON.stringify(audienceRow(item,'Financier',{financeCurrentOutstandingExVat:'987654'})).includes('987654'));
  assert.equal(audienceRow(item,'Accountant',{})['Carrying amount'],'Not available');
  const licence=audienceRow(item,'Licence renewal partner',{});
  assert.equal(licence.Status,'Expired');
  assert.ok(!Object.keys(licence).some(key=>/VAT|valu(e|ation)|amount/i.test(key)));
  assert.throws(()=>policy.validateAnswers('license',{licenseRenewalDate:'2026-02-30'}));
  assert.equal(policy.validateAnswers('accounting',{carrying:'0'}).carrying,'0');
  assert.equal(policy.validateAnswers('accounting',{carrying:'0',bookDate:'2026-11-30'}).carrying,'0');
});

test('dated carrying amounts use the last permissible snapshot, preserving earlier records and R0',async()=>{
  const pg=new PGlite();
  try {
    await pg.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await pg.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await pg.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await pg.exec('CREATE TABLE asset_accounting_values(owner_user_id text,asset_register_item_id uuid,carrying_value numeric,accumulated_depreciation numeric,as_at_date date,updated_at timestamptz);CREATE TABLE asset_accounting_value_snapshots(owner_user_id text,asset_register_item_id uuid,accounting_book_value numeric,accumulated_depreciation numeric,book_value_date date,created_at timestamptz DEFAULT now())');
    await pg.exec(readFileSync('database/migrations/171-accounting-book-vat.sql','utf8'));
    await pg.query('INSERT INTO asset_accounting_values VALUES ($1,$2,80,20,$3,now())',['owner',id,'2026-01-31']);
    await pg.query("INSERT INTO asset_accounting_value_snapshots VALUES ($1,$2,0,100,'2026-10-31',now()),($1,$2,65,35,'2026-03-31',now())",['owner',id]);
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>pg},'./register-paperwork-live':{},'./asset-history-schema':{}});
    await pg.query("UPDATE asset_accounting_value_snapshots SET carrying_vat_basis='Including VAT' WHERE book_value_date='2026-03-31'");
    const march = await store.readBookFigures('owner',id,'2026-04-30');
    assert.equal(await store.bookFiguresOnDate('owner',id,'2026-04-30'),null);
    assert.equal((await store.bookFiguresOnDate('owner',id,'2026-03-31')).carrying,'65');
    assert.equal((await store.bookFiguresOnDate('owner',id,'2026-10-31')).carrying,'0');
    assert.equal(await store.bookFiguresOnDate('other',id,'2026-10-31'),null);
    await assert.rejects(store.bookFiguresOnDate('owner',id,'2026-02-30'),/reporting date/);
    assert.equal(march.carrying,'65');
    assert.equal(march.carryingVat,'Including VAT');
    assert.equal((await store.readBookFigures('owner',id,'2026-10-31')).carryingVat,'');
    assert.equal((await store.readBookFigures('owner',id,'2026-10-31')).carrying,'0');
    assert.deepEqual(await store.readBookFigures('owner',id,'2025-12-31'),{});
    assert.deepEqual(await store.readBookFigures('other',id,'2026-10-31'),{});
  }finally{await pg.close();}
});

test('licence identity permissions are separate from paperwork, dealer access and each other',async()=>{
  let access='active', accountSubtype='licensing-services', audience='Licence renewal partner';
  let actions=['addPhotos'];
  const store=load('lib/register-share-access.ts',{
    './guest-leads':{readLeadPage:async()=>({ownerId:'owner',share:{assets:[{assetId:id}]},details:{audience,roleActions:actions}})},
    './external-lead-access':{externalLeadAccess:async()=>({access,user:{id:'partner'},recipientProfile:{accountType:'business',accountSubtype}}),ExternalLeadAccessError:Error},
  });
  assert.equal((await store.licenceIdentityAccess('token',id,'addPhotos')).assetId,id);
  await assert.rejects(store.licenceIdentityAccess('token',id,'serialNumber'));
  await assert.rejects(store.licenceIdentityAccess('token',id,'updateAsset'));
  for (const grant of ['yearModel','assetIdentity']) {
    actions=[grant];
    assert.equal((await store.licenceIdentityAccess('token',id,grant)).assetId,id);
    await assert.rejects(store.licenceIdentityAccess('token',id,'updateAsset'));
    await assert.rejects(store.licenceIdentityAccess('token',id,grant==='yearModel'?'assetIdentity':'yearModel'));
  }
  actions=['updateAsset'];
  assert.equal((await store.licenceIdentityAccess('token',id,'yearModel')).assetId,id);
  assert.equal((await store.licenceIdentityAccess('token',id,'updateAsset')).assetId,id);
  await assert.rejects(store.licenceIdentityAccess('token','other','updateAsset'));
  access='read-only';await assert.rejects(store.licenceIdentityAccess('token',id,'updateAsset'));
  access='active';
  actions=['serialNumber'];
  assert.equal((await store.licenceIdentityAccess('token',id,'serialNumber')).assetId,id);
  await assert.rejects(store.licenceIdentityAccess('token',id,'addPhotos'));
  await assert.rejects(store.licenceIdentityAccess('token','other','serialNumber'));
  await assert.rejects(store.licenceIdentityAccess('token',id,'updateAsset'));
  assert.deepEqual(policy.actionFields('license','serialNumber'),[]);
  access='read-only';await assert.rejects(store.licenceIdentityAccess('token',id,'serialNumber'));
  access='active';accountSubtype='machinery-dealer';await assert.rejects(store.licenceIdentityAccess('token',id,'serialNumber'));
  audience='Dealer';await assert.rejects(store.licenceIdentityAccess('token',id,'serialNumber'));
});

test('licence corrections authorise the asset and return only serial information',async()=>{
  const root='../../../../../lib/';
  let enabled=true, saved=0;
  const assetId=id;
  const scope={assetId,user:{id:'partner',name:'Partner'},lead:{share:{assets:[{assetId}]}}};
  const handler=load('app/api/asset-share-links/[token]/corrections/route.ts',{
    [root+'register-share-access']:{licenceIdentityAccess:async(_token,requested,action)=>{
      assert.equal(action,'serialNumber');
      if(!enabled || requested!==id)throw Object.assign(Error('Permission required'),{status:403});
      return scope;
    }},
    [root+'external-lead-access']:{requireExternalLeadAction:async()=>{throw Error('Unexpected dealer access');}},
    [root+'business-network-api']:{requireBusinessOrigin:()=>{},businessBody:r=>r.json(),businessJson:(value,status=200)=>Response.json(value,{status}),businessError:()=>Response.json({},{status:500})},
    [root+'account-profile']:{getAccountProfile:async()=>({businessName:'Licence partner'})},
    [root+'business-network']:{limitBusinessAction:async()=>{}},
    [root+'dealer-asset-corrections']:{createOrUpdateDealerAssetCorrection:async input=>{
      assert.equal(input.licenceScope,scope);assert.equal(input.previousSerial,'OLD');saved++;
      return {id:'saved',status:'accepted',proposedSerialNumber:input.value,previousValueExVat:10000};
    }},
  });
  async function submit(overrides={}) {
    const req=new Request('https://aim.test/corrections?licence=1',{method:'POST',body:JSON.stringify({assetId,field:'serialNumber',previousSerial:'OLD',value:'VIN-123',...overrides})});
    req.nextUrl=new URL(req.url);return handler.POST(req,{params:{token:'share'}});
  }
  assert.deepEqual(await (await submit()).json(),{correction:{id:'saved',status:'accepted',proposedSerialNumber:'VIN-123'}});
  assert.equal((await submit({field:'replacementPriceExVat'})).status,400);
  assert.equal((await submit({assetId:'other'})).status,403);
  enabled=false;assert.equal((await submit()).status,403);
  assert.equal(saved,1);
});

test('share access checks the current asset, action, account and revocation',async()=>{
  for(const audience of policy.audiences){
    let lead={ownerId:'owner',share:{assets:[{assetId:id}]},details:{audience,roleActions:['history']}};
    let access='active';
    const store=load('lib/register-share-access.ts',{'./guest-leads':{readLeadPage:async()=>lead},'./external-lead-access':{externalLeadAccess:async()=>({access,user:{id:'recipient'}}),ExternalLeadAccessError:Error}});
    assert.equal((await store.registerShareAccess('token',id,'history')).audience,audience);
    await assert.rejects(store.registerShareAccess('token',id,'upload'));
    await assert.rejects(store.registerShareAccess('token','another','history'));
    access='wrong-recipient';await assert.rejects(store.registerShareAccess('token',id,'history'));
    lead=null;await assert.rejects(store.registerShareAccess('token',id,'history'));
  }
});

test('both share creation routes bind the intended audience and internal account',async()=>{
  const root='../../../../lib/';
  let selected,recipient;
  const deps={
    'auth-session':{getServerSession:async()=>({user:{id:'owner',name:'Owner',email:'owner@example.test'}})},
    'asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
    'business-network-api':{businessJson:(data,status=200)=>({data,status}),businessError:e=>{throw e}},
    'trusted-request-origin':{isTrustedRequestOrigin:()=>true},
    'guest-leads':{validateLeadDetails:d=>d,createGuestLead:async(...args)=>{selected=args;return {token:'test'}}},
    'business-network':{limitBusinessAction:async()=>{}},
    'account-profile':{getAccountProfile:async()=>({businessName:'Owner'})},
    'register-share-recipient':{registerShareRecipient:async()=>recipient},
    'asset-groups':{},'asset-share-snapshot':{}
  };
  const handler=load('app/api/asset-share-links/leads/route.ts',Object.fromEntries(Object.entries(deps).map(([name,d])=>[root+name,d])));
  async function create(audience,internal) {
    const form=new FormData();form.set('details',JSON.stringify({audience}));form.set('assetIds',JSON.stringify([id]));
    if(internal)form.set('internalRecipient','recipient@example.test');
    const req=new Request('https://example.test',{method:'POST',body:form});req.nextUrl=new URL(req.url);
    return handler.POST(req);
  }
  for(const audience of policy.audiences) {
    recipient={audience,email:'recipient@example.test',id:'recipient',name:'Business'};
    assert.equal((await create(audience,false)).status,200);
    assert.equal(selected[3].audience,audience);assert.equal(selected[8],undefined);
    assert.equal((await create(audience,true)).status,200);
    assert.equal(selected[3].recipientEmail,recipient.email);assert.equal(selected[8],recipient.id);
    assert.equal((await create('wrong audience',true)).status,409);
  }
});

test('shared report endpoint fixes the audience and enforces membership, downloads and revocation',async()=>{
  const root='../../../../../lib/';
  let lead,access='active',revokeDuringExport=false;
  const records=[];
  const handler=load('app/api/asset-share-links/[token]/audience-report/route.ts',{
    [root+'guest-leads']:{readLeadPage:async()=>lead},
    [root+'external-lead-access']:{externalLeadAccess:async()=>({user:{id:'recipient'},access})},
    [root+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [root+'register-audience-data']:{buildAudienceReport:async(owner,ids,audience,date)=>{records.push({ids,audience});return {audience,date,rows:[],summary:[]}}},
    [root+'register-audience-export']:{audienceExport:async()=>{if(revokeDuringExport)lead=null;return new Response('export')}}
  });
  async function call(body={}) {
    const req=new Request('https://example.test',{method:'POST',headers:{origin:'https://example.test'},body:JSON.stringify({date:'2026-11-30',audience:'Owner',ids:[id],...body})});
    req.nextUrl=new URL(req.url);return handler.POST(req,{params:{token:'test'}});
  }
  for(const audience of policy.audiences) {
    access='active';revokeDuringExport=false;
    lead={ownerId:'owner',share:{assets:[{assetId:id}]},details:{audience,downloadReports:false}};
    assert.equal((await call()).status,200);assert.equal(records.at(-1).audience,audience);
    assert.equal((await call({ids:['unshared']})).status,403);
    for(const format of ['pdf','xlsx'])assert.equal((await call({format})).status,403);
    lead.details.downloadReports=true;
    assert.equal((await call({format:'pdf',summary:true,expectedSummary:[{Metric:'stale'}]})).status,409);
    assert.equal((await call({format:'xlsx'})).status,200);
    access='wrong-recipient';assert.equal((await call()).status,403);
    access='active';revokeDuringExport=true;assert.equal((await call({format:'pdf'})).status,403);
    assert.equal((await call()).status,404);
  }
});

test('document list and direct download enforce the saved selection and uploader identity',async()=>{
  const taxonomy=[['Owner','ownership','invoice-proof-of-purchase'],['Dealer','finance','finance-statement'],['Insurer','insurance','insurance-policy'],['Financier','finance','finance-statement'],['Accountant','ownership','invoice-proof-of-purchase'],['Licence renewal partner','licence','licence-disc']];
  for(const [audience,category,documentType] of taxonomy) {
    const lead={details:{audience,documentIds:['selected']}};
    let actor='recipient',revoked=false;
    class Denied extends Error{constructor(message,status){super(message);this.status=status;}}
    const documents=['selected','uploaded','later'].map(id=>({id,title:id,category,documentType,fileName:'private-name',assetLinks:[{id:'other'}]}));
    const handler=load('lib/shared-asset-documents.ts',{
      './register-share-documents':{embeddedShareDocuments:async()=>[]},
      './register-share-access':{registerShareAccess:async()=>{if(revoked)throw new Denied('revoked',403);return {owner:'owner',user:{id:actor},lead}}},
      './guest-leads':{readLeadPage:async()=>lead},
      './register-paperwork':policy,'./db':{getDb:()=>({query:async(sql,params)=>({rows:params[1]==='recipient'?[{document_id:'uploaded'}]:[]})})},
      './account-documents':{listAccountDocuments:async()=>documents,getAccountDocumentUploadReference:async()=>({uploadId:'fixture',fileName:'private-original.txt'})},
      './asset-register-uploads':{resolveAssetRegisterUploadBytes:async()=>({status:'ready',upload:{data:Buffer.from('document'),mimeType:'text/plain'}})},
      './shared-asset-contributions':{},'./sharing-foundation':{},'./shared-asset-activity':{},'./business-network':{},
      './business-network-api':{businessJson:(data,status=200)=>Response.json(data,{status}),businessError:e=>{throw e}},
      './external-lead-access':{ExternalLeadAccessError:Denied}
    });
    const open=doc=>handler.sharedAssetDocuments({method:'GET',nextUrl:new URL('https://example.test/'+(doc?'?id='+doc:''))},{token:'test',assetId:id});
    const listing=await (await open()).json();
    assert.deepEqual(listing.documents.map(d=>d.id),['selected','uploaded']);
    assert.ok(!JSON.stringify(listing).includes('private-name'));
    const download=await open('uploaded');
    assert.equal(download.headers.get('content-disposition'),'attachment; filename="uploaded.txt"');
    assert.equal(await download.text(),'document');
    assert.equal((await open('later')).status,404);
    actor='another';assert.equal((await open('uploaded')).status,404);
    revoked=true;assert.equal((await open('selected')).status,403);
  }
});

test('saved paperwork reopens with the same zero book figure and omits retired licence answers when reopening legacy records',async()=>{
  const db=new PGlite();
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.exec('CREATE TABLE asset_accounting_values(owner_user_id text,asset_register_item_id uuid,carrying_value numeric,accumulated_depreciation numeric,as_at_date date,updated_at timestamptz);CREATE TABLE asset_accounting_value_snapshots(owner_user_id text,asset_register_item_id uuid,accounting_book_value numeric,accumulated_depreciation numeric,book_value_date date,created_at timestamptz DEFAULT now(),recorded_by_user_id text)');
    await db.exec(readFileSync('database/migrations/171-accounting-book-vat.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active')",[id]);
    const client={query:async(sql,args)=>{const r=await db.query(sql,args);return {...r,rowCount:r.rows.length}},release(){}};
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},'./asset-history-schema':{setAssetHistoryActor:async()=>{}},'./register-paperwork-live':{livePaperwork:async()=>({}),applyLivePaperwork:async()=>{}}});
    const save=(section,answers,version)=>store.savePaperwork('owner',id,'recipient',section,answers,version);
    await assert.rejects(save('accounting',{treatment:'Other'},''),/treatment name/);
    await assert.rejects(save('accounting',{treatment:'Biological asset'},''),/does not apply/);
    const pending=await save('accounting',{carrying:'0',acquisitionCost:'12000'},'');
    assert.equal((await store.readPaperwork('owner',id,'accounting')).answers.carrying,'0');
    assert.deepEqual(await store.readBookFigures('owner',id),{});
    const first=await save('accounting',{treatment:'Other',customTreatment:'Leasehold interest',carrying:'150',carryingVat:'Including VAT',bookDate:'2025-12-31'},pending);
    await save('accounting',{carrying:'0',carryingVat:'No VAT',bookDate:'2026-12-31'},first);
    await assert.rejects(save('accounting',{carrying:'20',bookDate:'2026-01-31'},first));
    assert.equal((await store.readPaperwork('owner',id,'accounting')).answers.carrying,'0');
    assert.equal((await store.readBookFigures('owner',id,'2026-06-01')).carrying,'150');
    assert.equal((await store.readBookFigures('owner',id,'2026-06-01')).carryingVat,'Including VAT');
    assert.equal((await store.readPaperwork('owner',id,'accounting')).answers.carryingVat,'No VAT');
    const financeChoices = policy.validateAnswers('finance',{showPaymentTerms:'Yes',showSettlementQuote:'Yes'});
    const financeVersion = await save('finance',financeChoices,'');
    await save('finance',{showSettlementQuote:'No'},financeVersion);
    const finance = await store.readPaperwork('owner',id,'finance');
    assert.equal(finance.answers.showPaymentTerms,'Yes');
    assert.equal(finance.answers.showSettlementQuote,'No');
    const books = await store.readPaperwork('owner',id,'accounting');
    await save('accounting',policy.validateAnswers('accounting',{showBookFigures:'Yes'}),books.version);
    assert.equal((await store.readPaperwork('owner',id,'accounting')).answers.showBookFigures,'Yes');
    assert.throws(()=>policy.validateAnswers('finance',{showPaymentTerms:'maybe'}));
    assert.throws(()=>policy.validateAnswers('insurance',financeChoices));
    assert.ok(!policy.actionFields('finance','agreement').includes('showPaymentTerms'));
    const legacy={licenseStatus:'Licensed',licenseRenewalDate:'2026-10-01',submitted:'Yes',submissionDate:'2026-10-05',renewalReference:'REF',renewalNote:'Old note'};
    const revision=await db.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id) VALUES('owner',$1,'license',$2,'recipient') RETURNING id::text",[id,JSON.stringify(legacy)]);
    const renewal=revision.rows[0].id;
    assert.deepEqual((await store.readPaperwork('owner',id,'license')).answers,{licenseStatus:'Licensed',licenseRenewalDate:'2026-10-01'});
    await save('license',{licenseRenewalDate:'2027-10-01'},renewal);
    const reopened=await store.readPaperwork('owner',id,'license');
    assert.equal(reopened.answers.licenseRenewalDate,'2027-10-01');
    assert.ok(!Object.hasOwn(reopened.answers,'submitted'));
    const entry=await db.query('SELECT actor_id,answers FROM asset_paperwork_revisions WHERE id=$1',[renewal]);
    assert.equal(entry.rows[0].actor_id,'recipient');assert.equal(entry.rows[0].answers.submissionDate,'2026-10-05');
  } finally {await db.close()}
});

test('existing asset attachments retain their asset and owner scope when selected',async()=>{
  const db=new PGlite();
  try{
    await db.exec("CREATE TABLE asset_register_uploads(id text,user_id text);INSERT INTO asset_register_uploads VALUES('mine','owner'),('theirs','someone-else')");
    const files=['mine','theirs'].map(key=>({id:key,url:'/api/asset-register/uploads/'+key,fileName:key,category:'accounting',documentType:'other'}));
    const store=load('lib/register-share-documents.ts',{'./db':{getDb:()=>db},'./account-documents':{},'./asset-register-db':{
      getAssetRegisterItemsByRefs:async refs=>refs.map(ref=>({id:ref.assetId,documents:files}))
    }});
    const first=await store.embeddedShareDocuments('owner',[id],'Accountant');
    assert.deepEqual(first.map(d=>d.fileName),['mine']);
    assert.deepEqual(await store.embeddedShareDocuments('owner',[id],'Dealer'),first);
    assert.deepEqual(await store.embeddedShareDocuments('owner',[id],'Financier'),[]);
    assert.notEqual(first[0].id,(await store.embeddedShareDocuments('owner',['other-asset'],'Accountant'))[0].id);
  }finally{await db.close();}
});

test('archived accounting disposals stay within the owner, selected register and reporting period',async()=>{
 const pg=new PGlite();
 try{
   const register='10000000-0000-4000-8000-000000000099';
   await pg.exec('CREATE TABLE asset_register_items(id uuid,user_id text,lifecycle_state text);CREATE TABLE asset_lifecycle_events(asset_register_item_id uuid,owner_user_id text,register_id uuid,event_type text,effective_date date)');
   await pg.exec("CREATE TABLE asset_registers(id uuid,user_id text,financial_year_end text)");
   await pg.query("INSERT INTO asset_registers VALUES($1,'owner','12-end')",[register]);
   await pg.query("INSERT INTO asset_register_items VALUES($1,'owner','disposed')",[id]);
   await pg.query("INSERT INTO asset_lifecycle_events VALUES($1,'owner',$2,'disposed','2026-07-01')",[id,register]);
   const store=load('lib/register-audience-data.ts',{'./asset-registers':{ensureAssetRegisterTables:async()=>{}},'./db':{getDb:()=>pg},'./asset-register-db':{getAssetRegisterItemsByRefs:async refs=>refs.map(ref=>ref.assetId)},'./asset-maintenance':{},'./asset-issue-notes':{},'./register-share-documents':{},'./accounting-collaboration':{}});
   assert.deepEqual(await store.accountingDisposals('owner',[register],'2026-07-01'),[id]);
   for(const args of [['owner',[register],'2026-06-30'],['owner',[register],'2027-02-01'],['other',[register],'2026-12-31'],['owner',[id],'2026-12-31']]){
     assert.deepEqual(await store.accountingDisposals(...args),[]);
   }
   await pg.query("UPDATE asset_registers SET financial_year_end='02-end' WHERE id=$1",[register]);
   assert.deepEqual(await store.accountingDisposals('owner',[register],'2027-02-28'),[id]);
   assert.deepEqual(await store.accountingDisposals('owner',[register],'2027-03-01'),[]);
 }finally{await pg.close();}
});

test('vault document links with text asset IDs resolve against register UUIDs for a report', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE asset_register_items (id uuid PRIMARY KEY, user_id text);
      CREATE TABLE account_documents (id uuid, user_id text, title text, file_name text, category text, document_type text, deleted_at timestamptz);
      CREATE TABLE account_document_asset_links (document_id uuid, asset_id text);
      INSERT INTO asset_register_items VALUES ('${id}', 'owner');
      INSERT INTO account_documents VALUES ('${id}', 'owner', 'Invoice', 'proof.pdf', 'ownership', 'invoice-proof-of-purchase', null);
      INSERT INTO account_document_asset_links VALUES ('${id}', '${id}'), ('${id}', 'legacy-record');
    `);
    const store = load('lib/register-share-documents.ts', {
      './db': {getDb: () => db}, './account-documents': {ensureAccountDocumentTables: async () => {}},
      './asset-register-db': {getAssetRegisterItemsByRefs: async () => []},
    });
    assert.deepEqual(await store.eligibleShareDocuments('owner', [id], 'Accountant'), [{id, title:'Invoice', assetId:id}]);
    assert.deepEqual(await store.eligibleShareDocuments('another', [id], 'Accountant'), []);
  } finally { await db.close(); }
});

test('shared book estimates use only granted acquisition facts and keep those facts read-only',async()=>{
  const root='../../../../../../../lib/';
  const roleActions=['books'];
  const answers={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',acquisitionCost:'75000',supplier:'Private supplier'};
  const handler=load('app/api/asset-share-links/[token]/assets/[assetId]/role-paperwork/route.ts',{
    [root+'register-share-access']:{registerShareAccess:async()=>({owner:'owner',user:{id:'partner'},section:'accounting',lead:{details:{roleActions}}})},
    [root+'register-paperwork-db']:{readPaperwork:async()=>({answers,version:'1'}),bookFiguresOnDate:async()=>({bookDate:'2025-01-31',carrying:'0',accumulated:'75000'})},
    [root+'external-lead-access']:{ExternalLeadAccessError:class extends Error{}},
    [root+'business-network-api']:{requireBusinessOrigin:()=>{}},[root+'db']:{}
  });
  async function call(query,patch) {
    const req=new Request('https://example.test/paperwork?'+query,patch ? {method:'PUT',body:JSON.stringify({version:'1',answers:patch})} : {});
    req.nextUrl=new URL(req.url);
    return handler[req.method](req,{params:{assetId:id,token:'link'}});
  }
  assert.equal((await (await call('action=books')).json()).answers.acquisitionCost,undefined);
  roleActions.push('classify');
  const books=await (await call('action=books')).json();
  assert.equal(books.answers.acquisitionCost,'75000');
  assert.equal(books.answers.supplier,undefined);
  assert.ok(!books.allowedFields.includes('acquisitionCost'));
  assert.equal((await call('action=books',{acquisitionCost:'1'})).status,403);
  assert.equal((await call('action=classify&bookDate=2025-01-31')).status,403);
  assert.equal((await (await call('action=books&bookDate=2025-01-31')).json()).figures.carrying,'0');
});

test('a retired renewal-only grant confers no paperwork read or edit permission', async () => {
  const root='../../../../../../../lib/';
  const handler=load('app/api/asset-share-links/[token]/assets/[assetId]/role-paperwork/route.ts',{
    [root+'register-share-access']:{registerShareAccess:async()=>({owner:'owner',user:{id:'partner'},section:'license'})},
    [root+'register-paperwork-db']:{readPaperwork:async()=>({version:'4',answers:{licenseStatus:'Licensed',licenseRenewalDate:'2027-04-05',submitted:'No',licenseNote:'private'}})},
    [root+'external-lead-access']:{ExternalLeadAccessError:Error},
    [root+'business-network-api']:{requireBusinessOrigin:()=>{}},[root+'db']:{}
  });
  const url='https://example.test/paperwork?action=renew';
  const context={params:{token:'share',assetId:id}};
  const get=new Request(url);get.nextUrl=new URL(url);
  const view=await handler.GET(get,context);
  assert.equal(view.status,403);
  const put=new Request(url,{method:'PUT',body:JSON.stringify({version:'4',answers:{licenseRenewalDate:'2028-04-05'}})});put.nextUrl=new URL(url);
  assert.equal((await handler.PUT(put,context)).status,403);
});

test('a partner licence save returns the stored licence fields and their matching revision', async () => {
  const root='../../../../../../../lib/';
  const handler=load('app/api/asset-share-links/[token]/assets/[assetId]/role-paperwork/route.ts',{
    [root+'register-share-access']:{registerShareAccess:async()=>({owner:'owner',user:{id:'partner'},section:'license'})},
    [root+'register-paperwork-db']:{
      savePaperwork:async(owner,assetId,actor,section,answers,version,lock,action)=>{
        assert.deepEqual([owner,assetId,actor,section,answers,version,action],['owner',id,'partner','license',{licenseStatus:'Not applicable'},'4','licence']);
        return '5';
      },
      readPaperwork:async()=>({version:'5',answers:{licenseStatus:'Not applicable',licenseRenewalDate:'',licenseNote:'Owner reminder',submitted:'Yes'}}),
    },
    [root+'external-lead-access']:{ExternalLeadAccessError:class extends Error{}},
    [root+'business-network-api']:{requireBusinessOrigin:()=>{}},[root+'db']:{},
  });
  const url='https://example.test/paperwork?action=licence';
  const put=new Request(url,{method:'PUT',body:JSON.stringify({version:'4',answers:{licenseStatus:'Not applicable'}})});
  put.nextUrl=new URL(url);
  const response=await handler.PUT(put,{params:{token:'share',assetId:id}});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{version:'5',answers:{licenseStatus:'Not applicable',licenseRenewalDate:''}});
});

test('the owner register combines separate paperwork sections, dated books and applicable fields without expanding shared access', async(t)=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-01T12:00:00Z')});
  const landId='10000000-0000-4000-8000-000000000002';
  const assets=[
    {...item,id,condition:'good',isFinanced:true,photos:[],specsJson:{insuranceStatus:'yes',insuranceRenewalDate:'2026-12-20',
      licenseStatus:'expired',licenseRenewalDate:'2026-11-30',financeType:'bulk_group'}},
    {...item,id:landId,title:'North field',kind:'property',yearModel:null,condition:null,serialNumber:'',specsJson:{propertyAssetSubtype:'land',propertySize:'20 ha'},photos:[]}
  ];
  const queries=[];
  const db={query:async(sql,args)=>{
    queries.push(sql);
    assert.equal(args[0],'owner');
    if(sql.includes('asset_paperwork_revisions')) return {rows:[
      {asset_id:id,section:'insurance',answers:{listing:'Individually',vatBasis:'Including VAT'}},
      {asset_id:id,section:'accounting',answers:{vatBasis:'No VAT',treatment:'Fixed asset',carrying:'999999'}},
      {asset_id:id,section:'finance',answers:{facility:'Farm tractors',agreementEnd:'2027-01-01'}}
    ]};
    if(sql.includes('asset_accounting_value_snapshots')) {
      assert.equal(args[2],'2026-12-01');
      return {rows:[{asset_id:id,amount:'0',depreciation:'1234',day:'2026-11-01'}]};
    }
    return {rows:[]};
  }};
  const data=load('lib/register-audience-data.ts',{
    './db':{getDb:()=>db},'./asset-register-db':{getAssetRegisterItemsByRefs:async()=>assets},
    './asset-maintenance':{attachUpcomingMaintenanceAlertsToAssets:async()=>assets.map(a=>({...a,maintenanceAlerts:[]}))},
    './asset-issue-notes':{attachOpenIssueNoteStatusToAssets:async()=>assets.map(a=>({...a,issueNoteStatuses:[]}))},
    './register-share-documents':{eligibleShareDocuments:async()=>[{assetId:id,title:'Invoice'}]},
    './accounting-collaboration':{listFinanceAgreements:async()=>[{agreementName:'Fleet',agreementStatus:'active',outstandingBalance:12000,links:[{assetId:id}]}]}
  });
  const report=await data.buildAudienceReport('owner',[landId,id],'Owner','2026-12-01');
  const books=report.topics.find(t=>t.name==='Accounting').rows[1];
  assert.equal(books['Carrying amount'],'0');
  assert.equal(books['Accumulated depreciation'],'1234');
  assert.equal(books['Purchase VAT basis'],'No VAT');
  assert.equal(report.topics.find(t=>t.name==='Insurance').rows[1]['Scheduled amount VAT basis'],'Including VAT');
  assert.equal(report.rows[0]['Land area'],'20 ha');
  assert.equal(report.rows[1].Documents,'Invoice');
  assert.equal(report.summary[0].Section,'Overview');
  assert.equal(report.summary.find(r=>r.Metric==='Recorded carrying amounts · VAT basis unknown').Count,'R 0');
  assert.equal(report.summary.find(r=>r.Metric==='Past-due dates').Count,1);
  assert.equal(report.summary.find(r=>r.Metric.includes('next 30 days')).Count,1);
  assert.ok(!report.summary.some(r=>r.Section==='Missing information' && r.Metric==='North field'));
  assert.ok(!report.summary.some(r=>r.Metric==='Recorded asset-specific balances excl. VAT'));
  assert.equal(report.summary.filter(r=>r.Metric.includes('Facility · Fleet')).length,1);
  const ExcelJS=require('exceljs');
  let html;
  const {audienceExport}=load('lib/register-audience-export.ts',{
    './report-theme':{REPORT_THEME_CSS:''},
    './report-pdf':{renderReportHtmlToPdf:async value=>{html=value;return Buffer.from('pdf')}}
  });
  await audienceExport(report,'pdf',false);
  assert.ok(html.indexOf('North field')<html.indexOf('Landini'));
  assert.match(html,/<h3>Accounting<\/h3>[\s\S]*?<th>Carrying amount<\/th><td>0<\/td>/);
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(await (await audienceExport(report,'xlsx',false)).arrayBuffer());
  assert.deepEqual(wb.worksheets.map(s=>s.name),['Register','Finance','Accounting','Insurance','Licensing']);
  assert.equal(wb.getWorksheet('Accounting').getRow(5).getCell(1).value,'Landini');
  queries.length=0;
  const link=await data.buildAudienceReport('owner',[landId,id],'Owner','2026-12-01',{token:'shared',sharedValues:[]});
  assert.equal(link.topics,undefined);
  assert.ok(!queries.length);
  assert.ok(!JSON.stringify(link).includes('Fleet'));
  assert.ok(!link.summary.some(row=>row.Metric==='Current value incl. VAT'));
});

test('licence questions, summaries, partner eligibility and download rows agree for every status', () => {
  const {licenceLabels,licenceShareMissingDetails,licenceStatusCounts} = load('lib/licence-share-readiness.ts');
  const {audienceSummary} = load('lib/register-audience-report.ts');
  const {audienceSheet} = load('lib/register-audience-export.ts',{'./report-pdf':{}});
  const answers = {submitted:'Yes',submissionDate:'2026-10-10',firstApplication:'Yes',applicationReference:'APP123',
    deregistrationReason:'Scrapped',deregistrationDate:'2026-10-12'};
  const registration='CAW 35092';
  const assets=Object.keys(licenceLabels).map(licenseStatus=>({...item,isLicensed:licenseStatus==='yes',licenseRegistrationNumber:registration,
    specsJson:{licenseStatus,licenseRenewalDate:'2026-10-01'}}));
  const rows=assets.map(asset=>audienceRow(asset,'Licence renewal partner',answers,'2026-11-01'));
  for (const [index,asset] of assets.entries()) {
    const status=asset.specsJson.licenseStatus;
    const renewable=['yes','expired'].includes(status);
    const showRegistration=!['unknown','not_applicable'].includes(status);
    const row=rows[index];
    assert.equal(row.Status,licenceLabels[status==='yes' ? 'expired' : status]);
    assert.equal(row.Registration,showRegistration ? registration : undefined);
    assert.equal('Expiry' in row,renewable);
    assert.ok(!Object.hasOwn(row,'Submission date'));
    assert.equal('Application reference' in row,status==='no');
    assert.equal('Reason for deregistration' in row,status.startsWith('deregist'));
    assert.equal('Confirmed deregistration date' in row,status==='deregistered');
    assert.equal(licenceShareMissingDetails(asset).length===0,renewable);
    const visible=policy.paperworkFields.license.flat().filter(field=>policy.visibleQuestion(field,{...answers,licenseStatus:row.Status}));
    assert.equal(visible.some(field=>field.key==='licenseRenewalDate'),renewable);
    if(!showRegistration) assert.deepEqual(visible.map(field=>field.key),['licenseStatus']);
  }
  const counts=licenceStatusCounts(assets,'2026-11-01');
  assert.equal(counts.find(row=>row.label==='Expired').count,2);
  assert.ok(!counts.some(row=>row.label==='Licensed'));
  const summary=audienceSummary('Licence renewal partner',rows,'2026-11-01');
  assert.equal(summary.find(r=>r.Metric==='Expiry date passed').Count,2);
  assert.ok(!summary.some(r=>r.Metric==='Expiry unknown'));
  const sheet=audienceSheet('Licensing','Licence paperwork','2026-11-01',rows);
  const columns=sheet.rows[2].map(cell=>cell.value);
  assert.equal(sheet.rows[4][columns.indexOf('Registration')],registration);
  assert.equal(sheet.rows.at(-1)[columns.indexOf('Expiry')],'');
  assert.equal(licenceShareMissingDetails({...assets[1],specsJson:{licenseStatus:'expired',licenseRenewalDate:'2026-02-30'}}).length,1);
  assert.equal(audienceRow({...assets[0],kind:'property'},'Licence renewal partner',answers).Status,'Not applicable');
});

test('an expired Landini retains its plate and history through deregistration and stale partner writes',async()=>{
  const db=new PGlite();
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active','tractor')",[id]);
    let live={licenseStatus:'Licensed',licenseRegistrationNumber:'CAW 35092',licenseRenewalDate:'2026-10-01'};
    const client={query:async(sql,args)=>{const result=await db.query(sql,args);return {...result,rowCount:result.rows.length}},release(){}};
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
      './asset-history-schema':{setAssetHistoryActor:async()=>{}},'./register-paperwork-live':{
        livePaperwork:async()=>({...live}),applyLivePaperwork:async(_db,_owner,_id,_section,_previous,next)=>{
          live=Object.fromEntries(Object.keys(live).map(key=>[key,next[key]]));
        }}});
    const save=(answers,version,actor='owner',action)=>store.savePaperwork('owner',id,actor,'license',answers,version,undefined,action);
    const expired=await save({licenseStatus:'Expired'},'');
    assert.equal(live.licenseRegistrationNumber,'CAW 35092');
    assert.equal(live.licenseRenewalDate,'2026-10-01');
    const noted=await save({licenseNote:'Plate checked'},expired,'partner','licence');
    const pending=await save({licenseStatus:'Deregistration pending',deregistrationReason:'Scrapped',deregistrationSubmitted:'2026-10-06'},noted);
    await assert.rejects(save({licenseNote:'Stale'},expired,'partner','licence'),/Another user/);
    await assert.rejects(save({deregistrationDate:'2026-10-06'},pending),/does not apply/);
    await assert.rejects(save({licenseStatus:'Deregistered',deregistrationDate:'2026-10-05'},pending),/confirmation date/);
    const confirmed=await save({licenseStatus:'Deregistered',deregistrationDate:'2026-10-06'},pending);
    await assert.rejects(save({deregistrationSubmitted:'2026-10-07'},confirmed,'partner','licence'),/confirmation date/);
    const inactive=await save({licenseStatus:'Not applicable'},confirmed);
    const ownerNote=await save({licenseNote:'Review next year'},inactive);
    assert.equal((await store.readPaperwork('owner',id,'license',client)).answers.licenseNote,'Review next year');
    await assert.rejects(save({licenseNote:'Replace note'},ownerNote,'partner','licence'),/does not apply/);
    await save({licenseNote:''},ownerNote,'partner','licence');
    assert.equal((await store.readPaperwork('owner',id,'license',client)).answers.licenseNote,'Review next year');
    assert.equal(live.licenseRegistrationNumber,'CAW 35092');
    const history=await db.query("SELECT answers FROM asset_paperwork_revisions ORDER BY id");
    assert.equal(history.rows[0].answers.licenseStatus,'Licensed');
    assert.ok(history.rows.some(r=>r.answers.licenseNote==='Plate checked'));
    assert.equal(history.rows.at(-1).answers.licenseRenewalDate,'');
  } finally {await db.close();}
});

test('licence summary uses calendar-day windows, live status and ignores legacy submissions', () => {
  const {licenceSummaryRows,licenceTables,licenceHighlights} = load('lib/licence-summary.ts');
  const asOf = '2027-01-01';
  const dateAt = day => new Date(Date.parse(asOf) + day * 86400000).toISOString().slice(0,10);
  const licensed = {Status:'Licensed', Registration:'CAW 35092', 'Licence type':'Vehicle'};
  const assets = [-1,0,30,31,60,61,90,91].map(day => ({...licensed,Asset:'Day '+day,Expiry:dateAt(day)}));
  assets.push(
    {...licensed,Asset:'Submitted',Expiry:dateAt(91),'Renewal submitted?':'Yes','Submission date':'2026-12-22'},
    {...licensed,Asset:'Legacy',Expiry:'2026-02-30'},
    {...licensed,Asset:'Expired without date',Status:'Expired','Renewal submitted?':'Yes'},
    {Asset:'Property',Status:'Not applicable',Expiry:dateAt(-1)},
    {Asset:'Pending',Status:'Deregistration pending'},
    {Asset:'Unknown',Status:'Unknown',privateNote:'private value'},
  );
  const rows = licenceSummaryRows(assets,asOf);
  assert.deepEqual(licenceHighlights(rows).map(item => item.count),[2,2]);
  assert.deepEqual(licenceTables(rows,'Renewals').map(group => group.rows.map(row=>row.Asset)),[
    ['Day -1','Expired without date'], ['Day 0','Day 30'], ['Day 31','Day 60'], ['Day 61','Day 90'], ['Legacy'],
  ]);
  const counts = Object.fromEntries(licenceTables(rows,'Overview')[0].rows.map(row => [row['Licence status'],row.Assets]));
  assert.deepEqual(counts,{'Total assets':14,Licensed:9,Expired:2,Unlicensed:0,'Deregistration pending':1,Deregistered:0,Unknown:1,'Not applicable':1});
  assert.ok(!rows.some(row=>Object.hasOwn(row,'Renewal submitted')));
  assert.ok(!rows.some(row=>row.Section==='Renewals' && row.Asset==='Submitted'));
  assert.equal(rows.find(row=>row.Asset==='Legacy')['Expiry date'],'Not available');
  assert.equal(licenceTables(rows,'Asset list')[0].rows.length,14);
  assert.ok(!JSON.stringify(rows).includes('private value'));
  assert.deepEqual(licenceTables(licenceSummaryRows([],asOf),'Renewals'),[]);
});

test('licence summary PDF uses the preview tables and only the selected licence fields', async () => {
  const {licenceSummaryRows} = load('lib/licence-summary.ts');
  const {audienceExport} = load('lib/register-audience-export.ts',{
    './report-logo':{getFallbackReportLogoUrl:async()=>'data:image/png;base64,AA=='},
    './report-pdf':{renderReportHtmlToPdf:async html=>Buffer.from(html)},
  });
  const rows = [{Asset:'Tractor <A>',Status:'Expired',Registration:'CAW 35092',Expiry:'2026-11-30',
    'Renewal submitted?':'Yes','Submission date':'2026-11-29',Documents:'private.pdf','Current value excl. VAT':700000}];
  const report = {businessName:'Farm & Co',audience:'Licence renewal partner',date:'2026-12-01',rows,summary:licenceSummaryRows(rows,'2026-12-01')};
  const pdf = await audienceExport(report,'pdf',true);
  const html = await pdf.text();
  assert.match(pdf.headers.get('Content-Disposition'),/Licence-summary\.pdf/);
  for(const label of ['Farm &amp; Co','Licence summary','1 Dec 2026','Overview','Renewals','Asset list','CAW 35092','30 Nov 2026','Tractor &lt;A&gt;','Powered by atASSET'])
    assert.ok(html.includes(label),label);
  assert.doesNotMatch(html,/Renewal submitted|29 Nov 2026|private\.pdf|700000|Current value excl\. VAT|Tractor <A>/);
});

test('finance status controls the partner action fields and the reported balances',()=>{
  const {assetFinanceStatus,financeQuestionApplies}=load('lib/asset-finance-status.ts');
  assert.equal(assetFinanceStatus({specsJson:{finance_status:'settled_in_full'}}),'paid');
  for (const [status,agreement,balance,settle] of [
    ['Financed',true,true,true],['Paid off',true,false,true],['Bought outright',false,false,false],['Not financed',false,false,false],
    ['Unknown',false,false,false],['Not applicable',false,false,false],
  ]) {
    assert.equal(financeQuestionApplies('financierName',status,false),agreement);
    assert.equal(financeQuestionApplies('quote',status,false),balance);
    assert.equal(financeQuestionApplies('settled',status,false),settle);
    assert.equal(financeQuestionApplies('financeCurrentOutstandingExVat',status,true),false);
  }
  const details={quote:'456789',quoteExpiry:'2026-12-07',settled:'2026-11-12',released:'2026-11-15'};
  const projection=(financeStatus,financeType)=>audienceRow({...item,specsJson:{...item.specsJson,finance_status:financeStatus,financeType,financeReferenceNumber:'AC-123'}},'Financier',details);
  const paid=projection('paid_off','asset_specific');
  assert.equal(paid.Status,'Paid off');
  assert.equal(paid['Confirmed settlement date'],'2026-11-12');
  assert.equal(paid.Agreement,'AC-123');
  for(const row of [paid,projection('no','asset_specific'),projection('yes','group_finance')]){
    assert.ok(!JSON.stringify(row).includes('987654'));
    assert.ok(!JSON.stringify(row).includes('456789'));
  }
  assert.equal(projection('no','asset_specific')['Security release date'],'2026-11-15');
  assert.equal(projection('unknown','asset_specific')['Security release date'],undefined);
});

test('finance saves preserve cents and distinguish untouched, cleared and zero balances',()=>{
  const {buildFinanceSpecsUpdate}=load('lib/shared-asset-status-input.ts');
  const {parseFinanceMoney}=load('lib/asset-finance-status.ts');
  for (const input of [12345.67,'12 345,67','12345.67']) {
    assert.equal(parseFinanceMoney(input),12345.67);
    const specs=buildFinanceSpecsUpdate({financeCurrentOutstandingExVat:input,financeMonthlyPaymentExVat:'999.95'},'yes');
    assert.equal(specs.finance_current_outstanding_ex_vat,12345.67);
    assert.equal(specs.financeMonthlyPaymentExVat,999.95);
  }
  const unchanged=buildFinanceSpecsUpdate({financierName:'Updated lender'},'yes');
  assert.ok(!('financeCurrentOutstandingExVat' in unchanged || 'finance_current_outstanding_ex_vat' in unchanged));
  assert.equal(buildFinanceSpecsUpdate({financeCurrentOutstandingExVat:'0'},'yes').financeCurrentOutstandingExVat,0);
  assert.equal(buildFinanceSpecsUpdate({financeCurrentOutstandingExVat:''},'yes').financeCurrentOutstandingExVat,null);
  assert.equal(buildFinanceSpecsUpdate({},'paid').financeCurrentOutstandingExVat,null);
});

test('an outright purchase has purchase and security facts without a loan or settlement',()=>{
  const {sharedStatusInput}=load('lib/shared-asset-status-input.ts');
  const {assetFinanceStatus,financeQuestionApplies}=load('lib/asset-finance-status.ts');
  const body={section:'finance',financeStatus:'outright',financeBoughtWhen:'2026-05-10',financeBoughtForExVat:250000,
    financeType:'asset_specific',financeCurrentOutstandingExVat:5000,financierName:'Old bank',financeSettlementDate:'2026-06-01'};
  const saved=sharedStatusInput(item,body);
  assert.equal(saved.isFinanced,false);
  assert.equal(assetFinanceStatus(saved),'outright');
  assert.equal(saved.specsJson.finance_current_outstanding_ex_vat,null);
  const asset={...item,...saved};
  const answers={acquired:'Bought on finance',settled:'2026-06-01',quote:'5000',pledged:'No',facility:'Old loan'};
  const row=audienceRow(asset,'Financier',answers);
  assert.equal(row.Status,'Bought outright');
  assert.equal(row['Acquisition method'],'Bought outright');
  assert.equal(row['Purchase amount excl. VAT'],250000);
  assert.equal(row['Acquisition date'],'2026-05-10');
  for(const key of ['Financier','Agreement','Confirmed settlement date','Settlement quote amount','Facility reference'])
    assert.ok(!Object.hasOwn(row,key),key);
  assert.equal(audienceRow(asset,'Owner',answers)['Finance status'],'Bought outright');
  assert.equal(financeQuestionApplies('acquired',row.Status,false),false);
  assert.equal(audienceRow(asset,'Financier',{...answers,pledged:'Yes',facility:'Overdraft'})['Facility reference'],'Overdraft');
  assert.equal(assetFinanceStatus({isFinanced:false}),'no');
});

test('finance summary and its exports distinguish recorded, missing and facility balances',async()=>{
  const {financeSummaryRows}=load('lib/finance-summary.ts');
  const date='2026-12-01';
  const rows=[
    {Asset:'A',Status:'Financed','Outstanding balance excl. VAT':0,'Settlement quote expiry':'2026-11-30'},
    {Asset:'B',Status:'Financed','Outstanding balance excl. VAT':'12500.50','Balance as at':'2026-11-30','Agreement end date':'2027-03-01'},
    {Asset:'C',Status:'Financed','Finance type':'Shared facility','Outstanding balance excl. VAT':'Shared facility'},
    {Asset:'D',Status:'Financed','Outstanding balance excl. VAT':'Not available'},
    {Asset:'E',Status:'Paid off','Outstanding balance excl. VAT':999999},
    {Asset:'F',Status:'Bought outright','Outstanding balance excl. VAT':888888},
  ];
  const summary=financeSummaryRows(rows,date,[{name:'Fleet',balance:750000,date:'2026-11-30'}]);
  assert.equal(summary.find(r=>r.Metric==='Assets with a recorded individual balance').Result,2);
  assert.match(summary.find(r=>r.Metric==='Recorded individual balances excl. VAT').Result.replace(/\s/g,''),/12[,.]?500[.,]50/);
  assert.equal(summary.filter(r=>String(r.Metric).startsWith('Facility · Fleet')).length,1);
  assert.equal(summary.find(r=>r.Asset==='D' && r.Section==='Asset list')['Balance excl. VAT'],'Not available');
  assert.ok(!summary.some(r=>r.Asset==='D' && r.Action));
  assert.ok(summary.some(r=>r.Asset==='A' && r.Action==='Settlement quote expired'));
  assert.ok(summary.some(r=>r.Asset==='B' && r.Action==='Agreement end approaching'));
  assert.ok(!summary.some(r=>r.Section==='Items to review' && ['C','E'].includes(r.Asset)));
  let html;
  const {audienceExport}=load('lib/register-audience-export.ts',{
    './report-logo':{getFallbackReportLogoUrl:async()=>''},
    './maintenance-report-style':{MAINTENANCE_REPORT_FONT_CSS:''},
    './report-pdf':{renderReportHtmlToPdf:async text=>{html=text;return Buffer.from('pdf');}},
  });
  const report={audience:'Financier',date,rows,summary,businessName:'Farm & Co'};
  await audienceExport(report,'pdf',true);
  assert.match(html,/<h1>Finance summary<\/h1>/);
  assert.match(html,/Farm &amp; Co/);
  assert.ok(!html.includes('999999'));
  assert.match(html,/Bought outright/);
  assert.equal(summary.find(row=>row.Metric==='Bought outright').Result,1);
  assert.ok(!summary.some(row=>row.Asset==='F' && row.Section==='Items to review'));
  const wb=new (require('exceljs').Workbook)();
  await wb.xlsx.load(await (await audienceExport(report,'xlsx',true)).arrayBuffer());
  assert.deepEqual(wb.worksheets.map(s=>s.name),['Overview','Items to review','Asset list','Asset details']);
  assert.ok(wb.getWorksheet('Asset list').getColumn(2).values.includes('Bought outright'));
});

test('a financier sees the saved security and terms across the share, summary and both reports',async()=>{
  const {financeSummaryRows}=load('lib/finance-summary.ts');
  const {partnerSummary}=load('lib/partner-summary.ts');
  const asset={...item,isFinanced:true,financeNote:'Quarterly review',licenseRegistrationNumber:'CAW 17',
    specsJson:{financeStatus:'yes',financeType:'asset_specific',financeOriginalAmountExVat:10000,
      financeMonthlyPaymentExVat:500,financeReferenceNumber:'TRACT-77',financeCurrentOutstandingExVat:0}};
  const answers={pledged:'Yes',facility:'FAC-42',securityHolder:'Farm Bank',securityPurpose:'Other',
    securityPurposeOther:'Seasonal credit',securityAmountBasis:'Amount stated',securityAmount:'42000'};
  const row=audienceRow(asset,'Financier',answers);
  const date='2026-12-02', summary=financeSummaryRows([row],date);
  const report={audience:'Financier',date,rows:[row],summary};
  const details=partnerSummary('Financier',summary).sections.find(section=>section.name==='Asset details').groups[0].rows;
  assert.equal(row['Outstanding balance excl. VAT'],0);
  assert.equal(row['Secured amount as stated (R)'],'42000');
  for(const value of ['CAW 17','Farm Bank','Seasonal credit','FAC-42','Quarterly review','TRACT-77']){
    assert.ok(Object.values(row).includes(value));assert.ok(details.some(r=>r.Value===value));
  }
  const inactive=audienceRow(asset,'Financier',{...answers,pledged:'No'});
  assert.ok(!JSON.stringify(inactive).includes('Farm Bank'));
  assert.ok(!JSON.stringify(audienceRow(asset,'Insurer',{})).includes('Quarterly review'));
  for (const key of ['financeNote','financeMonthlyPaymentExVat','securityAmount']) {
    assert.ok(policy.actionFields('finance','agreement').includes(key));assert.ok(!policy.actionFields('finance','balance').includes(key));
  }
  let html;
  const {audienceExport}=load('lib/register-audience-export.ts',{
    './report-logo':{getFallbackReportLogoUrl:async()=>''},'./maintenance-report-style':{MAINTENANCE_REPORT_FONT_CSS:''},
    './report-pdf':{renderReportHtmlToPdf:async content=>{html=content;return Buffer.from('pdf');}},
  });
  for(const isSummary of [true,false]){
    await audienceExport(report,'pdf',isSummary);
    for(const value of ['Farm Bank','Seasonal credit','FAC-42','Quarterly review','TRACT-77']) assert.ok(html.includes(value));
  }
});

test('pledges survive reopening, release independently, and start fresh when pledged again',async()=>{
  const db=new PGlite();
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active','tractor')",[id]);
    let asset={...item,isFinanced:true,financeNote:'Original note',specsJson:{financeStatus:'yes',financeType:'asset_specific'}};
    const client={query:async(sql,args)=>{const result=await db.query(sql,args);return {...result,rowCount:result.rows.length}},release(){}};
    const live=load('lib/register-paperwork-live.ts',{'./asset-register-db':{
      getAssetRegisterItemById:async()=>asset,updateAssetRegisterItemStatusDetails:async(_owner,patch)=>{
        asset={...asset,...patch,specsJson:{...asset.specsJson,...patch.specsJson}};
      }},'./db':{},'./asset-lifecycle':{}});
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
      './asset-history-schema':{setAssetHistoryActor:async()=>{}},'./register-paperwork-live':live});
    const save=(patch,version,action,expected)=>store.savePaperwork('owner',id,action?'partner':'owner','finance',patch,version,undefined,action,expected);
    const read=async()=>(await store.readPaperwork('owner',id,'finance',client)).answers;
    let version=await save({pledged:'Yes'},'');
    assert.equal((await read()).pledged,'Yes');
    version=await save({securityHolder:'Bank A',securityPurpose:'Another loan or facility',securityPurposeOther:'Seasonal credit',facility:'F42',
      securityAmountBasis:'Amount stated',securityAmount:'10000',financeNote:'Check in March',financeMonthlyPaymentExVat:'350'},version,'agreement');
    assert.equal(asset.financeNote,'Check in March');assert.equal(asset.specsJson.financeMonthlyPaymentExVat,350);
    await assert.rejects(save({financeNote:'Old screen'},version,'agreement',{financeNote:'Original note'}),/Another user/);
    assert.equal((await read()).paymentFrequency,'Monthly');
    version=await save({paymentFrequency:'Seasonal',scheduledInstalment:'3500',nextPayment:'2027-02-15',agreementStart:'2026-02-01'},version,'agreement');
    assert.equal(asset.specsJson.financeMonthlyPaymentExVat,null);
    assert.equal((await read()).scheduledInstalment,'3500');
    await assert.rejects(save({agreementEnd:'2025-11-30'},version,'agreement'),/Agreement end/);
    await assert.rejects(save({pledged:'No'},version,'agreement'),/security release/);
    version=await save({securityAmountBasis:'No separate amount stated',securityPurpose:'An overdraft'},version,'agreement');
    let record=await read();assert.equal(record.securityAmount,'');assert.equal(record.securityPurposeOther,'');
    version=await save({released:'2026-12-02'},version,'settle');
    record=await read();assert.equal(record.pledged,'No');assert.equal(record.financeStatus,'Financed');assert.equal(record.released,'2026-12-02');
    await save({pledged:'Yes'},version);
    record=await read();assert.equal(record.pledged,'Yes');assert.equal(record.released,'');assert.equal(record.securityHolder,'');assert.equal(record.facility,'');
    assert.ok((await db.query("SELECT id FROM asset_paperwork_revisions WHERE answers->>'securityAmount'='10000' AND actor_id='partner'")).rows.length);
  } finally {await db.close();}
});

test('a new confirmed settlement clears the active balance, while release only clears the pledge',async()=>{
  const patches=[];
  const {applyLivePaperwork}=load('lib/register-paperwork-live.ts',{
    './asset-register-db':{updateAssetRegisterItemStatusDetails:async(owner,patch)=>patches.push(patch)},
    './db':{},'./asset-lifecycle':{},
  });
  const prior={financeStatus:'Financed',financeCurrentOutstandingExVat:'100',pledged:'Yes'};
  const run=async updates=>{
    const next={...prior,...updates};
    await applyLivePaperwork({},'owner',id,'finance',prior,next);
    return next;
  };
  await run({quote:'400',quoteExpiry:'2026-12-09',agreementEnd:'2027-02-02'});
  assert.equal((await run({released:'2026-11-30'})).pledged,'No');
  assert.equal(patches.length,0);
  assert.equal((await run({settled:'2026-11-30'})).financeStatus,'Paid off');
  assert.equal(patches[0].isFinanced,false);
  assert.equal(patches[0].specsJson.finance_current_outstanding_ex_vat,null);
});

test('named recipient downloads keep the report name and the selected audience in PDF and Excel', async () => {
  const {Workbook} = require('exceljs');
  const {audienceExport} = load('lib/register-audience-export.ts', {
    './report-pdf': {renderReportHtmlToPdf: async html => Buffer.from(html)},
  });
  const name = 'Farm & Fleet';
  for (const audience of policy.audiences.filter(value => value !== 'Owner')) {
    const label = audience === 'Dealer' ? 'Dealer or Supplier' : audience;
    const row = audienceRow(item, audience, {});
    const report = {audience, date:'2026-12-01', rows:[row], summary:[]};
    const pdf = await audienceExport(report, 'pdf', false, name);
    assert.ok((await pdf.text()).includes('<h1>Farm &amp; Fleet · '+label+' asset register</h1>'));
    const workbook = new Workbook();
    const excel = await audienceExport(report, 'xlsx', false, name);
    await workbook.xlsx.load(await excel.arrayBuffer());
    const sheet = workbook.getWorksheet('Register');
    assert.equal(sheet.getCell('A1').value, name+' · '+label+' asset register');
    assert.deepEqual(sheet.getRow(3).values.slice(1), Object.keys(row));
    assert.equal(sheet.getCell('A4').value, item.title);
  }
});

test('a settled agreement and a separate live pledge are reported independently',()=>{
  const {financeSummaryRows,pledgeCaption}=load('lib/finance-summary.ts');
  const asset={...item,specsJson:{financeStatus:'paid'}};
  for (const [purpose,link,followUp] of [
    ['An overdraft','',''],['Overdraft','This agreement',''],['Other loan','This agreement',''],
    ['Asset finance agreement','Another facility',''],['Asset finance agreement','Unknown',''],
    ['This asset’s finance agreement','','Awaiting security release'],['','This agreement','Awaiting security release'],
  ]) {
    const row=audienceRow(asset,'Financier',{pledged:'Yes',securityHolder:'Farm Bank',securityPurpose:purpose,securityAgreement:link});
    const actions=financeSummaryRows([row],'2026-12-02').filter(r=>r.Section==='Items to review').map(r=>r.Action);
    assert.deepEqual(actions,followUp?[followUp]:[]);
    assert.ok(!Object.hasOwn(row,'Which agreement does it secure?'));
    if (purpose.toLowerCase().includes('overdraft')) assert.match(pledgeCaption(row),/Pledged to Farm Bank · Overdraft/);
  }
});

test('usual location is a confirmed snapshot independent of movement and insurance status',()=>{
  const asset={...item,lastKnownLocationText:'Field B',specsJson:{insuranceStatus:'yes'}};
  const row=audienceRow(asset,'Insurer',{usualLocation:'Shed A'});
  assert.equal(row['Usual location'],'Shed A');
  assert.equal(row['Last known location'],'Field B');
  assert.equal(audienceRow(asset,'Insurer',{usualLocation:'No fixed location'})['Usual location'],'No fixed location');
  assert.equal(audienceRow({...asset,specsJson:{insuranceStatus:'no'}},'Insurer',{usualLocation:'Shed A'})['Usual location'],undefined);
});

test('financial periods include their closing day and handle month-end in leap years',()=>{
  const {financialPeriod,validYearEnd}=load('lib/register-financial-period.ts');
  assert.deepEqual(financialPeriod('2024-02-29','02-end'),{start:'2023-03-01',end:'2024-02-29'});
  assert.deepEqual(financialPeriod('2025-03-01','02-end'),{start:'2025-03-01',end:'2026-02-28'});
  assert.deepEqual(financialPeriod('2024-02-29','02-28'),{start:'2024-02-29',end:'2025-02-28'});
  assert.equal(validYearEnd('02-30'),false);
});

test('dealer extras distinguish confirmed replacement inclusion, base price and edited values',()=>{
  const {dealerValuationExtras}=load('lib/dealer-asset-details.ts');
  const asset={...item,specsJson:{basic_asset_replacement_price_ex_vat:100000,basic_extras:[{name:'Loader',replacementPriceExVat:20000}]}};
  for(const [price,description] of [[120000,'Loader'],[100000,'None of the listed extras'],[130000,'Confirm inclusion']]){
    const facts=dealerValuationExtras({...asset,replacementPriceExVat:price},undefined,false,true);
    assert.equal(facts['Valuation extras'],'Loader');
    assert.equal(facts['Included in replacement value'],description);
    assert.ok(!Object.hasOwn(facts,'Included in current value'));
  }
});

test('licence identity editors restrict reads and writes to the granted fields',async()=>{
  const root='../../../../../../../lib/';
  let asset={...item,brandName:'Landini',modelName:'Super 110',equipmentFamilyLabel:'Tractors'};
  let permitted=true,writes=0,activities=0,charges=0,grant='updateAsset';
  class AccessError extends Error {constructor(message,status){super(message);this.status=status;}}
  const handler=load('app/api/asset-share-links/[token]/assets/[assetId]/identity/route.ts',{
    [root+'register-share-access']:{specialistIdentityAccess:async(token,assetId,action)=>{
      assert.deepEqual([token,assetId,action],['token',id,grant]);
      return {owner:'owner',user:{id:'partner',name:'Licence partner'},lock:async()=>{if(!permitted)throw new AccessError('Permission changed.',403);}};
    }},
    [root+'external-lead-access']:{ExternalLeadAccessError:AccessError},
    [root+'asset-register-db']:{withAssetInputTransaction:cb=>cb({}),getAssetRegisterItemById:async()=>asset,
      updateSharedAssetDetails:async(_client,owner,assetId,patch)=>{
        assert.deepEqual([owner,assetId],['owner',id]);
        if (Object.hasOwn(patch,'serialNumber')) asset={...asset,serialNumber:patch.serialNumber};
        if (Object.hasOwn(patch,'model')) asset={...asset,modelName:patch.model};
        if (Object.hasOwn(patch,'yearModel')) {
          assert.ok(patch.yearModel===null || Number.isInteger(patch.yearModel));
          asset={...asset,yearModel:patch.yearModel};
        }
        writes++;return {item:asset};
      }},
    [root+'asset-history-schema']:{setAssetHistoryActor:async()=>{}},
    [root+'shared-asset-activity']:{ensureSharedAssetActivity:async()=>{},recordSharedAssetActivity:async()=>{activities++;}},
    [root+'sharing-foundation']:{ensureSharingFoundation:async()=>{},recordSharingUsage:async()=>{charges++;}},
    [root+'business-network-api']:{requireBusinessOrigin:()=>{},businessBody:r=>r.json(),businessJson:(value,status=200)=>Response.json(value,{status}),businessError:e=>{throw e;}},
  });
  let url='https://example.com/identity';
  const context={params:{token:'token',assetId:id}};
  const read=async()=>await (await handler.GET(new Request(url),context)).json();
  const update=(version,patch)=>handler.PATCH(new Request(url,{method:'PATCH',body:JSON.stringify({version,patch})}),context);
  const {version,...data}=await read();
  assert.deepEqual(data,{kind:'tractor',family:'Tractors',fields:{title:'Landini',serialNumber:'L-1',brand:'Landini',model:'Super 110',yearModel:'2024'}});
  for(const key of ['value','replacementPriceExVat','usage','hours','condition','kind','specsJson'])assert.equal((await update(version,{[key]:'test'})).status,403);
  assert.equal((await update('old',{model:'Super 120'})).status,409);
  permitted=false;assert.equal((await update(version,{model:'Super 120'})).status,403);
  permitted=true;assert.equal((await update(version,{model:'Super 120'})).status,200);
  assert.equal((await update(version,{model:'Super 120'})).status,200);
  assert.deepEqual([writes,activities,charges],[1,1,1]);
  for (const yearModel of ['1799',String(new Date().getFullYear()+2),'2024.5','2e3',' ','unknown',null,{}])
    assert.equal((await update(version,{yearModel})).status,400);
  assert.equal((await update(version,{yearModel:'2025'})).status,409);
  const latest=await read();
  permitted=false;assert.equal((await update(latest.version,{yearModel:'2025'})).status,403);
  permitted=true;
  let result=await update(latest.version,{yearModel:'2025'});
  assert.equal(result.status,200);assert.equal((await result.json()).fields.yearModel,'2025');
  assert.equal((await update(latest.version,{yearModel:'2025'})).status,200);
  const edited=await read();
  result=await update(edited.version,{yearModel:''});
  assert.equal(result.status,200);assert.equal((await result.json()).fields.yearModel,'');
  const unknown=await read();
  assert.equal((await update(unknown.version,{yearModel:'2024'})).status,200);
  assert.equal((await read()).fields.yearModel,'2024');
  assert.deepEqual([writes,activities,charges],[4,4,4]);
  url+='?scope=yearModel';grant='yearModel';
  const yearOnly=await read();
  assert.deepEqual(Object.keys(yearOnly).sort(),['fields','version']);
  assert.deepEqual(yearOnly.fields,{yearModel:'2024'});
  for (const key of ['title','model','usage','condition','serialNumber','value']) {
    assert.equal((await update(yearOnly.version,{[key]:'unavailable'})).status,403);
  }
  assert.equal((await update(yearOnly.version,{yearModel:'2025'})).status,200);
  url='https://example.com/identity?scope=assetIdentity';grant='assetIdentity';
  const identityOnly=await read();
  assert.equal(Object.hasOwn(identityOnly.fields,'yearModel'),false);
  assert.equal((await update(identityOnly.version,{yearModel:'2024'})).status,403);
  url='https://example.com/identity?scope=serialNumber';grant='serialNumber';
  const serialOnly=await read();
  assert.deepEqual(serialOnly.fields,{serialNumber:'L-1'});
  for (const key of ['title','brand','model','yearModel','value']) {
    assert.equal((await update(serialOnly.version,{[key]:'2024'})).status,403);
  }
  assert.equal((await update(serialOnly.version,{serialNumber:'L-2'})).status,200);
  assert.deepEqual((await read()).fields,{serialNumber:'L-2'});
  url='https://example.com/identity';grant='updateAsset';
  asset={...asset,kind:'property'};
  const property=await read();
  assert.equal((await update(property.version,{yearModel:'2024'})).status,403);
  assert.deepEqual(property.fields,{title:'Landini'});
  assert.equal((await update(property.version,{serialNumber:'VIN'})).status,403);
});

test('finance cards keep individual balances, facility balances and status-only shares distinct',()=>{
  const {financeCardDetails}=load('lib/finance-summary.ts');
  const row={Asset:'Landini','Serial / VIN':'SKB 17',Status:'Financed',Financier:'Farm Bank',
    'Outstanding balance excl. VAT':0,'Balance as at':'2026-11-30','Settlement quote amount':19500};
  const card=financeCardDetails(row);
  assert.equal(card.summary,'Financed · Farm Bank · SKB 17');
  assert.match(card.position,/Outstanding.*0.*excl. VAT.*30.*2026/);
  assert.match(card.expandedSummary,/Financed · R\s?0 outstanding excl\. VAT/);
  assert.equal(card.balanceAsAt,'30 Nov 2026');
  assert.equal(card.gap,undefined);
  assert.ok(card.facts.some(([label])=>label==='Settlement quote amount'));
  assert.equal(financeCardDetails({Asset:'Landini',Status:'Unknown'}).gap.field,'Status');
  assert.equal(financeCardDetails({Asset:'Landini',Status:'Paid off','Recorded settlement / expiry date':'2026-12-01'}).gap.field,'Confirmed settlement date');
  assert.match(financeCardDetails({Asset:'Landini',Status:'Paid off','Confirmed settlement date':'2026-11-12'}).position,/Paid off on 12.*2026/);
  const restricted=financeCardDetails({Asset:'Landini',Status:'Financed','Pledged as security?':'Yes','What does it secure?':'Overdraft'});
  assert.equal(restricted.gap,undefined);
  assert.equal(restricted.position,'');
  assert.equal(restricted.pledge,'Pledged · Overdraft');
  for (const status of ['Paid off','Not financed','Bought outright']) {
    const inactive=financeCardDetails({...row,Status:status});
    assert.doesNotMatch(inactive.position,/outstanding/i);
    assert.notEqual(inactive.gap?.field,'Outstanding balance excl. VAT');
  }
  assert.equal(financeCardDetails({...row,'Outstanding balance excl. VAT':'Not available'}).gap.prompt,'Add outstanding balance');
  const dated=financeCardDetails({...row,'Valuation date':'2026-11-02T23:30:00.000Z','Serial / VIN':'2026-11-02'});
  assert.equal(Object.fromEntries(dated.facts)['Valuation date'],'3 Nov 2026');
  assert.equal(Object.fromEntries(dated.facts)['Serial / VIN'],'2026-11-02');
  const group={...row,'Finance type':'Shared facility','Outstanding balance excl. VAT':'Shared facility'};
  assert.equal(financeCardDetails(group).position,'Shared facility');
  const visible=financeCardDetails(group,[{name:'Fleet',balance:400,date:'2026-11-01'}]);
  assert.match(visible.position,/Shared facility balance.*400/);
  assert.match(visible.expandedSummary,/Financed · Shared facility balance.*400/);
  assert.doesNotMatch(visible.expandedSummary,/outstanding/);
  assert.equal(visible.balanceAsAt,'1 Nov 2026');
  assert.ok(visible.facts.every(([field])=>field!=='Outstanding balance excl. VAT'));
});

test('finance disclosure filters report rows, summaries, editable fields and revision history on the server',async()=>{
  const answers={financeStatus:'Financed',financierName:'Farm Bank',financeCurrentOutstandingExVat:'987654',
    financeOriginalAmountExVat:'987654',financeMonthlyPaymentExVat:'987654',acquisitionCost:'987654',quote:'987654',
    balanceDate:'2026-12-01',quoteExpiry:'2026-12-31'};
  const asset={...item,isFinanced:true,specsJson:{...answers,financeType:'asset_specific'}};
  const db={query:async sql=>({rows:sql.includes('asset_paperwork_revisions') ? [{id:'1',asset_id:id,section:'finance',answers}] : []})};
  const data=load('lib/register-audience-data.ts',{'./db':{getDb:()=>db},
    './asset-register-db':{getAssetRegisterItemsByRefs:async()=>[asset]}});
  const report=flags=>data.buildAudienceReport('owner',[id],'Financier','2099-12-01',{token:'link',...flags});
  const hidden=await report({includeFinanceFigures:false});
  assert.ok(!JSON.stringify(hidden).includes('987654'));
  assert.ok(hidden.summary.every(row=>row.Metric!=='Assets with a recorded individual balance'));
  assert.equal(hidden.rows[0].Financier,'Farm Bank');
  assert.equal(hidden.rows[0]['Asset valuation excl. VAT'],undefined);
  const priced=await report({includeFinanceFigures:false,sharedValues:[{assetId:id,valueExVat:600000,replacementPriceExVat:840000}]});
  assert.equal(priced.rows[0]['Asset valuation excl. VAT'],600000);
  assert.equal(priced.rows[0]['Replacement price excl. VAT'],840000);
  assert.equal(priced.rows[0]['Outstanding balance excl. VAT'],undefined);
  const noReplacement=await report({sharedValues:[{assetId:id,valueExVat:0,replacementPriceExVat:null}]});
  assert.equal(noReplacement.rows[0]['Asset valuation excl. VAT'],0);
  assert.equal(noReplacement.rows[0]['Replacement price excl. VAT'],undefined);
  for (const flags of [{},{includeFinanceFigures:true}]) {
    assert.equal((await report(flags)).rows[0]['Outstanding balance excl. VAT'],'987654');
  }
  const root='../../../../../../../lib/';
  const handler=load('app/api/asset-share-links/[token]/assets/[assetId]/role-paperwork/route.ts',{
    [root+'register-share-access']:{registerShareAccess:async()=>({owner:'owner',user:{id:'recipient'},section:'finance',
      lead:{details:{includeFinanceFigures:false}}})},
    [root+'register-paperwork-db']:{readPaperwork:async()=>({answers,version:'1'}),savePaperwork:async(_owner,_id,_user,_section,patch)=>{
      Object.assign(answers,patch);return '1';
    }},
    [root+'db']:{getDb:()=>db},[root+'business-network-api']:{requireBusinessOrigin:()=>{}},
    [root+'external-lead-access']:{ExternalLeadAccessError:class extends Error{}},
  });
  const call=(action,patch)=>{
    const url='https://aim4price.test/role-paperwork?action='+action;
    const req=new Request(url,patch ? {method:'PUT',body:JSON.stringify({answers:patch,version:'1'})} : {});
    req.nextUrl=new URL(url);
    return handler[patch ? 'PUT' : 'GET'](req,{params:{assetId:id,token:'link'}});
  };
  const editor=await (await call('agreement')).json();
  assert.equal(editor.answers.financierName,'Farm Bank');
  assert.ok(!editor.allowedFields.includes('financeOriginalAmountExVat'));
  assert.ok(!JSON.stringify(editor).includes('987654'));
  assert.ok(!JSON.stringify(await (await call('history')).json()).includes('987654'));
  assert.equal((await call('balance')).status,403);
  assert.equal((await call('agreement',{financeOriginalAmountExVat:'1'})).status,403);
  const saved=await (await call('agreement',{financierName:'Updated bank'})).json();
  assert.equal(saved.answers.financierName,'Updated bank');
  assert.deepEqual(saved.allowedFields,editor.allowedFields);
  assert.ok(!JSON.stringify(saved).includes('987654'));
});

test('accounting grants follow the selected asset, recipient and action on reads and writes', async()=>{
  const lead={ownerId:'owner',details:{audience:'Accountant',roleActions:['classify','history']},share:{assets:[{assetId:id}]}};
  const viewer={access:'active',user:{id:'accountant'},recipientProfile:{accountType:'business',accountSubtype:'accounting-services'}};
  const scope=load('lib/register-share-access.ts',{'./guest-leads':{readLeadPage:async()=>lead},
    './external-lead-access':{externalLeadAccess:async()=>viewer,ExternalLeadAccessError:Error}});
  const access=(action,asset=id)=>scope.registerShareAccess('share',asset,action);
  assert.equal((await access('classify')).section,'accounting');
  for(const action of ['dispose','books','upload']) await assert.rejects(access(action));
  await assert.rejects(access('classify','other'));
  viewer.access='read-only';
  assert.equal((await access('history')).section,'accounting');
  await assert.rejects(access('classify'));
  viewer.recipientProfile.accountSubtype='licensing-services';
  await assert.rejects(access('history'));
});

test('accounting card uses the applicable dated record and keeps draft VAT separate',()=>{
  const {accountantCard,accountingRows}=load('lib/accountant-card.ts');
  const answers={treatment:'Fixed asset',assetClass:'Tractors',depreciates:'Yes',inUse:'Yes',bookDraft:'Yes',provisionalBookStatus:'Draft',
    provisionalCarrying:'500',provisionalCarryingVat:'Including VAT',method:'Units of production',estimatedUnits:'5000',unitName:'Hours'};
  const project=overrides=>audienceRow(item,'Accountant',{...answers,...overrides});
  const draft=accountantCard(project({}));
  assert.equal(draft.valueLabel,'Draft carrying amount');
  assert.match(draft.date,/Incl\. VAT/);
  const recorded=project({carrying:'0',bookDate:'2026-11-30',carryingVat:'No VAT',fullyDepreciated:'Yes'});
  const card=accountantCard(recorded);
  assert.equal(card.value,'R 0');
  assert.equal(card.date,'No VAT · 30 Nov 2026');
  assert.match(card.summary,/Fully depreciated · Still in use/);
  assert.doesNotMatch(accountantCard(project({carrying:'0'})).summary,/Fully depreciated/);
  assert.ok(accountingRows(recorded).more.some(fact=>fact.key==='Expected lifetime units' && fact.value==='5000'));
  assert.ok(!accountingRows(recorded).primary.some(fact=>fact.label==='Useful life'));
  for(const treatment of ['Expensed','Inventory']){
    const row=project({treatment,carrying:'0',accumulated:'100',disposition:'Disposed',disposalDate:'2026-11-01',proceeds:'0',proceedsVat:'No VAT'});
    assert.equal(accountantCard(row).value,treatment==='Inventory'?'R 0':'Not applicable');
    assert.ok(!accountingRows(row).primary.some(fact=>fact.label==='Accumulated depreciation'));
    assert.ok(accountingRows(row).more.some(fact=>fact.key==='Disposal proceeds' && fact.value==='R 0 · No VAT'));
  }
});
