const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');
function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => name in mocks ? mocks[name] : require(name), exports);
  return exports;
}
const A = '10000000-0000-4000-8000-000000000001';
const B = '10000000-0000-4000-8000-000000000002';
const snapshot = load('lib/asset-share-snapshot.ts', {'./licence-share-readiness':require('./helpers/load-ts.cjs')('lib/licence-share-readiness.ts'),'./asset-display-details':require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),'./asset-field-rules':require('./helpers/load-ts.cjs')('lib/asset-field-rules.ts'),
  './asset-usage': load('lib/asset-usage.ts'),
  './tractor-logic': { conditionLabel: key => key === 'good' ? 'Good' : key },
});
const asset = { id: A, userId: 'alice', title: 'Tractor', serialNumber: 'ABC123', kind: 'tractor', yearModel: 2020, hours: 300, condition: 'good', value: 123456, replacementPriceExVat: 200000, photos: ['/api/asset-register/uploads/abc-123', 'javascript:alert(1)'], note: 'PRIVATE', financeNote: 'PRIVATE', documents: [{ name: 'PRIVATE' }], lastKnownLat: 22 };
test('legacy upload URLs are displayed once and excluded photos stay private', () => {
  const upload='/api/asset-register/uploads/bkt-camera';
  const item={...asset,photos:[upload+'?share=1',upload+'#preview','javascript:invalid','//invalid/x','https://example.test/tractor.jpg']};
  assert.deepEqual(snapshot.assetShareSnapshot(item,true).photoUrls,[upload,'https://example.test/tractor.jpg']);
  assert.deepEqual(snapshot.assetShareSnapshot(item,false).photoUrls,[]);
});
test('snapshot includes only public fields, opt-in photos and correct usage', () => {
  const saved = snapshot.assetShareSnapshot(asset, false);
  assert.equal(saved.usage, '300 hours');
  assert.equal(saved.condition, 'Good');
  assert.deepEqual(saved.photoUrls, []);
  assert.ok(!JSON.stringify(saved).includes('PRIVATE'));
  for (const key of ['id', 'userId', 'documents', 'note', 'lastKnownLat', 'financeNote']) assert.ok(!(key in saved));
  assert.deepEqual(snapshot.assetShareSnapshot(asset, true).photoUrls, ['/api/asset-register/uploads/abc-123']);
  for (const ids of [null, [], ['not-id'], Array(101).fill(A)]) assert.throws(() => snapshot.parseShareAssetIds(ids));
});
test('SQL reuses live links, enforces owner scope, revocation and asset lifecycle', async () => {
  const pg = new PGlite();
  await pg.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY, user_id text NOT NULL)');
  await pg.query('INSERT INTO asset_register_items VALUES($1,$2),($3,$4)', [A, 'alice', B, 'bob']);
  await pg.exec("CREATE TABLE account_profiles(user_id text PRIMARY KEY, business_name text); INSERT INTO account_profiles VALUES ('alice', 'Alice Farming'), ('bob', 'Bob Equipment')");
  let title = 'Original tractor';
  const db = { query: (sql, params) => params ? pg.query(sql, params) : pg.exec(sql) };
  const mod = load('lib/asset-share-links.ts', {
    './shared-market-assessment':{sharedMarketAssessments:async(owner,assets,shared)=>shared?Object.fromEntries(assets.map(asset=>[asset.id,{priceExVat:50000,assessedAt:'2026-10-22T10:00:00Z',needsReview:false}])):{}},
    './asset-groups':{getAssetGroupById:async()=>({id:'30000000-0000-4000-8000-000000000001',name:'Tractor fleet',members:[{assetId:A}]})},
    './db': { getDb: () => db }, './asset-share-snapshot': snapshot,
    './asset-register-db': { getAssetRegisterItemsByRefs: async (refs, activeOnly) => {
      const rows = (await pg.query('SELECT * FROM asset_register_items')).rows;
      return rows.filter(row => (!activeOnly || !row.lifecycle_state || row.lifecycle_state==='active') && refs.some(ref => ref.userId === row.user_id && ref.assetId === row.id)).map(row => ({ ...asset, id: row.id, userId: row.user_id, title }));
    } },
  });
  try {
    await assert.rejects(mod.createAssetShareLink('alice', [B], false), /FORBIDDEN/);
    const grouped = await mod.createAssetShareLink('alice', [A], false, {id:'30000000-0000-4000-8000-000000000001',name:'Tractor fleet'});
    assert.equal((await mod.readPublicAssetShare(grouped.token)).umbrellaName, 'Tractor fleet');
    const first = await mod.createAssetShareLink('alice', [A], false);
    assert.notEqual(grouped.token, first.token);
    assert.equal((await mod.readPublicAssetShare(first.token)).umbrellaName, '');
    assert.equal(first.sender_name, 'Alice Farming');
    assert.equal((await mod.readPublicAssetShare(first.token)).assets[0].marketAssessment.priceExVat,50000);
    await pg.query('UPDATE asset_share_links SET display_options=$1 WHERE token=$2',[{valuation:false},first.token]);
    const hidden=(await mod.readPublicAssetShare(first.token)).assets[0];
    assert.equal(hidden.marketAssessment,undefined);assert.equal(hidden.valueExVat,null);
    await pg.query('UPDATE asset_share_links SET display_options=NULL WHERE token=$1',[first.token]);
    await pg.exec('ALTER TABLE asset_share_links ADD COLUMN IF NOT EXISTS lead_details jsonb');
    await pg.query('UPDATE asset_share_links SET lead_details=$1 WHERE token=$2',[{audience:'Financier',includeFinanceFigures:false},first.token]);
    const finance=(await mod.readPublicAssetShare(first.token)).assets[0];
    assert.equal(finance.valueExVat,asset.value);assert.equal(finance.replacementPriceExVat,asset.replacementPriceExVat);
    await pg.query('UPDATE asset_share_links SET display_options=$1 WHERE token=$2',[{replacementPrice:false},first.token]);
    assert.equal((await mod.readPublicAssetShare(first.token)).assets[0].replacementPriceExVat,null);
    await pg.query('UPDATE asset_share_links SET display_options=NULL,lead_details=$1 WHERE token=$2',[{audience:'Licence renewal partner'},first.token]);
    assert.equal((await mod.readPublicAssetShare(first.token)).assets[0].valueExVat,null);
    await pg.query('UPDATE asset_share_links SET lead_details=NULL WHERE token=$1',[first.token]);
    assert.equal((await mod.readPublicAssetShare(first.token)).senderName, 'Alice Farming');
    await pg.query('UPDATE account_profiles SET business_name=$1 WHERE user_id=$2', ['Alice & Co', 'alice']);
    assert.equal((await mod.readPublicAssetShare(first.token)).senderName, 'Alice & Co');
    await pg.query('UPDATE account_profiles SET business_name=NULL WHERE user_id=$1', ['alice']);
    assert.equal((await mod.readPublicAssetShare(first.token)).senderName, '');
    assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
    title = 'Changed tractor';
    assert.equal((await mod.createAssetShareLink('alice', [A], false)).token, first.token);
    assert.equal((await mod.readPublicAssetShare(first.token)).assets[0].title, 'Changed tractor');
    assert.equal(await mod.findAssetShareLink('bob', [A], false), null);
    await mod.revokeAssetShareLink('bob', first.token);
    assert.ok(await mod.readPublicAssetShare(first.token));
    await mod.revokeAssetShareLink('alice', first.token);
    assert.equal(await mod.readPublicAssetShare(first.token), null);
    const second = await mod.createAssetShareLink('alice', [A], false);
    assert.notEqual(second.token, first.token);
    assert.equal((await mod.readPublicAssetShare(second.token)).assets[0].title, 'Changed tractor');
    await pg.query('UPDATE asset_register_items SET user_id=$1 WHERE id=$2', ['bob', A]);
    assert.equal(await mod.readPublicAssetShare(second.token), null);
    const third = await mod.createAssetShareLink('bob', [A], true);
    await pg.exec("ALTER TABLE asset_register_items ADD COLUMN lifecycle_state text DEFAULT 'active'");
    const multiple = await mod.createAssetShareLink('bob', [A,B], false, undefined, 'workshop-pass');
    assert.equal((await mod.getAssetSharePasswordState(multiple.token)).assetCount,2);
    assert.equal((await mod.getAssetSharePasswordState(multiple.token,[B])).assetCount,1);
    await pg.query("UPDATE asset_register_items SET lifecycle_state='archived' WHERE id=$1",[A]);
    assert.equal((await mod.getAssetSharePasswordState(multiple.token)).assetCount,1);
    assert.deepEqual((await mod.readPublicAssetShare(multiple.token)).assets.map(item=>item.assetId),[B]);
    assert.equal(await mod.readPublicAssetShare(third.token),null);
    await pg.query("UPDATE asset_register_items SET lifecycle_state='archived' WHERE id=$1",[B]);
    assert.equal((await mod.getAssetSharePasswordState(multiple.token)).exists,false);
    assert.ok((await pg.query('SELECT revoked_at FROM asset_share_links WHERE token=$1',[multiple.token])).rows[0].revoked_at);
    assert.equal(await mod.readPublicAssetShare(multiple.token),null);
    await pg.query('DELETE FROM asset_register_items WHERE id=$1', [A]);
    assert.equal(await mod.readPublicAssetShare(third.token), null);
    assert.equal(await mod.readPublicAssetShare('bad-token'), null);
  } finally { await pg.close(); }
});
test('API rejects missing sessions and bad origins and ignores client ownership', async () => {
  const { NextRequest, NextResponse } = require('next/server');
  let signedIn = false;
  let accessed = false;
  const route = load('app/api/asset-share-links/route.ts', {
    'next/server': { NextRequest, NextResponse },
    '../../../lib/asset-groups': { getAssetGroupById: async (user, id) => id === 'own-group' ? { id, name: 'Fleet', members: [{assetId:A}] } : null },
    '../../../lib/auth-session': { getServerSession: async () => signedIn ? { user: { id: 'alice' } } : null },
    '../../../lib/asset-register-account-access': { getAssetRegisterAccountAccess: async () => ({ accountType: 'owner' }) },
    '../../../lib/asset-share-snapshot': snapshot,
    '../../../lib/trusted-request-origin': { isTrustedRequestOrigin: origin => origin === 'https://www.aim4price.com' },
    '../../../lib/asset-share-links': {
      createAssetShareLink: async (userId, ids) => { accessed = true; assert.equal(userId, 'alice'); assert.deepEqual(ids, [A]); return { token: 'token' }; },
      findAssetShareLink: async userId => { assert.equal(userId, 'alice'); return null; },
      revokeAssetShareLink: async userId => { assert.equal(userId, 'alice'); },
    },
  });
  const req = (method, origin = 'https://www.aim4price.com', body = { assetIds: [A], userId: 'bob' }) => new NextRequest(`https://www.aim4price.com/api/asset-share-links?assetId=${A}`, { method, headers: { origin, 'Content-Type': 'application/json' }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) });
  for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await route[method](req(method))).status, 401);
  signedIn = true;
  assert.equal((await route.POST(req('POST', 'https://evil.example'))).status, 403);
  assert.equal(accessed, false);
  assert.equal((await route.POST(req('POST'))).status, 200);
  assert.equal((await route.POST(req('POST', undefined, {assetIds:[A],umbrellaId:'foreign-group'}))).status,403);
  assert.equal((await route.POST(req('POST', undefined, {assetIds:[B],umbrellaId:'own-group'}))).status,403);
  assert.equal((await route.POST(req('POST', undefined, {assetIds:[A],umbrellaId:'own-group'}))).status,200);
  assert.equal((await route.POST(req('POST', undefined, { assetIds: [] }))).status, 400);
  assert.equal((await route.GET(req('GET'))).status, 200);
});
test('link appears in email and WhatsApp copy only when selected', () => {
  const mod = require('./helpers/load-ts.cjs')('lib/asset-external-share.ts');
  const saved = snapshot.assetShareSnapshot(asset, false);
  assert.doesNotMatch(mod.buildExternalAssetShareCopy('Tractor', [saved]).body, /asset-share/);
  const copy = mod.buildExternalAssetShareCopy('Tractor', [saved], { shareUrl: 'https://www.aim4price.com/asset-share/example' });
  assert.match(decodeURIComponent(mod.buildEmailShareUrl(copy)), /View asset details:\nhttps:\/\/www.aim4price.com\/asset-share\/example/);
  assert.match(decodeURIComponent(mod.buildWhatsAppShareUrl(copy)), /asset-share\/example/);
});

test('a legacy register lead keeps its surviving members when its original anchor is removed', async () => {
  const pg = new PGlite();
  const mocks = new Proxy({'./db':{getDb:()=>pg},'./received-grants':{leadScope:async user=>user==='dealer'?{[leadId]:[B]}:{}}}, {has:()=>true, get:(obj,key)=>obj[key] ?? {}});
  const leads = load('lib/partner-access.ts', mocks);
  const leadId='40000000-0000-4000-8000-000000000004';
  try {
    await pg.exec(`CREATE TABLE asset_register_items(id uuid primary key,user_id text,lifecycle_state text);
      CREATE TABLE asset_leads(id uuid,owner_user_id text,partner_user_id text,asset_register_item_id uuid,
        asset_snapshot_json jsonb,included_sections_json jsonb)`);
    await pg.query("INSERT INTO asset_register_items VALUES($1,'owner','active'),($2,'owner','active')",[A,B]);
    const members=[{id:A,title:'Tractor',value:100},{id:B,title:'Trailer',value:30}];
    await pg.query("INSERT INTO asset_leads VALUES($1,'owner','dealer',$2,$3,$4)",[leadId,A,{title:'Tractor'},
      {registerSnapshot:{assets:members,assetCount:2,totalValue:130}}]);
    await pg.query("UPDATE asset_register_items SET lifecycle_state='archived' WHERE id=$1",[A]);
    const projection=await pg.query(`SELECT ${leads.liveLeadSnapshotSql} AS anchor,
      ${leads.liveLeadSectionsSql} AS sections FROM asset_leads l ${leads.liveLeadSourceSql}`);
    assert.deepEqual(projection.rows[0].anchor,{});
    assert.deepEqual(projection.rows[0].sections.registerSnapshot.assets,[members[1]]);
    assert.equal(projection.rows[0].sections.registerSnapshot.totalValue,30);
    assert.equal(await leads.canViewLiveAssetLead('dealer',leadId,B),true);
    assert.equal(await leads.canViewLiveAssetLead('dealer',leadId,A),false);
    assert.equal(await leads.canViewLiveAssetLead('other',leadId,B),false);
    await pg.query('DELETE FROM asset_register_items WHERE id=$1',[B]);
    assert.equal(await leads.canViewLiveAssetLead('dealer',leadId,null),false);
  } finally { await pg.close(); }
});

test('opening a group records one recipient’s delivery and preserves individual work statuses', async () => {
  const pg = new PGlite();
  const mocks = new Proxy({
    './db': {getDb: () => pg},
    './account-profile': {ensureAccountProfileColumns: async () => {}},
    './database-schema-readiness': {isDatabaseSchemaReady: async () => true},
  }, {has: () => true, get: (obj, key) => obj[key] ?? {}});
  const { markReceivedGroupOpened } = load('lib/partner-access.ts', mocks);
  try {
    await pg.exec(`CREATE TABLE asset_register_access_grants(partner_type text);
      CREATE TABLE asset_register_items(id uuid primary key, user_id text);
      CREATE TABLE asset_leads(id uuid primary key, owner_user_id text, partner_user_id text, asset_register_item_id uuid,
        asset_snapshot_json jsonb, included_sections_json jsonb, lead_type text, status text);`);
    await pg.query("INSERT INTO asset_register_items VALUES($1,'owner'),($2,'other')", [A, B]);
    const add = async (owner, recipient, asset, batchId, status) => {
      const id = require('node:crypto').randomUUID();
      await pg.query("INSERT INTO asset_leads VALUES($1,$2,$3,$4,'{}',$5,'finance',$6)",
        [id, owner, recipient, asset, {assetGroupShare: {batchId}}, status]);
      return id;
    };
    const first = await add('owner', 'dealer', A, 'batch', 'sent');
    const handled = await add('owner', 'dealer', A, 'batch', 'quoted');
    await add('owner', 'dealer', A, 'another batch', 'sent');
    await add('owner', 'another dealer', A, 'batch', 'sent');
    await add('other', 'dealer', B, 'batch', 'sent');
    assert.equal(await markReceivedGroupOpened('another dealer', first), false);
    assert.equal(await markReceivedGroupOpened('dealer', first), true);
    assert.equal(await markReceivedGroupOpened('dealer', handled), true);
    const result = await pg.query("SELECT id, status FROM asset_leads WHERE included_sections_json #> '{assetGroupShare,opened}' = 'true'::jsonb");
    assert.deepEqual(new Map(result.rows.map(row => [row.id, row.status])), new Map([[first, 'sent'], [handled, 'quoted']]));
  } finally { await pg.close(); }
});
