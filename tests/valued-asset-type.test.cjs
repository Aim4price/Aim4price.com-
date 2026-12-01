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
  const assetId = '10000000-0000-4000-8000-000000000001';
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
        ('${assetId}','owner','tractor','aim4price',7,'2024 Landini Super 110 + Front Loader',550000,1300,'{"serial":"ABC","approved_value_baseline":{"amount":550000}}',now()),
        ('legacy','owner','vehicle','aim4price',null,'Bakkie',250000,9000,'{}',now()),
        ('manual','owner','tools','manual',null,'Drill',1000,null,'{}',now());
    `);
    await db.exec(`ALTER TABLE asset_register_items ADD COLUMN replacement_price_used_ex_vat numeric,
      ADD COLUMN condition text, ADD COLUMN serial_number text,
      ADD COLUMN year_model integer, ADD COLUMN brand_name text, ADD COLUMN model_name text;
      UPDATE asset_register_items SET replacement_price_used_ex_vat=800000, condition='good', serial_number='ABC' WHERE id='${assetId}'`);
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
    const history = load(resolve('lib/asset-history-schema.ts'), { [resolve('lib/db.ts')]: mocks[resolve('lib/db.ts')] });
    await db.exec(history.ASSET_HISTORY_SCHEMA + history.ASSET_HISTORY_TRIGGERS);
    const store = load(resolve('lib/asset-register-db.ts'), mocks);
    mocks[resolve('lib/asset-register-db.ts')] = store;
    mocks['next/server'] = { NextResponse: Response };
    const { PATCH } = load(resolve('app/api/asset-register/route.ts'), mocks);
    const patch = (id, registerType) => PATCH({ json: async () => ({assetId:id, registerType}) });
    const read = async id => (await db.query('SELECT * FROM asset_register_items WHERE id=$1', [id])).rows[0];
    const before = await read(assetId);
    const change = await patch(assetId, 'vehicle');
    assert.equal(change.status, 200);
    assert.equal((await change.json()).item.kind, 'vehicle');
    const after = await read(assetId);
    assert.deepEqual(after, { ...before, updated_at:after.updated_at, kind:'vehicle',
      specs_json:{...before.specs_json, valuationAssetKind:'tractor'} });
    assert.equal((await store.getAssetRegisterItemById('owner',assetId)).kind, 'vehicle');
    await patch(assetId,'vehicle');
    assert.equal(debits, 1);
    assert.equal((await patch(assetId,'livestock')).status, 200);
    assert.equal((await read(assetId)).specs_json.stockAssetSubtype,'livestock');
    const edited = await store.updateAssetRegisterItem('owner', {
      assetId:assetId, kind:'stock', title:'Landini', value:550000,
      condition:null, hours:null, serialNumber:'', replacementPriceExVat:null,
      specsJson:{ usageBasis:'not_applicable', replacementPriceNotApplicable:true },
    });
    assert.equal(edited.kind,'stock');
    assert.equal(edited.hours,1300);
    assert.equal(edited.condition,'good');
    assert.equal(edited.serialNumber,'ABC');
    assert.equal(edited.replacementPriceExVat,800000);
    assert.equal(edited.specsJson.usageBasis,undefined);
    await patch(assetId,'stock');
    assert.equal((await read(assetId)).specs_json.stockAssetSubtype,'other_stock');
    await patch(assetId,'equipment');
    assert.equal((await read(assetId)).kind,'tractor');
    assert.equal((await patch('legacy','boat')).status,200);
    assert.equal((await read('legacy')).specs_json.valuationAssetKind,'vehicle');
    assert.equal((await patch(assetId,'invalid')).status,400);
    assert.equal((await patch('manual','vehicle')).status,409);
    const readHistory = async () => (await db.query(
      'SELECT id, category, before_data, after_data FROM asset_history_events WHERE owner_id=$1 AND asset_id=$2 ORDER BY created_at, id',
      [owner, assetId],
    )).rows;
    const originalHistory = await readHistory();
    assert.ok(originalHistory.length > 0);
    const saveManual = (id, registerType, manualValue, expectedUpdatedAtIso) => PATCH({json:async () => ({assetId:id, registerType, manualValue, expectedUpdatedAtIso})});
    const current = await store.getAssetRegisterItemById('owner', assetId);
    assert.equal((await saveManual(assetId, 'tools', 0, current.updatedAtIso)).status, 400);
    assert.equal((await saveManual(assetId, 'tools', 430000, before.updated_at.toISOString())).status, 409);
    assert.equal((await saveManual(assetId, 'tools', 430000, current.updatedAtIso)).status, 200);
    const manualHistory = await readHistory();
    assert.deepEqual(manualHistory.slice(0, -1), originalHistory);
    assert.equal(manualHistory.at(-1).category, 'values');
    const manual = await store.getAssetRegisterItemById('owner',assetId);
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
    assert.equal((await saveManual(assetId, 'tools', 430000, manual.updatedAtIso)).status, 200);
    assert.equal(debits, previousDebits);
    assert.equal((await saveManual(assetId, 'livestock', 430000, manual.updatedAtIso)).status, 200);
    assert.equal((await read(assetId)).specs_json.stockAssetSubtype, 'livestock');
    const farm = {sectorKey:'agricultural', familyKey:'tractors', familyLabel:'Tractors'};
    const options = [farm, {sectorKey:'motor', familyKey:'cars', familyLabel:'Cars'}];
    const serverMocks = {
      'account-profile': {getAccountProfile: async () => ({accountType:'owner', accountStatus:'active'})},
      'asset-options-db': {listConversionFamilies: async () => options},
      'asset-saleability': {}, 'server/save-valuation-saleability': {saveValuationSaleability: async () => undefined},
      'server-valuation': {}, 'admin-usage-events': {recordAdminUsageEventsSafely: async () => {}},
      'generic-valuation': {runGenericValuation: async input => ({
        sector:{id:1, key:input.sectorKey}, family:{id:2, key:input.familyKey, label:'Cars', usageMetricType:'km'},
        brand:{name:'Landini'}, typedModelName:input.typedModelName || 'Super 110', specsJson:{}, year:input.year, condition:'good',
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
      conversionAssetId:assetId, conversionMode:'change-asset-type', catalogModeUsed:'generic_specs',
      sectorKey:'motor', familyKey:'cars', brandSlug:'landini', year:2024, condition:'good',
      selectedMethod:'aim4price', reviewedValueExVat:465000, expectedUpdatedAtIso:(await store.getAssetRegisterItemById(owner,assetId)).updatedAtIso,
    };
    const value = overrides => POST({json: async () => ({...valuationRequest, ...overrides})});
    assert.equal((await value({conversionAssetId:''})).status, 400);
    assert.equal((await value({familyKey:'unsupported'})).status, 400);
    assert.equal((await value({reviewedValueExVat:400000})).status, 409);
    assert.equal((await db.query('SELECT id FROM valuation_runs')).rows.length, 1);
    const save = await value({});
    assert.equal(save.status, 200, await save.clone().text());
    const valued = await store.getAssetRegisterItemById(owner, assetId);
    assert.equal(valued.valuationRunId, 8);
    assert.equal(valued.value, 465000);
    assert.equal(valued.kind, 'vehicle');
    assert.equal(valued.title, manual.title, 'Keep a custom register name');
    assert.equal(valued.serialNumber, manual.serialNumber);
    assert.equal((await value({})).status, 409);
    // A second explicit update is allowed on an already valued asset.
    await db.query('UPDATE asset_register_items SET title=$2 WHERE id=$1', [assetId, '2024 Landini Super 110']);
    const beforeRevaluation = await store.getAssetRegisterItemById(owner, assetId);
    assert.equal((await value({expectedUpdatedAtIso: beforeRevaluation.updatedAtIso, year:2025, typedModelName:'Super 120'})).status, 200);
    assert.equal((await store.getAssetRegisterItemById(owner, assetId)).title, '2025 Landini Super 120');
    const finalHistory = await readHistory();
    assert.deepEqual(finalHistory.slice(0, manualHistory.length), manualHistory);
    assert.ok(finalHistory.some(event => event.category === 'values' && event.after_data.value === 465000));
    assert.equal((await db.query('SELECT id FROM valuation_runs')).rows.length, 3);
    assert.equal((await db.query('SELECT id FROM asset_register_items')).rows.length, 3);
    owner = 'someone-else';
    assert.equal((await patch(assetId,'property')).status,404);
    owner = '';
    assert.equal((await patch(assetId,'tools')).status,401);
    assert.equal((await read(assetId)).kind,'vehicle');
  } finally { await db.close(); }
});
