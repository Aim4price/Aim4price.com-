const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');
function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => name in mocks ? mocks[name] : ['./asset-history-schema','./maintenance-asset-lifecycle','./operational-asset'].includes(name)?load(`lib/${name.slice(2)}.ts`,{'./db':mocks['./db']}):require(name), exports);
  return exports;
}
const seedModule = load('lib/maintenance-catalogue-seed.ts');
const seed = seedModule.maintenanceCatalogueSeed;
const shared = load('lib/maintenance-catalogue.ts', { './maintenance-catalogue-seed': seedModule });
const basic = key => ({ specsJson: { basic_catalogue_release: 'basic_ballpark_20260907_v1', basic_catalogue: { familyKey: key } } });
const get = asset => shared.resolveMaintenanceChecklist(asset);

test('all 713 Basic and 134 Advanced families resolve to populated explicit checklists', () => {
  shared.validateMaintenanceCatalogue(seed);
  assert.equal(seed.families.filter(f => f.source === 'basic').length, 713);
  assert.equal(seed.families.filter(f => f.source === 'advanced').length, 134);
  for (const f of seed.families) {
    const c = get({ maintenanceIdentity: { source: f.source, sector: f.sector, release: f.release, familyKey: f.familyKey, familyId: f.familyId } });
    assert.equal(c.matched, true, shared.familyAssignmentKey(f));
    assert.notEqual(c.profileKey, 'general'); assert.ok(c.items.length > 0);
  }
});
test('saved nested Basic identity takes priority over an unrelated Advanced tractor ID', () => {
  const c = get({ ...basic('plough'), equipmentFamilyId: 38, equipmentFamilyKey: 'tractors', sectorId: 1 });
  assert.equal(c.profileKey, 'plough'); assert.equal(c.family.source, 'basic');
  assert.ok(c.items.some(i => i.id === 'ploughshares'));
  assert.ok(!c.items.some(i => i.id === 'engine_oil'));
  assert.equal(get({ specsJson: { basic_family_key: 'plough', basic_catalogue_release: 'basic_ballpark_20260907_v1' } }).profileKey, 'plough');
  assert.equal(get({ equipmentFamilyId: 114 }).profileKey, 'plough');
  assert.equal(get({ equipmentFamilyId: 115 }).profileKey, 'chisel_plough');
});
test('tractor attachments, mounted/trailed sprayers and electric equipment stay distinct', () => {
  assert.ok(!get(basic('mounted_tractor_grader')).items.some(i => i.id === 'engine_oil'));
  assert.ok(get(basic('compact_tractor')).items.some(i => i.id === 'oil_filter'));
  assert.ok(get(basic('articulated_tractor')).items.some(i => i.id === 'articulation_joint'));
  assert.ok(get(basic('trailed_boom_sprayer')).items.some(i => i.id === 'drawbar'));
  assert.ok(!get(basic('mounted_boom_sprayer')).items.some(i => i.id === 'drawbar'));
  assert.ok(get(basic('self_propelled_sprayer')).items.some(i => i.id === 'engine_oil'));
  assert.ok(!get(basic('electric_counterbalance_forklift')).items.some(i => i.id === 'fuel_filters'));
  assert.ok(!get(basic('battery_energy_storage_unit')).items.some(i => i.id === 'oil_filter'));
});
test('unknown, wrong-sector and ambiguous identities never guess from an asset title', () => {
  assert.equal(get({ title: 'Tractor', kind: 'tractor' }).profileKey, 'general');
  assert.equal(get({ ...basic('not_in_catalogue'), equipmentFamilyId: 38 }).profileKey, 'general');
  assert.equal(get({ specsJson: { basic_catalogue_release: 'future_release', basic_catalogue: { familyKey: 'plough' } } }).profileKey, 'general');
  assert.equal(get({ equipmentFamilyKey: 'trailers' }).profileKey, 'general');
  assert.equal(get({ equipmentFamilyId: 38, sectorId: 4 }).profileKey, 'general');
  assert.equal(get(null).matched, false);
});
test('completion snapshots survive renaming and serialisation for offline sync', () => {
  const c = get(basic('compact_tractor'));
  const work = shared.buildMaintenanceWorkSnapshot(c, 'serviced', ['Oil filter']);
  const payload = JSON.parse(JSON.stringify([work]));
  const next = structuredClone(seed); next.profiles.find(p => p.key === c.profileKey).items.find(i => i.id === 'oil_filter').serviceLabel = 'New wording';
  shared.validateMaintenanceCatalogue(next);
  assert.deepEqual(shared.validateMaintenanceWork(payload), JSON.parse(JSON.stringify([work])));
  assert.equal(work.items[0].label, 'Oil filter'); assert.equal(work.items[0].action, 'serviced');
  assert.equal(shared.validateMaintenanceWork(undefined), null);
});
test('imports reject missing assignments, duplicate labels, broken profiles and oversized work', () => {
  const dropped = structuredClone(seed); dropped.families.pop(); assert.throws(() => shared.validateMaintenanceCatalogue(dropped), /Keep every/);
  const duplicate = structuredClone(seed); duplicate.profiles[0].items.push({ ...duplicate.profiles[0].items[0] }); assert.throws(() => shared.validateMaintenanceCatalogue(duplicate), /unique/);
  const broken = structuredClone(seed); broken.families[0].profileKey = 'missing'; assert.throws(() => shared.validateMaintenanceCatalogue(broken), /unknown checklist/);
  assert.throws(() => shared.validateMaintenanceWork(Array(13).fill({})), /Invalid/);
  assert.throws(() => shared.validateMaintenanceWork([{ version: 1, family: { source: 'admin' }, mode: 'serviced', profileKey: 'general', items: [] }]), /Invalid/);
});
test('Admin saves persist a complete catalogue and reject stale versions', async () => {
  const pg = new PGlite();
  // PGlite is single-connection. PostgreSQL's transaction advisory lock is tested
  // by the production query; this adapter skips only that unsupported primitive.
  const query = (sql, params) => sql.includes('pg_advisory_xact_lock') ? Promise.resolve({ rows: [] }) : params?pg.query(sql,params):pg.exec(sql).then(r=>r.at(-1));
  const db = { query, connect: async () => ({ query, release() {} }) };
  const mod = load('lib/maintenance-catalogue-db.ts', { './db': { getDb: () => db }, './maintenance-catalogue-seed': seedModule, './maintenance-catalogue': shared });
  try {
    assert.deepEqual(await mod.getMaintenanceCatalogue(), seed);
    const next = structuredClone(seed); next.profiles[0].label = 'Edited tractors';
    const saved = await mod.saveMaintenanceCatalogue(next, 1, 'admin-user');
    assert.equal(saved.version, 2); assert.equal((await mod.getMaintenanceCatalogue()).profiles[0].label, 'Edited tractors');
    await assert.rejects(mod.saveMaintenanceCatalogue(seed, 1, 'stale-user'), /Catalogue changed/);
    const audit = await pg.query('select version, updated_by from maintenance_catalogue');
    assert.deepEqual(audit.rows, [{ version: 2, updated_by: 'admin-user' }]);
  } finally { await pg.close(); }
});

test('Admin catalogue writes require admin identity, same origin and a valid import', async () => {
  const { NextRequest } = require('next/server');
  let user = null, writes = 0;
  const route = load('app/api/admin/maintenance-catalogue/route.ts', {
    '../../../../lib/trusted-request-origin': load('lib/trusted-request-origin.ts'),
    '../../../../lib/auth-session': { getAnyServerSession: async () => user ? { user } : null },
    '../../../../lib/account-constants': { isAim4priceAdminEmail: email => email === 'admin@example.invalid' },
    '../../../../lib/maintenance-catalogue-db': { getMaintenanceCatalogue: async () => seed, saveMaintenanceCatalogue: async input => { shared.validateMaintenanceCatalogue(input); writes++; return input; } },
  });
  const request = (origin = 'https://www.aim4price.com', catalogue = seed) => new NextRequest('https://www.aim4price.com/api/admin/maintenance-catalogue', { method: 'PUT', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ catalogue, expectedVersion: 1 }) });
  assert.equal((await route.GET()).status, 403); assert.equal((await route.PUT(request())).status, 403);
  user = { id: 'owner', email: 'owner@example.invalid' }; assert.equal((await route.PUT(request())).status, 403);
  user = { id: 'admin', email: 'admin@example.invalid' }; assert.equal((await route.PUT(request('https://attacker.example'))).status, 403);
  assert.equal((await route.PUT(request('https://www.aim4price.com', {}))).status, 400); assert.equal(writes, 0);
  assert.equal((await route.PUT(request())).status, 200); assert.equal(writes, 1);
});

test('actual maintenance SQL saves snapshots, preserves them on retry and leaves recurring work empty', async (t) => {
  const pg = new PGlite();
  const owner = 'owner-one'; const assetId = '11111111-1111-4111-8111-111111111111';
  const query = (sql, params) => /create extension if not exists pgcrypto/.test(sql) ? Promise.resolve({ rows: [] }) : params?pg.query(sql,params):pg.exec(sql).then(r=>r.at(-1));
  const db = { query, connect: async () => ({ query, release() {} }) };
  await pg.exec(`create table asset_register_items(id uuid primary key,user_id text,title text,kind text,hours numeric,specs_json jsonb,equipment_family_id bigint,sector_id bigint);
    create table equipment_families(id bigint primary key,family_key text,family_label text,sector_id bigint);
    create table valuation_runs(id bigint primary key,equipment_family_id bigint,specs_json jsonb);
    create table equipment_models(id bigint primary key,equipment_family_id bigint);
    create table owner_app_users(id uuid primary key,display_name text);
    create table asset_scan_events(id uuid primary key,created_at timestamptz);
    insert into equipment_families values(38,'tractors','Tractors',1);
    insert into asset_register_items values('${assetId}','${owner}','Test tractor','tractor',100,'{}',38,1);`);
  const asset = { id: assetId, title: 'Test tractor', userId: owner, kind: 'tractor', hours: 100, equipmentFamilyId: 38, sectorId: 1, specsJson: {} };
  const mod = load('lib/asset-maintenance.ts', {
    './asset-display-details': require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
    './db': { getDb: () => db }, './maintenance-catalogue': shared, './average-usage-math': load('lib/average-usage-math.ts'),
    './asset-register-db': { getAssetRegisterItemById: async (user, id) => user === owner && id === assetId ? asset : null },
    './asset-registers': {}, './asset-usage': load('lib/asset-usage.ts'),
    './owner-app': { ensureOwnerAppTables: async () => {}, listOwnerAppUsers: async () => [] }, './scan-assets': {},
    './database-schema-readiness': { isDatabaseSchemaReady: async f => { try { await f(); return true; } catch { return false; } } },
  });
  try {
    const work = JSON.parse(JSON.stringify([shared.buildMaintenanceWorkSnapshot(get({equipmentFamilyId:38}), 'checked', ['Oil filter'])]));
    const input = { assetId, maintenanceType: 'checkup', sourceScanEventId: '22222222-2222-4222-8222-222222222222', completedNotes: 'Checked\nChecked items: Oil filter', completedBy: 'Tester', maintenanceWork: work };
    const first = await mod.recordStandaloneAssetMaintenanceCompletion(owner, input);
    assert.deepEqual(first.maintenanceWork, work);
    const retry = await mod.recordStandaloneAssetMaintenanceCompletion(owner, { ...input, maintenanceWork: [] });
    assert.equal(retry.id, first.id); assert.deepEqual(retry.maintenanceWork, work);
    await assert.rejects(mod.recordStandaloneAssetMaintenanceCompletion('other-owner', input), /ASSET_NOT_FOUND/);
    const scheduledId = '33333333-3333-4333-8333-333333333333';
    await pg.query(`insert into asset_maintenance_records(id,user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,due_date,recurring_enabled,recurring_interval_value,recurring_interval_unit) values($1,$2,$3,'checkup','date','upcoming','Check',current_date,true,1,'months')`, [scheduledId, owner, assetId]);
    const result = await mod.completeAssetMaintenanceRecord(owner, scheduledId, { completedNotes: input.completedNotes, completedBy: 'Tester', maintenanceWork: work, continueSchedule: true });
    assert.deepEqual(result.completed.maintenanceWork, work); assert.ok(result.nextRecord); assert.equal(result.nextRecord.maintenanceWork, null);
    const again = await mod.completeAssetMaintenanceRecord(owner, scheduledId, { maintenanceWork: [], continueSchedule: false });
    assert.deepEqual(again.completed.maintenanceWork, work);
    assert.equal((await pg.query('select count(*)::int as n from asset_maintenance_records where generated_from_maintenance_id=$1', [scheduledId])).rows[0].n, 1);
    const endedId = '44444444-4444-4444-8444-444444444444';
    await pg.query(`insert into asset_maintenance_records(id,user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,due_date,recurring_enabled,recurring_interval_value,recurring_interval_unit) values($1,$2,$3,'checkup','date','upcoming','Check',current_date,true,1,'months')`, [endedId, owner, assetId]);
    await assert.rejects(mod.completeAssetMaintenanceRecord(owner, endedId, { continueSchedule: 'false' }), /COMPLETION_SCHEDULE_CHOICE_INVALID/);
    await assert.rejects(mod.completeAssetMaintenanceRecord('other-owner', endedId, { continueSchedule: false }), /MAINTENANCE_NOT_FOUND/);
    const customWork = JSON.parse(JSON.stringify([shared.buildCustomMaintenanceWorkSnapshot(get({equipmentFamilyId:38}), 'checked', ['Checked custom guard'])]));
    const historical = await mod.recordStandaloneAssetMaintenanceCompletion(owner, { ...input, sourceScanEventId: '55555555-5555-4555-8555-555555555555', completedAt: '2026-01-10', completedUsage: 50, maintenanceWork: customWork });
    assert.equal(historical.completedUsage, 50);
    const unchanged = await mod.getAssetMaintenanceRecordById(owner, endedId);
    assert.equal(unchanged.status, 'upcoming');
    assert.equal(unchanged.recurringEnabled, true);
    const ended = await mod.completeAssetMaintenanceRecord(owner, endedId, { completedNotes: input.completedNotes, completedBy: 'Tester', maintenanceWork: customWork, continueSchedule: false });
    assert.equal(ended.completed.status, 'done');
    assert.equal(ended.completed.recurringEnabled, false);
    assert.equal(ended.nextRecord, null);
    assert.deepEqual(ended.completed.maintenanceWork, customWork);
    // A retry from an older client, or one with a changed choice, must not restart the schedule.
    for (const retryInput of [{}, { continueSchedule: true }]) {
      const replay = await mod.completeAssetMaintenanceRecord(owner, endedId, retryInput);
      assert.equal(replay.nextRecord, null);
      assert.deepEqual(replay.completed.maintenanceWork, customWork);
    }
    assert.equal((await pg.query('select count(*)::int as n from asset_maintenance_records where generated_from_maintenance_id=$1', [endedId])).rows[0].n, 0);
    // Removing maintenance preserves its details and includes it only in report queries.
    await assert.rejects(mod.cancelAssetMaintenanceRecord('other-owner', endedId), /MAINTENANCE_NOT_FOUND/);
    await mod.cancelAssetMaintenanceRecord(owner, endedId);
    assert.ok(!(await mod.listAssetMaintenanceRecords(owner)).some(record => record.id === endedId));
    const retained = (await mod.listAssetMaintenanceRecords(owner, { includeCancelled: true })).find(record => record.id === endedId);
    assert.equal(retained.status, 'cancelled');
    assert.deepEqual(retained.maintenanceWork, customWork);
    assert.ok(retained.completedAtIso);
    assert.ok(!(await mod.listAssetMaintenanceRecords('other-owner', { includeCancelled: true })).some(record => record.id === endedId));
    // The same saved schedule must use the latest asset meter on every read.
    const meterId = '66666666-6666-4666-8666-666666666666';
    await pg.query(`insert into asset_maintenance_records(id,user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,due_usage,usage_metric) values($1,$2,$3,'service','usage','upcoming','Meter service',1000,'hours')`, [meterId, owner, assetId]);
    for (const [reading, remaining, status] of [[100,900,'upcoming'],[980,20,'due_soon'],[1000,0,'due'],[1010,-10,'overdue']]) {
      await pg.query('update asset_register_items set hours=$1 where id=$2', [reading, assetId]);
      const card = await mod.getAssetMaintenanceRecordById(owner, meterId);
      assert.equal(card.currentUsage, reading);
      assert.equal(card.remainingUsage, remaining);
      assert.equal(card.computedStatus, status);
    }
    await pg.query('update asset_register_items set hours=980,specs_json=$1 where id=$2',[JSON.stringify({trackingUsage:{source:'Average usage',enabled:true,estimated:true,metric:'hours',baselineValue:900,dailyUsage:10,workingDays:[1,2,3,4,5]}}),assetId]);
    const forecast = await mod.getAssetMaintenanceRecordById(owner,meterId);
    assert.equal(forecast.currentUsage,900);
    assert.equal(forecast.estimatedUsage,980);
    assert.equal(forecast.remainingUsage,20);
    assert.match(forecast.computedStatusLabel,/Estimated/);
    assert.match(forecast.estimatedDueDate,/^\d{4}-\d{2}-\d{2}$/);
    await pg.query("update asset_register_items set specs_json=jsonb_set(specs_json,'{trackingUsage,enabled}','false') where id=$1",[assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).estimatedDueDate,null);
    await pg.query("update asset_maintenance_records set due_usage=20000, usage_metric='km' where id=$1", [meterId]);
    await pg.query("update asset_register_items set kind='vehicle', hours=null, specs_json=$1 where id=$2", [JSON.stringify({usage_metric:'km',km:18500}),assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).remainingUsage,1500);
    await pg.query("update asset_register_items set specs_json=$1 where id=$2", [JSON.stringify({usage_metric:'km',km:19250}),assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).remainingUsage,750);
    await pg.query("update asset_maintenance_records set trigger_type='date',due_date='2026-09-20',alert_before_value=2 where id=$1", [meterId]);
    t.mock.timers.enable({apis:['Date'],now:new Date('2026-09-16T21:59:00Z').getTime()});
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,4);
    t.mock.timers.tick(60000); // Midnight in South Africa, still 16 September UTC.
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,3);
    t.mock.timers.tick(3*86400000);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).computedStatus,'due');
    t.mock.timers.tick(86400000);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,-1);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).computedStatus,'overdue');
    t.mock.timers.reset();


  } finally { await pg.close(); }
});

test('scan insertion and history queries retain checklist snapshots without changing old notes', async () => {
  const pg = new PGlite();
  const assetId = '11111111-1111-4111-8111-111111111111';
  const work = JSON.parse(JSON.stringify([shared.buildMaintenanceWorkSnapshot(get(basic('plough')), 'checked', ['Ploughshares'])]));
  await pg.exec(`create table asset_scan_events(id uuid primary key default gen_random_uuid(),asset_id uuid,actor_type text,operator_name text,hours numeric,fuel_percent integer,condition text,note text,maintenance_work jsonb,photo_urls jsonb,latitude double precision,longitude double precision,location_text text,client_event_id text,client_captured_at timestamptz,synced_at timestamptz,gps_accuracy_meters double precision,field_manager_id uuid,field_manager_display_name text,field_manager_session_id text,asset_usage_reading numeric,asset_usage_metric text,source_type text,source_label text,created_at timestamptz,maintenance_noted_at timestamptz);`);
  try {
    const source = fs.readFileSync('lib/scan-assets.ts','utf8');
    const insert = source.slice(source.indexOf('const insertedEvent =')).match(/`([\s\S]*?)`/)[1];
    const result = await pg.query(insert, [assetId,'owner_session','Tester',null,null,null,'Checked\nChecked items: Ploughshares','[]',-25.7,28.2,'GPS','event-one',null,10,null,null,null,null,'percentage','asset_qr_scan','QR Scan',JSON.stringify(work)]);
    assert.deepEqual(result.rows[0].maintenance_work,work);
    const scan = load('lib/scan-assets.ts', {
      './asset-display-details': require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
      './scan-current-inputs': load('lib/scan-current-inputs.ts'),
      './db': { getDb: () => pg }, './maintenance-catalogue': shared,
      './asset-display-title': {}, './asset-owner-resolver': {}, './asset-register-uploads': {MAX_ASSET_REGISTER_PHOTOS:12},
      './asset-usage': {}, './fuel-ledger': {ensureFuelLedgerTables:async()=>{}}, './account-profile': {}, './asset-depreciation-timeline': {}, './usage-readings': {toFiniteNumberOrNull:v=>v==null?null:Number(v)},
    });
    const history = await scan.listCompletedMaintenanceScanEventsForAssets([assetId]);
    assert.equal(history.length,1);assert.deepEqual(history[0].maintenanceWork,work);assert.match(history[0].sourceNote,/Ploughshares/);
    const latest = await scan.attachLatestMaintenanceStatusToAssets([{id:assetId}]);
    assert.deepEqual(latest[0].latestMaintenanceStatus.maintenanceWork,work);
  } finally { await pg.close(); }
});

test('specialist family choices exclude unrelated components in both catalogues', () => {
  const ids = asset => get(asset).items.map(i => i.id);
  for (const asset of [basic('mounted_tractor_tree_shaker'), {equipmentFamilyId: 51}]) {
    assert.ok(ids(asset).includes('clamp_pads'));
    assert.ok(!ids(asset).includes('cutting_and_picking_parts'));
  }
  for (const asset of [basic('disc_harrow'), {equipmentFamilyId: 118}]) {
    assert.ok(ids(asset).includes('discs'));
    assert.ok(!ids(asset).includes('points_and_tines'));
  }
  assert.ok(ids(basic('refrigerated_truck')).includes('refrigeration_unit'));
  assert.ok(!ids(basic('vehicle_diagnostic_scanner')).includes('lenses_and_optics'));
  assert.ok(ids(basic('vehicle_diagnostic_scanner')).includes('diagnostic_cable'));
  assert.ok(!ids(basic('golf_cart')).includes('cabin_filter'));
  assert.ok(!ids(basic('mobile_scaffold_tower')).includes('emergency_lowering'));
  assert.ok(ids(basic('two_post_vehicle_lift')).includes('safety_locks'));
  assert.ok(!ids(basic('air_receiver')).includes('drive_mechanism'));
  assert.ok(!ids(basic('plastic_mulch_layer')).includes('seed_meters'));
});

test('inspection choices focus on safety while service choices retain consumables', () => {
  const tractor = get(basic('compact_tractor'));
  const checks = shared.checklistOptions(tractor, 'checked');
  const service = shared.checklistOptions(tractor, 'serviced');
  assert.ok(checks.some(i => /brake/i.test(i.label)));
  assert.ok(checks.some(i => /lights/i.test(i.label)));
  assert.ok(!checks.some(i => i.id === 'oil_filter' || i.id === 'engine_oil'));
  assert.ok(service.some(i => i.id === 'oil_filter'));
  assert.ok(!service.some(i => i.id === 'pto_guards'));
  const plough = shared.checklistOptions(get(basic('plough')), 'checked');
  assert.ok(!plough.some(i => /horn|seat belt/i.test(i.label)));
  const selection = checks.find(i => i.id === 'inspection_lights');
  const snapshot = shared.buildMaintenanceWorkSnapshot(tractor, 'checked', [selection.label]);
  assert.equal(snapshot.items[0].id, selection.id);
  assert.equal(shared.validateMaintenanceWork([snapshot])[0].items[0].action, 'checked');
});

test('manual items save as structured work without requiring preset selections', () => {
  const checklist = get(basic('compact_tractor'));
  const work = shared.buildCustomMaintenanceWorkSnapshot(checklist, 'serviced', [' Replaced custom hose ', 'Replaced custom hose']);
  const restored = shared.validateMaintenanceWork(JSON.parse(JSON.stringify([work])));
  assert.equal(restored[0].items.length, 1);
  assert.equal(restored[0].items[0].label, 'Replaced custom hose');
  assert.equal(restored[0].items[0].action, 'serviced');
  assert.throws(() => shared.buildCustomMaintenanceWorkSnapshot(checklist, 'checked', ['x'.repeat(161)]));
  assert.throws(() => shared.buildCustomMaintenanceWorkSnapshot(checklist, 'checked', ['line\nbreak']));
});

test('service part snapshots survive validation and reject incomplete or oversized entries', () => {
  const checklist = get(basic('compact_tractor'));
  const work = shared.buildMaintenanceWorkSnapshot(checklist, 'serviced', ['Oil filter']);
  work.items[0].label = 'Changed for this service';
  work.items[0].parts = [{name:'Oil filter',partNumber:'OF-42',brand:'Toyota'}];
  assert.deepEqual(shared.validateMaintenanceWork(JSON.parse(JSON.stringify([work]))), JSON.parse(JSON.stringify([work])));
  for (const parts of [[{name:'Filter',partNumber:'',brand:''}], [{name:'Filter',partNumber:'OF-42',brand:'x'.repeat(121)}], Array(21).fill(work.items[0].parts[0])]) {
    assert.throws(() => shared.validateMaintenanceWork([{...work,items:[{...work.items[0],parts}]}]));
  }
});
