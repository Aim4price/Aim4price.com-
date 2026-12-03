import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

const page = read('app/asset-register/page.tsx');
const overview = read('app/asset-register/asset-register-overview.tsx');
const styles = read('app/asset-register/asset-register-overview.module.css');

test('Asset Register mounts the quick overview for owner and dealer register workspaces', () => {
  assert.match(page, /import AssetRegisterOverview from "\.\/asset-register-overview"/);
  assert.ok((page.match(/<AssetRegisterOverview \/>/g) ?? []).length >= 4);
  assert.match(page, /<DealerRegisterGateway/);
});

test('quick overview reuses the existing Asset Register alert payload', () => {
  assert.match(overview, /buildAssetRegisterApiUrl\(registerIdFromLocation\(window.location\)\)/);
  assert.match(overview, /fetch\(registerUrl/);
  assert.match(overview, /latestIssueNoteStatus/);
  assert.match(overview, /maintenanceAlert/);
  assert.match(overview, /licenseRenewalAlert/);
  assert.match(overview, /openPartnerNote/);
  assert.match(overview, /latestMaintenanceStatus/);
  assert.match(overview, /status === 'overdue' \|\| status === 'due'/);
  assert.match(overview, /sectionForAlert\(maintenance\.computedStatus\)/);
  assert.match(overview, /sectionForAlert\(licence\.computedStatus\)/);
});

test('umbrella member alerts stay visible without expanding the umbrella', () => {
  assert.match(overview, /group\.members\.forEach/);
  assert.match(overview, /umbrellaByAssetId\.set\(member\.assetId, group\.name\)/);
  assert.doesNotMatch(overview, /Standalone asset/);
  assert.match(overview, /assetId: asset\.id/);
});

test('Overview and Assets switch sits under summary cards and keeps Assets as the safe default', () => {
  assert.match(overview, /document\.querySelector<HTMLElement>\(`\.\$\{registerStyles\.toolbar\}`\)/);
  assert.match(overview, /parent\.insertBefore\(host, toolbar\)/);
  assert.match(overview, /createPortal\(/);
  assert.match(overview, /useState<RegisterContentView>\('assets'\)/);
  assert.match(overview, /<strong>Overview<\/strong>/);
  assert.match(overview, /<strong>Assets<\/strong>/);
  assert.match(overview, /overviewViewIcon\(\)/);
  assert.match(overview, /assetsViewIcon\(\)/);
  assert.match(overview, /REGISTER_VIEW_STORAGE_KEY/);
  assert.match(overview, /window\.sessionStorage\.setItem/);
  assert.match(styles, /\.viewSwitch/);
  assert.match(styles, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.viewSwitchButtonActive/);
  assert.match(styles, /\.viewSwitchIcon/);
  assert.match(styles, /\.viewSwitchCopy/);
});

test('switching views updates the existing asset workspace immediately without rewriting it', () => {
  assert.match(overview, /function syncAssetViewSiblings/);
  assert.match(overview, /host\.nextElementSibling/);
  assert.match(overview, /sibling\.hidden = true/);
  assert.match(overview, /assetRegisterOverviewManaged/);
  assert.match(overview, /syncAssetViewSiblings\(portalHost, nextView === 'assets'\)/);
  assert.match(overview, /activeView === 'assets'/);
  assert.match(overview, /activeView === 'overview'/);
  assert.match(overview, /restoreManagedAssetViewSiblings/);
});

test('overview starts directly with asset update cards and avoids extra heading or pill-heavy chrome', () => {
  assert.doesNotMatch(overview, /Needs attention &amp; coming up/);
  assert.doesNotMatch(overview, /Maintenance, licence renewals and notes across standalone assets/);
  assert.doesNotMatch(overview, /overviewHeader/);
  assert.doesNotMatch(overview, /overviewSummary/);
  assert.doesNotMatch(overview, /overviewEyebrow/);
  assert.doesNotMatch(overview, /cardBadges/);
  assert.doesNotMatch(overview, /typeBadge/);
  assert.doesNotMatch(overview, /umbrellaBadge/);
  assert.doesNotMatch(overview, /statusBadge/);
  assert.doesNotMatch(styles, /text-transform:\s*uppercase/);
  assert.doesNotMatch(overview, /className=\{styles\.cardContext\}/);
  assert.match(overview, /<section className=\{styles\.overview\} aria-label="Asset Register overview">/);
});

test('view switch communicates useful counts without bringing the pill strip back', () => {
  assert.match(overview, /overviewSwitchDetail/);
  assert.match(overview, /assetSwitchDetail/);
  assert.match(overview, /attentionCount === 1 \? 's' : ''/);
  assert.match(overview, /Loading register…/);
  assert.doesNotMatch(styles, /\.viewSwitchCount/);
});

test('Overview hides the asset workspace and uses the Assets tab for navigation', () => {
  assert.match(overview, /syncAssetViewSiblings\(portalHost, activeView === 'assets'\)/);
  assert.match(overview, /sibling\.hidden = true/);
  assert.match(overview, /sibling\.style\.setProperty\('display', 'none', 'important'\)/);
  assert.match(overview, /assetRegisterOverviewDisplayPriority/);
  assert.match(overview, /restoreManagedAssetViewElement/);
  assert.match(overview, /style\.removeProperty\('display'\)/);
  assert.doesNotMatch(overview, />Go to assets</);
  assert.match(overview, /onClick=\{\(\) => selectView\('assets'\)\}/);
  assert.doesNotMatch(overview, /INITIAL_VISIBLE_ITEMS/);
  assert.doesNotMatch(overview, /showMoreButton/);
  assert.doesNotMatch(overview, /Show \d+ more/);
});

test('overview uses the Shared Assets card layout and Documents Open control', () => {
  const card = read('components/asset-register/RegisterUpdateCard.tsx');
  assert.match(overview, /<RegisterUpdateCard/);
  assert.match(read('components/asset-register/SharedRegisterMessages.tsx'), /<RegisterUpdateCard/);
  for (const name of ['frame', 'card', 'icon', 'body', 'heading', 'metadata', 'actions']) {
    assert.ok(card.includes(`shared.${name}`), `Both views should use the Shared Assets ${name} style`);
  }
  assert.doesNotMatch(overview, /styles\.inlineStatus|styles\.updateLabel/);
  assert.match(overview, /title=\{item.assetTitle\}/);
  assert.match(card, /<h2>\{title\}<\/h2>/);
  assert.match(card, /className=\{documents.disclosureAction\}/);
  assert.match(overview, /closeLabel="Close overview message"/);
  assert.match(card, /aria-haspopup="dialog"/);
  assertNoWebsiteReflow(styles);
  assert.match(overview, /Checking the register/);
  assert.match(overview, /Overview unavailable/);
  assert.match(overview, /No open updates to show/);
});


test('Clear persists acknowledgements through the matching existing endpoint and surfaces failures', async () => {
  const { default: ts } = await import('typescript');
  const parsed = ts.createSourceFile('overview.tsx', overview, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const handler = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'clearOverviewItem');
  assert.ok(handler);
  const compiled = ts.transpileModule(handler.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [];
  let response = { ok: true, json: async () => ({ ok: true }) };
  const clear = new Function('fetch', compiled + '; return clearOverviewItem;')(async (url, init) => {
    calls.push({ url, ...init, body: JSON.parse(init.body) });
    return response;
  });
  for (const [id, category, url] of [
    ['problem:p1', 'problem', '/api/asset-issue-notes/p1'],
    ['note:n1', 'note', '/api/asset-notes/n1'],
    ['maintenance:m1', 'maintenance', '/api/maintenance/m1/alert'],
    ['maintenance-update:u1', 'maintenance', '/api/asset-maintenance-status/u1'],
    ['licence:l1', 'licence', '/api/asset-register/license-alert'],
  ]) {
    await clear({ id, category, assetId: 'asset-1', renewalDate: '2026-10-01' });
    const request = calls.at(-1);
    assert.equal(request.url, url);
    assert.equal(request.method, 'PATCH');
    assert.equal(request.credentials, 'include');
    assert.deepEqual(request.body, category === 'licence'
      ? { status: 'noted', assetId: 'asset-1', renewalDate: '2026-10-01' }
      : { status: 'noted' });
  }
  response = { ok: false, json: async () => ({ ok: false, error: 'Access denied' }) };
  await assert.rejects(clear({ id: 'problem:p1', category: 'problem' }), /Access denied/);
  response = { ok: true, json: async () => ({ ok: false }) };
  await assert.rejects(clear({ id: 'problem:p1', category: 'problem' }), /could not be cleared/);
});

test('all outstanding messages for each asset appear once, newest first, including older register payloads', async () => {
  const {default:ts}=await import('typescript');
  const file=ts.createSourceFile('overview.tsx',overview,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const fn=file.statements.filter(n=>ts.isFunctionDeclaration(n) && ['buildOverviewItems','text','dateLabel'].includes(n.name?.text));
  const code=ts.transpileModule(fn.map(n=>n.getText(file)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const build=new Function(code+';return buildOverviewItems')();
  const note=(id,day)=>({id,noteText:'Question '+id,partnerBusinessName:'Farm',createdAtIso:'2026-12-0'+day});
  const first=note('one',1),second=note('two',2);
  const asset={id:'a',title:'Tractor',openPartnerNote:second};
  const updates=build([{...asset,openPartnerNotes:[first,second,{...note('read',3),notedAtIso:'2026-12-03'}]}],[]);
  assert.deepEqual(updates.map(n=>[n.id,n.assetTitle,n.headline]),[['note:two','Tractor','Note from Farm'],['note:one','Tractor','Note from Farm']]);
  assert.deepEqual(build([asset],[]).map(n=>n.id),['note:two']);
  assert.deepEqual(build([{...asset,openPartnerNotes:[]}],[]),[]);
});
