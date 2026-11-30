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
