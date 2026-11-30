const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

function load(file, mocks) {
  if (file in mocks) return mocks[file];
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => name.startsWith('.')
    ? load(resolve(dirname(file), name + '.ts'), mocks)
    : mocks[name] ?? require(name), exports);
  return exports;
}

test('register category and valuation method changes persist on the owned asset with revision checks', async () => {
  const db = new PGlite();
  let owner = 'owner';
  let debits = 0;
  try {
    await db.exec(`
      CREATE TABLE equipment_families(id bigint, family_key text, family_label text, usage_metric_type text, is_propelled boolean);
      CREATE TABLE valuation_runs(id bigint, user_id text, equipment_family_id bigint, typed_model_name text,
        normalized_typed_model_name text, specs_json jsonb, brand_name text, model_name text);
      CREATE TABLE asset_register_items(id text, user_id text, kind text, selected_method text, valuation_run_id bigint,
        title text, value numeric, hours int, specs_json jsonb, updated_at timestamptz DEFAULT now());
      INSERT INTO valuation_runs VALUES (7,'owner',null,'Super 110',null,'{}','Landini','Super 110');
      INSERT INTO asset_register_items VALUES
        ('a','owner','tractor','aim4price',7,'2024 Landini Super 110 + Front Loader',550000,1300,'{"serial":"ABC","approved_value_baseline":{"amount":550000}}',now()),
        ('legacy','owner','vehicle','aim4price',null,'Bakkie',250000,9000,'{}',now()),
        ('manual','owner','tools','manual',null,'Drill',1000,null,'{}',now());
    `);
    await db.exec(`ALTER TABLE asset_register_items ADD COLUMN replacement_price_used_ex_vat numeric,
      ADD COLUMN condition text, ADD COLUMN serial_number text;
      UPDATE asset_register_items SET replacement_price_used_ex_vat=800000, condition='good', serial_number='ABC' WHERE id='a'`);
    const client = { query: (...args) => db.query(...args), release() {} };
    const mocks = Object.fromEntries(Object.entries({
      'db': { getDb: () => ({ ...client, connect: async () => client }) },
      'asset-registers': { ensureAssetRegisterTables: async () => {} },
      'asset-history-schema': { installAssetHistoryTriggers: async () => {} },
      'business-credits': { spendBusinessCredit: async () => { debits++; } },
      'auth-session': { isOwnerAppSession: () => false, isAdminSupportSession: () => false, getServerSession: async () => owner ? {user:{id:owner}} : null },
      'asset-register-account-access': { getAssetRegisterAccountAccess: async () => ({}) },
      'asset-depreciation-timeline': { captureAssetDepreciationLogEntry: async () => {} }, 'fuel-ledger': {}, 'asset-register-alerts': {}, 'admin-usage-events': {},
      'asset-groups': {}, 'asset-lifecycle': {}, 'owner-workspace-access': {}, 'asset-register-uploads': {},
    }).map(([file, mock]) => [resolve('lib', file + '.ts'), mock]));
    const store = load(resolve('lib/asset-register-db.ts'), mocks);
    mocks[resolve('lib/asset-register-db.ts')] = store;
    mocks['next/server'] = { NextResponse: Response };
    const { PATCH } = load(resolve('app/api/asset-register/route.ts'), mocks);
    const patch = (id, registerType) => PATCH({ json: async () => ({assetId:id, registerType}) });
    const read = async id => (await db.query('SELECT * FROM asset_register_items WHERE id=$1', [id])).rows[0];
    const before = await read('a');
    const change = await patch('a', 'vehicle');
    assert.equal(change.status, 200);
    assert.equal((await change.json()).item.kind, 'vehicle');
    const after = await read('a');
    assert.deepEqual(after, { ...before, updated_at:after.updated_at, kind:'vehicle',
      specs_json:{...before.specs_json, valuationAssetKind:'tractor'} });
    assert.equal((await store.getAssetRegisterItemById('owner','a')).kind, 'vehicle');
    await patch('a','vehicle');
    assert.equal(debits, 1);
    assert.equal((await patch('a','livestock')).status, 200);
    assert.equal((await read('a')).specs_json.stockAssetSubtype,'livestock');
    const edited = await store.updateAssetRegisterItem('owner', {
      assetId:'a', kind:'stock', title:'Landini', value:550000,
      condition:null, hours:null, serialNumber:'', replacementPriceExVat:null,
      specsJson:{ usageBasis:'not_applicable', replacementPriceNotApplicable:true },
    });
    assert.equal(edited.kind,'stock');
    assert.equal(edited.hours,1300);
    assert.equal(edited.condition,'good');
    assert.equal(edited.serialNumber,'ABC');
    assert.equal(edited.replacementPriceExVat,800000);
    assert.equal(edited.specsJson.usageBasis,undefined);
    await patch('a','stock');
    assert.equal((await read('a')).specs_json.stockAssetSubtype,'other_stock');
    await patch('a','equipment');
    assert.equal((await read('a')).kind,'tractor');
    assert.equal((await patch('legacy','boat')).status,200);
    assert.equal((await read('legacy')).specs_json.valuationAssetKind,'vehicle');
    assert.equal((await patch('a','invalid')).status,400);
    assert.equal((await patch('manual','vehicle')).status,409);
    const saveManual = (id, registerType, manualValue, expectedUpdatedAtIso) => PATCH({json:async () => ({assetId:id, registerType, manualValue, expectedUpdatedAtIso})});
    const current = await store.getAssetRegisterItemById('owner', 'a');
    assert.equal((await saveManual('a', 'tools', 0, current.updatedAtIso)).status, 400);
    assert.equal((await saveManual('a', 'tools', 430000, before.updated_at.toISOString())).status, 409);
    assert.equal((await saveManual('a', 'tools', 430000, current.updatedAtIso)).status, 200);
    const manual = await store.getAssetRegisterItemById('owner','a');
    assert.equal(manual.kind, 'tools');
    assert.equal(manual.selectedMethod, 'manual');
    assert.equal(manual.valuationRunId, null);
    assert.equal(manual.value, 430000);
    assert.equal(manual.hours, current.hours);
    assert.equal(manual.serialNumber, current.serialNumber);
    assert.equal(manual.title, current.title);
    assert.equal(manual.replacementPriceExVat, current.replacementPriceExVat);
    assert.equal(manual.specsJson.approved_value_baseline, undefined);
    assert.equal((await db.query('SELECT id FROM valuation_runs WHERE id=7')).rows.length, 1);
    assert.equal((await db.query('SELECT id FROM asset_register_items')).rows.length, 3);
    const previousDebits = debits;
    assert.equal((await saveManual('a', 'tools', 430000, manual.updatedAtIso)).status, 200);
    assert.equal(debits, previousDebits);
    assert.equal((await saveManual('a', 'livestock', 430000, manual.updatedAtIso)).status, 200);
    assert.equal((await read('a')).specs_json.stockAssetSubtype, 'livestock');
    const farm = {sectorKey:'agricultural', familyKey:'tractors', familyLabel:'Tractors'};
    const options = [farm, {sectorKey:'motor', familyKey:'cars', familyLabel:'Cars'}];
    const serverMocks = {
      'account-profile': {getAccountProfile: async () => ({accountType:'owner', accountStatus:'active'})},
      'asset-options-db': {listConversionFamilies: async () => options},
      'asset-saleability': {}, 'server/save-valuation-saleability': {saveValuationSaleability: async () => undefined},
      'server-valuation': {}, 'admin-usage-events': {recordAdminUsageEventsSafely: async () => {}},
      'generic-valuation': {runGenericValuation: async input => ({
        sector:{id:1, key:input.sectorKey}, family:{id:2, key:input.familyKey, label:'Cars', usageMetricType:'km'},
        brand:{name:'Landini'}, typedModelName:'Super 110', specsJson:{}, year:2024, condition:'good',
        usageAmount:100, replacementPriceUsedExVat:800000, aim4priceValueExVat:465000,
      })},
      'valuation-runs': {saveGenericValuationRunFromResult: async (_input, transaction) => {
        assert.equal(transaction, client);
        const id = (await transaction.query('SELECT max(id)::integer + 1 AS next FROM valuation_runs')).rows[0].next;
        await transaction.query('INSERT INTO valuation_runs (user_id,id,specs_json) VALUES ($1,$2,$3)', [owner,id,{}]);
        return {runId:id, selectedValueExVat:465000, createdAtIso:new Date().toISOString()};
      }},
    };
    Object.assign(mocks, Object.fromEntries(Object.entries(serverMocks).map(([file, mock]) => [resolve('lib', file + '.ts'), mock])));
    const { POST } = load(resolve('app/api/valuation-runs/route.ts'), mocks);
    const valuationRequest = {
      conversionAssetId:'a', conversionMode:'change-asset-type', catalogModeUsed:'generic_specs',
      sectorKey:'motor', familyKey:'cars', brandSlug:'landini', year:2024, condition:'good',
      selectedMethod:'aim4price', reviewedValueExVat:465000, expectedUpdatedAtIso:(await store.getAssetRegisterItemById(owner,'a')).updatedAtIso,
    };
    const value = overrides => POST({json: async () => ({...valuationRequest, ...overrides})});
    assert.equal((await value({conversionAssetId:''})).status, 400);
    assert.equal((await value({familyKey:'unsupported'})).status, 400);
    assert.equal((await value({reviewedValueExVat:400000})).status, 409);
    assert.equal((await db.query('SELECT id FROM valuation_runs')).rows.length, 1);
    const save = await value({});
    assert.equal(save.status, 200, await save.clone().text());
    const valued = await store.getAssetRegisterItemById(owner, 'a');
    assert.equal(valued.valuationRunId, 8);
    assert.equal(valued.value, 465000);
    assert.equal(valued.kind, 'vehicle');
    assert.equal(valued.title, manual.title);
    assert.equal(valued.serialNumber, manual.serialNumber);
    assert.equal((await value({})).status, 409);
    // A second explicit update is allowed on an already valued asset.
    assert.equal((await value({expectedUpdatedAtIso: valued.updatedAtIso})).status, 200);
    assert.equal((await db.query('SELECT id FROM valuation_runs')).rows.length, 3);
    assert.equal((await db.query('SELECT id FROM asset_register_items')).rows.length, 3);
    owner = 'someone-else';
    assert.equal((await patch('a','property')).status,404);
    owner = '';
    assert.equal((await patch('a','tools')).status,401);
    assert.equal((await read('a')).kind,'vehicle');
  } finally { await db.close(); }
});
