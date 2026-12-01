const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
test('group finance reopens from every member, records one balance and rolls back failed edits', async () => {
  const pg = new PGlite();
  const ids = [1,2,3,4].map(i => '10000000-0000-4000-8000-00000000000'+i);
  const query=(sql,params)=>pg.query(sql,params);
  const db = {query,connect:async()=>({query,release(){}})};
  let fail = false;
  const {saveFinanceFacility,readFinanceFacility} = load('lib/register-finance-facility.ts',{
    './db':{getDb:()=>db}, './asset-register-db':{updateAssetRegisterItemStatusDetails: async (owner,input,client)=>{
      if (fail && input.assetId===ids[1]) throw Error('asset write failed');
      await client.query('UPDATE asset_register_items SET specs_json=specs_json || $3::jsonb WHERE user_id=$1 AND id=$2',[owner,input.assetId,input.specsJson]);
      return {id:input.assetId};
    }},
  });
  try {
    await pg.exec("CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,lifecycle_state text DEFAULT 'active',specs_json jsonb DEFAULT '{}')");
    const schema = fs.readFileSync('database/migrations/66-accounting-collaboration-foundation.sql','utf8');
    await pg.exec(schema.slice(schema.indexOf('create table if not exists public.asset_finance_agreements'),schema.indexOf('create table if not exists public.asset_accounting_value_snapshots')));
    for (const [i,id] of ids.entries()) await pg.query('INSERT INTO asset_register_items(id,user_id,title) VALUES($1,$2,$3)',[id,i===3?'other':'owner','Tractor '+i]);
    const input = {assetId:ids[0],specsJson:{financeReferenceNumber:'F123',financierName:'Bank'}};
    const selection = {members:ids.slice(0,3),balance:'500000',day:'2026-12-01',version:''};
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,members:[ids[0],ids[3]]}),/unavailable/);
    for (const id of ids) await pg.query('UPDATE asset_register_items SET specs_json=$2 WHERE id=$1',
      [id,{financeStatus:'yes',financeType:'bulk_group',financeReferenceNumber:'F123',financierName:'Bank'}]);
    const legacy = await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(legacy.members,selection.members);
    assert.equal(legacy.balance,'');
    await saveFinanceFacility('owner',input,{...selection,version:legacy.version});
    const first = await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(first.members,selection.members);
    assert.equal(Number(first.balance),500000);
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreement_snapshots')).rows.length,1);
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,balance:'0'}),/changed/);
    fail=true;
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,version:first.version,members:ids.slice(0,2),balance:'0'}),/asset write failed/);
    assert.deepEqual(await readFinanceFacility('owner',ids[0]),first);
    fail=false;
    await saveFinanceFacility('owner',input,{...selection,version:first.version,members:ids.slice(0,2),balance:'0'});
    const second=await readFinanceFacility('owner',ids[1]);
    assert.equal(second.id,first.id);
    assert.deepEqual(second.members,ids.slice(0,2));
    assert.equal(Number(second.balance),0);
    assert.equal((await readFinanceFacility('owner',ids[2])).id,'');
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreements')).rows.length,1);
    await pg.query("UPDATE asset_register_items SET specs_json=specs_json || '{\"financeStatus\":\"paid\"}'::jsonb WHERE id=$1",[ids[1]]);
    const afterSettlement = await readFinanceFacility('owner',ids[0]);
    assert.deepEqual(afterSettlement.members,[ids[0]]);
    await saveFinanceFacility('owner',input,{...selection,version:afterSettlement.version,members:[ids[0],ids[2]]});
    assert.equal((await pg.query("SELECT specs_json->>'financeStatus' AS status FROM asset_register_items WHERE id=$1",[ids[1]])).rows[0].status,'paid');
  } finally { await pg.close(); }
});
