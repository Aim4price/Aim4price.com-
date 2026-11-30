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
  assert.equal(policy.accountAudience('business','unknown'),null);
});

test('renewal, agreement, quote, disposal and upload have disjoint write scopes',()=>{
  assert.ok(policy.actionFields('license','renew').includes('submissionDate'));
  assert.ok(!policy.actionFields('license','renew').includes('licenseRenewalDate'));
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
  assert.equal(audienceRow(item,'Accountant',{})['Carrying amount'],'Not recorded');
  const licence=audienceRow(item,'Licence renewal partner',{});
  assert.equal(licence.Status,'Expired');
  assert.ok(!Object.keys(licence).some(key=>/VAT|valu(e|ation)|amount/i.test(key)));
  assert.throws(()=>policy.validateAnswers('license',{submissionDate:'2026-02-30'}));
  assert.throws(()=>policy.validateAnswers('accounting',{carrying:'0'}));
  assert.equal(policy.validateAnswers('accounting',{carrying:'0',bookDate:'2026-11-30'}).carrying,'0');
});

test('dated carrying amounts use the last permissible snapshot, preserving earlier records and R0',async()=>{
  const pg=new PGlite();
  try {
    await pg.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await pg.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await pg.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await pg.exec('CREATE TABLE asset_accounting_values(owner_user_id text,asset_register_item_id uuid,carrying_value numeric,accumulated_depreciation numeric,as_at_date date,updated_at timestamptz);CREATE TABLE asset_accounting_value_snapshots(owner_user_id text,asset_register_item_id uuid,accounting_book_value numeric,accumulated_depreciation numeric,book_value_date date,created_at timestamptz DEFAULT now())');
    await pg.query('INSERT INTO asset_accounting_values VALUES ($1,$2,80,20,$3,now())',['owner',id,'2026-01-31']);
    await pg.query("INSERT INTO asset_accounting_value_snapshots VALUES ($1,$2,0,100,'2026-10-31',now()),($1,$2,65,35,'2026-03-31',now())",['owner',id]);
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>pg},'./register-paperwork-live':{},'./asset-history-schema':{}});
    assert.equal((await store.readBookFigures('owner',id,'2026-04-30')).carrying,'65');
    assert.equal((await store.readBookFigures('owner',id,'2026-10-31')).carrying,'0');
    assert.deepEqual(await store.readBookFigures('owner',id,'2025-12-31'),{});
    assert.deepEqual(await store.readBookFigures('other',id,'2026-10-31'),{});
  }finally{await pg.close();}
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
    const req=new Request('https://example.test',{method:'POST',body:JSON.stringify({date:'2026-11-30',audience:'Owner',ids:[id],...body})});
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
