import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const nativeRequire = createRequire(import.meta.url);
function load(name, db, extra = '') {
  const source = readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), 'utf8') + extra;
  const exports = {};
  const require = dependency => {
    if (dependency.startsWith('node:')) return nativeRequire(dependency);
    if (dependency === './marketplace') return { calculateMarketplaceDealRating: () => ({ rating: 'fair', percentDiff: 0 }) };
    if (dependency === './db') return { getDb: () => db };
    if (['./basic-asset-catalogue', './basic-usage-profiles', './asset-usage', './asset-display-details', './asset-field-rules', './general-asset-catalogue', './marketplace-equipment', './marketplace-listing-facts', './asset-display-title'].includes(dependency)) return load(dependency.slice(2), db);
    return new Proxy({}, { get: () => () => undefined });
  };
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInThisContext(`(function(require,exports){${code}\n})`)(require, exports);
  return exports;
}
const identity = (sector, key, basis = 'reading') => ({
  basic_catalogue_release: 'basic_ballpark_20260907_v1',
  basic_catalogue: { familyKey: key, familyLabel: 'PRIVATE CUSTOM LABEL' },
  basic_usage_profile: { sectorKey: sector },
  basic_usage_basis: basis,
});

test('every reviewed Basic family resolves consistently in JavaScript and PostgreSQL without exposing saved labels', async () => {
  const db = new PGlite();
  try {
    const helper = load('basic-asset-catalogue', db);
    const { BASIC_USAGE_FAMILIES } = load('basic-usage-profiles', db);
    await db.exec('create table fixtures (specs jsonb, label text, metric text)');
    for (const [sector, key, label, metric] of BASIC_USAGE_FAMILIES) {
      const specs = identity(sector, key);
      assert.equal(helper.basicAssetFamily(specs).label, label);
      assert.equal(helper.basicAssetUsage(specs), metric);
      assert.equal(helper.basicAssetUsage({ ...specs, basic_usage_basis: 'percent' }), 'percent');
      await db.query('insert into fixtures values ($1,$2,$3)', [JSON.stringify(specs), label, metric]);
    }
    const result = await db.query(`select count(*)::int as failures from fixtures where
      ${helper.basicAssetFamilySql('specs', 'label')} is distinct from label or
      ${helper.basicAssetUsageSql('specs')} is distinct from metric`);
    assert.equal(result.rows[0].failures, 0);
    for (const specs of [{}, identity('fake', 'compact_tractor'), { ...identity('agricultural', 'compact_tractor'), basic_catalogue_release: 'fake' }]) {
      assert.equal(helper.basicAssetFamily(specs), null);
      const result = await db.query(`select ${helper.basicAssetFamilySql('$1::jsonb', 'label')} as label`, [JSON.stringify(specs)]);
      assert.equal(result.rows[0].label, null);
    }
  } finally { await db.close(); }
});

test('public Discovery lists Basic assets across sectors, filters by family, and preserves privacy and lifecycle rules', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create table account_profiles (user_id text, account_type text, account_status text, discovery_participation_enabled boolean, province text);
      create table asset_register_items (id uuid, user_id text, specs_json jsonb, equipment_family_id int, equipment_model_id int, brand_id int,
        selected_method text, kind text, lifecycle_state text, title text, year_model int, hours numeric, life_worked_percent numeric, condition text, updated_at timestamp, created_at timestamp);
      create table equipment_families (id int, family_label text, usage_metric_type text);
      create table equipment_models (id int, brand_id int, model_name text, display_name text);
      create table brands (id int, name text);
      create table asset_discovery_enquiries (asset_register_item_id uuid, status text, request_again_at timestamp);
      insert into account_profiles values ('owner', 'owner', 'active', true, 'Western Cape');
    `);
    const families = load('basic-usage-profiles', db).BASIC_USAGE_FAMILIES;
    const samples = ['agricultural', 'construction', 'industrial', 'motor'].map(sector => families.find(row => row[0] === sector));
    for (const [index, [sector, key]] of samples.entries()) {
      const specs = identity(sector, key, index === 1 ? 'percent' : 'reading');
      await db.query(`insert into asset_register_items (id,user_id,specs_json,selected_method,kind,lifecycle_state,title,year_model,hours,life_worked_percent,condition)
        values ($1,'owner',$2,'aim4price','equipment','active','PRIVATE OWNER TITLE',2020,1200,25,'good')`,
        [`00000000-0000-0000-0000-00000000000${index + 1}`, JSON.stringify(specs)]);
    }
    await db.exec(`alter table asset_register_items add column valuation_run_id uuid, add column brand_name text, add column model_name text, add column typed_model_name text;
      alter table asset_discovery_enquiries add column requester_user_id text;`);
    const discovery = load('asset-discovery', db, '\nexports.baseAssetWhere = baseAssetWhere;');
    const signedInWhere = discovery.baseAssetWhere({ viewerUserId: 'viewer', viewerAccountType: 'dealer' });
    const signedIn = await db.query(`select asset.id from asset_register_items asset
      join account_profiles owner on owner.user_id = asset.user_id
      left join equipment_families family on family.id = asset.equipment_family_id
      left join equipment_models model on model.id = asset.equipment_model_id
      left join brands brand on brand.id = model.brand_id ${signedInWhere.whereClause}`, signedInWhere.params);
    assert.equal(signedIn.rows.length, 4);
    const result = await discovery.listPublicAssetDiscoveryAssets({});
    assert.equal(result.assets.length, 4);
    assert.equal(result.typeOptions.length, 4);
    assert.ok(!JSON.stringify(result).includes('PRIVATE'));
    assert.ok(result.assets.some(asset => asset.usage.includes('25%')));
    for (const [, , label] of samples) {
      const filtered = await discovery.listPublicAssetDiscoveryAssets({ type: label });
      assert.equal(filtered.assets.length, 1);
      assert.equal(filtered.assets[0].type, label);
    }
    await db.exec("update asset_register_items set lifecycle_state = 'archived' where id = '00000000-0000-0000-0000-000000000001'");
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({})).assets.length, 3);
    await db.exec('update account_profiles set discovery_participation_enabled = false');
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({})).assets.length, 0);
  } finally { await db.close(); }
});

test('Marketplace uses Basic usage before legacy percentage and vehicle defaults', () => {
  const { buildMarketplaceListing } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const listingUsageUnit = (row, specs_json, life_worked_percent, hours) =>
    buildMarketplaceListing({ ...row, specs_json, life_worked_percent, hours }, {}).usageUnit;
  const tractor = identity('agricultural', 'compact_tractor');
  for (const listingSnapshot of [false, true]) {
    const listing = buildMarketplaceListing({ id: 'asset', title: 'Tractor', specs_json: tractor, hours: 1200, equipment_family_label: 'Equipment' }, { exposeContact: false, listingSnapshot });
    assert.equal(listing.familyLabel, 'Compact Tractor');
    assert.equal(listing.familyKey, 'compact_tractor');
    assert.equal(listing.usageUnit, 'hours');
  }
  assert.equal(listingUsageUnit({ equipment_family_valuation_mode: 'percent_used' }, tractor, 25, 1200), 'hours');
  assert.equal(listingUsageUnit({}, { ...tractor, basic_usage_basis: 'percent' }, 25, 0), 'percent');
  const motor = load('basic-usage-profiles').BASIC_USAGE_FAMILIES.find(row => row[0] === 'motor' && row[3] === 'km');
  assert.equal(listingUsageUnit({}, identity(motor[0], motor[1]), null, 1200), 'km');
});

test('linked Marketplace cards and detail panels use saved register facts after edits', () => {
  const { buildMarketplaceListing: build } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const { marketplaceListingFacts: facts } = load('marketplace-listing-facts', null);
  const row = { id: 'scoop', title: '2.5-Cube Dam Scoop', kind: 'equipment', year_model: 0,
    life_worked_percent: 60, condition: 'fair', note: 'PRIVATE FLEET NOTE', specs_json: { usageBasis: 'percentage' } };
  const listing = build(row, {});
  const values = listing => facts(listing).map(fact => fact.value);
  assert.deepEqual(values(listing), ['60% worked', 'Fair']);
  assert.deepEqual([listing.tractorType, listing.drive, listing.cab, listing.description], ['', '', '', '']);
  assert.deepEqual(values(build({ ...row, title: 'Bertanha 2.4M Mulcher', life_worked_percent: 80, condition: 'used' }, {})), ['80% worked', 'Used']);
  assert.deepEqual(values(build({ ...row, year_model: 2013, hours: 14056, specs_json: { usageMode: 'hours' } }, {})),
    ['2013', (14056).toLocaleString('en-ZA') + ' hours', 'Fair']);
  assert.deepEqual(values(build({ ...row, hours: 0, year_model: 2023, specs_json: { usageTypeConfirmed: true, usageMode: 'km', yearModelUnknown: true } }, {})),
    ['0 km', 'Fair']);
  assert.deepEqual(values(build({ ...row, specs_json: { usageMode: 'not_applicable' }, hours: 300, condition: null }, {})), []);
  for (const [subtype, expected] of [['livestock', []], ['resale_goods', ['Refurbished']]]) {
    assert.deepEqual(values(build({ ...row, kind: 'stock', specs_json: { stockAssetSubtype: subtype, stockCondition: 'refurbished' } }, {})), expected);
  }
  const studio = { id: 'standalone', description: 'Buyer notes', specs_json: { yearModel: 2021, usageUnit: 'km', usageAmount: 0, conditionLabel: 'good', marketplaceFactsVersion: 1 } };
  assert.deepEqual(values(build(studio, { listingSnapshot: true })), ['2021', '0 km', 'Good']);
  assert.deepEqual(values(build({ ...studio, specs_json: { usageUnit: 'none', usageAmount: 0 } }, { listingSnapshot: true })), []);
  assert.equal(build(studio, { listingSnapshot: true }).description, 'Buyer notes');
});

test('recent adverts resolve Basic snapshots and live fallbacks with public-safe family and usage filters', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create table marketplace_listings (id uuid, user_id text, asset_register_item_id uuid, status text, title text, description text,
        asking_price_ex_vat numeric, province text, area text, seller_name text, seller_company text, primary_image_url text, image_urls jsonb,
        published_at timestamp, created_at timestamp, updated_at timestamp, sector_id int, equipment_family_id int, brand_id int,
        equipment_model_id int, brand_name_snapshot text, model_name_raw text, specs_json jsonb);
      create table marketplace_listing_outcomes (marketplace_listing_id uuid, outcome_reason text);
      create table asset_register_items (id uuid, user_id text, title text, marketplace_notes text, marketplace_price_ex_vat numeric,
        marketplace_province text, marketplace_area text, marketplace_seller_name text, marketplace_seller_company text, photo_urls jsonb,
        updated_at timestamp, created_at timestamp, sector_id int, equipment_family_id int, brand_id int, equipment_model_id int,
        typed_model_name text, specs_json jsonb, year_model int, hours numeric, life_worked_percent numeric, condition text,
        marketplace_status text, lifecycle_state text);
      create table account_profiles (user_id text, business_name text, marketplace_seller_name text, display_name text,
        account_type text, account_subtype text, account_status text);
      create table equipment_families (id int, family_label text, usage_metric_type text, sector_id int);
      create table sectors (id int, sector_label text);
      create table equipment_models (id int, model_name text, brand_id int);
      create table brands (id int, name text);
      insert into account_profiles values ('owner','PRIVATE BUSINESS',null,null,'owner',null,'active');
    `);
    const specs = { ...identity('agricultural', 'compact_tractor', 'percent'), usageAmount: 20, usageUnit: 'percent' };
    await db.query(`insert into asset_register_items (id,user_id,title,specs_json,hours,life_worked_percent,marketplace_status,lifecycle_state,updated_at)
      values ('00000000-0000-0000-0000-000000000001','owner','PUBLIC ADVERT TITLE',$1,1200,35,'live','active',now())`, [JSON.stringify(specs)]);
    const recent = load('recent-marketplace-adverts', db);
    let result = await recent.listRecentMarketplaceAdverts({});
    assert.equal(result.adverts.length, 1);
    assert.equal(result.adverts[0].type, 'Compact Tractor');
    assert.equal(result.adverts[0].usage, '35% worked');
    assert.equal(result.adverts[0].title, 'PUBLIC ADVERT TITLE');
    assert.ok(!JSON.stringify(result).includes('PRIVATE BUSINESS'));
    await db.query(`insert into marketplace_listings (id,user_id,asset_register_item_id,status,title,published_at,specs_json)
      values ('00000000-0000-0000-0000-000000000002','owner','00000000-0000-0000-0000-000000000001','live','PUBLIC ADVERT TITLE',now(),$1)`, [JSON.stringify(specs)]);
    result = await recent.listRecentMarketplaceAdverts({ type: 'Compact Tractor' });
    assert.equal(result.adverts.length, 1);
    assert.equal(result.adverts[0].usage, '20% worked');
    assert.equal(result.typeOptions[0].label, 'Compact Tractor');
    const signedIn = await recent.listRecentMarketplaceAdverts({ viewerUserId: 'viewer', identityVisible: true });
    assert.equal(signedIn.adverts[0].type, 'Compact Tractor');
    assert.equal(signedIn.adverts[0].usage, '20% worked');
    // Missing historical facts must not be filled from a subsequently edited asset.
    await db.exec(`update asset_register_items set year_model = 2025, condition = 'fair', hours = 830;
      update marketplace_listings set status = 'withdrawn', specs_json = '{"marketplaceFactsVersion":1,"usageUnit":"none","hours":1200,"yearModel":null,"condition":"good"}'::jsonb;
      update asset_register_items set marketplace_status = 'draft'`);
    const archived = (await recent.listRecentMarketplaceAdverts({ viewerUserId: 'viewer', identityVisible: true })).adverts[0];
    assert.deepEqual([archived.year, archived.usage, archived.condition], ['', '', '']);
    await db.exec("update marketplace_listings set specs_json = '{}'::jsonb");
    const legacy = (await recent.listRecentMarketplaceAdverts({})).adverts[0];
    assert.deepEqual([legacy.year, legacy.usage, legacy.condition], ['', '', '']);
    await db.exec(`alter table asset_register_items add column marketplace_published_at timestamp;
      alter table marketplace_listings add column withdrawn_at timestamp, add column normalized_model_name text,
        add column seller_phone text, add column seller_email text, alter column id set default gen_random_uuid()`);
    const { snapshot } = load('marketplace-db', db, '\nexports.snapshot = createMarketplaceListingSnapshot;');
    const register = { id: '00000000-0000-0000-0000-000000000001', user_id: 'owner', title: 'Mulcher',
      kind: 'equipment', year_model: null, life_worked_percent: 80, condition: 'used', marketplace_price_ex_vat: 10000,
      specs_json: { usageMode: 'percentage', privateReference: 'PRIVATE FLEET NOTE' }, note: 'PRIVATE FLEET NOTE' };
    await snapshot(register);
    const live = await db.query("select specs_json, description from marketplace_listings where status = 'live'");
    assert.equal(live.rows.length, 1);
    assert.equal(live.rows[0].specs_json.usageAmount, 80);
    assert.equal(live.rows[0].specs_json.conditionLabel, 'Used');
    assert.equal(live.rows[0].specs_json.yearModel, null);
    assert.ok(!JSON.stringify(live.rows).includes('PRIVATE FLEET NOTE'));
    await snapshot({ ...register, life_worked_percent: 90 });
    const saved = await db.query("select status, specs_json->>'usageAmount' as reading from marketplace_listings where specs_json ? 'marketplaceFactsVersion' order by reading");
    assert.deepEqual(saved.rows, [{ status: 'withdrawn', reading: '80' }, { status: 'live', reading: '90' }]);
    await db.exec("update asset_register_items set lifecycle_state = 'disposed'");
    assert.equal((await recent.listRecentMarketplaceAdverts({})).adverts.length, 0);
  } finally { await db.close(); }
});

test('marketplace dates stay fixed when an asset is edited', () => {
  const { buildMarketplaceListing } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const row = { id: 'asset', title: 'Tractor', marketplace_published_at: new Date('2026-01-02T00:00:00Z'), created_at: '2025-01-01T00:00:00Z', updated_at: '2026-10-19T00:00:00Z' };
  assert.equal(buildMarketplaceListing(row, {}).publishedAtIso, '2026-01-02T00:00:00.000Z');
  assert.equal(buildMarketplaceListing({ ...row, marketplace_published_at: undefined }, {}).publishedAtIso, '2025-01-01T00:00:00Z');
});

test('first-listing backfill and later publishes preserve advert order', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table asset_register_items (id uuid primary key, marketplace_status text, marketplace_published_at timestamptz, created_at timestamptz);
      create table marketplace_listings (asset_register_item_id uuid, published_at timestamptz, created_at timestamptz);
      insert into asset_register_items values ('00000000-0000-0000-0000-000000000001', 'live', null, '2025-01-01T00:00:00Z');
      insert into marketplace_listings values ('00000000-0000-0000-0000-000000000001', '2026-02-01T00:00:00Z', '2026-02-01T00:00:00Z');`);
    const source = readFileSync(new URL('../lib/marketplace-db.ts', import.meta.url), 'utf8');
    const backfill = source.match(/update asset_register_items a\s+set marketplace_published_at[\s\S]+?where a.marketplace_status = 'live' and a.marketplace_published_at is null/)[0];
    await db.exec(backfill);
    const assignment = source.match(/"(marketplace_published_at = coalesce\(marketplace_published_at, now\(\)\))"/)[1];
    await db.exec(`update asset_register_items set ${assignment}`);
    await db.exec(backfill);
    const result = await db.query('select marketplace_published_at from asset_register_items');
    assert.equal(new Date(result.rows[0].marketplace_published_at).toISOString(), '2026-02-01T00:00:00.000Z');
  } finally { await db.close(); }
});
