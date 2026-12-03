const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, dependencies = {}) {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022},
  }).outputText;
  const exports = {};
  new Function('exports','require',output)(exports, name => dependencies[name] ?? require(name));
  return exports;
}
const nav = load('lib/workspace-navigation.ts', {
  './middleman-account':load('lib/middleman-account.ts'),
});

test('each personal workspace has four ordered header links and role-specific cards', () => {
  for (const [role, second, third] of [
    ['owner', 'Asset Register', 'Workspace'],
    ['business', 'Workspace', 'Shared Assets'],
    ['middleman', 'Workspace', 'Marketplace'],
  ]) {
    assert.deepEqual(nav.workspaceHeader(role,'/business').map(item=>item.label), ['Home',second,third,'Value Asset']);
    const cards = nav.workspaceCards(role,false,'/leads');
    if (role !== 'business') assert.equal(cards.at(-1).key,'account');
    assert.equal(cards.find(card=>card.key==='marketplace').href,'/marketplace/browse');
    assert.ok(cards.some(card => card.href === '/asset-discovery' && !card.locked));
    assert.equal(new Set(cards.map(card=>card.href)).size,cards.length);
  }
  const owner = nav.workspaceCards('owner',false,'/leads');
  assert.deepEqual(owner.slice(-3).map(card=>card.href), ['/marketplace/browse','/asset-discovery','/account']);
  assert.equal(owner[0].href, '/asset-registers');
  assert.ok(owner.every(card => !['/annual-review','/asset-register'].includes(card.href)));
  assert.ok(owner.some(card=>card.href==='/fuel?view=slips'));
  assert.ok(owner.some(card=>card.href==='/budgets'));
});

test('Owner profiles always use the Owner workspace and have no received-assets entry', () => {
  for (const plan of ['free', 'desktop']) {
    const role = nav.workspaceRole('owner', 'farmer', plan);
    assert.equal(role, 'owner');
    const inbox = nav.receivedAssetsHref('owner', plan);
    const links = [...nav.workspaceHeader(role, inbox), ...nav.workspaceCards(role, plan === 'free', inbox)];
    assert.ok(links.every(item => item.href !== inbox && item.label !== 'Shared Assets'));
  }
});

test('both Business tiers keep the same inventory with their own inbox and personal tools', () => {
  const free = nav.workspaceCards('business',true,nav.receivedAssetsHref('business','free'));
  const paid = nav.workspaceCards('business',false,nav.receivedAssetsHref('dealer','desktop'));
  assert.deepEqual(paid.map(card=>card.key), ['shared','value','marketplace','discovery','register','registers','parts','tracking','businessCosts','documents','showroom','template','advert']);
  assert.deepEqual(free.map(card=>card.key),paid.map(card=>card.key));
  assert.equal(free.find(card=>card.key==='shared').href,'/business');
  assert.equal(paid.find(card=>card.key==='shared').href,'/leads');
  assert.equal(free.find(card=>card.key==='parts').locked,false);
  assert.equal(paid.find(card=>card.key==='parts').label,'Parts & Stock');
  assert.ok(paid.every(card=>!card.locked));
  assert.ok(free.every(card=>!card.locked));
  for (const role of ['business','middleman']) {
    const links = nav.workspaceCards(role,false,'/leads').map(card=>card.href);
    assert.ok(links.includes('/ad-studio?mode=template') && links.includes('/ad-studio?mode=create'));
  }
});

test('Free Business Manage follows the current workspace selection', () => {
  for (const inbox of ['/business', '/shared-enquiries']) {
    const cards = nav.workspaceCards('business', true, inbox);
    const links = hidden => nav.freeBusinessManageItems(inbox, hidden).map(item => item.href);
    assert.deepEqual(links([]), ['/account', '/', ...cards.map(card => card.href)]);
    assert.deepEqual(links(['retired-card']), links([]));
    assert.deepEqual(links(cards.filter(card => card.key !== 'shared').map(card => card.key)), [inbox]);
    assert.deepEqual(links(cards.map(card => card.key)), []);
  }
});

test('licensing businesses have four workspace cards on both plans', () => {
  const subtype = 'licensing-services';
  for (const [type, plan, inbox] of [
    ['business', 'free', '/business'],
    ['dealer', 'free', '/shared-enquiries'],
    ['dealer', 'desktop', '/leads'],
  ]) {
    const role = nav.workspaceRole(type, subtype, plan);
    const cards = nav.workspaceCards(role, plan === 'free', nav.receivedAssetsHref(type, plan), subtype);
    assert.deepEqual(cards.map(card => [card.label, card.href, card.locked]), [
      ['Shared Assets', inbox, false],
      ['Value Assets', '/valuation', false],
      ['Asset Register', '/asset-register', false],
      ['Marketplace', '/marketplace/browse', false],
    ]);
    if (plan === 'free') {
      const menu = nav.freeBusinessManageItems(inbox, ['discovery', 'register'], subtype);
      assert.deepEqual(menu.map(item => item.href), [inbox, '/valuation', '/marketplace/browse']);
    }
  }
  assert.deepEqual(nav.workspaceCards('business', false, '/leads', 'insurance-services'),
    nav.workspaceCards('business', false, '/leads'));
});
