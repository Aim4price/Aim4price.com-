import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = async (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const [
  header,
  registerPage,
  registerGateway,
  dealerInventoryPage,
  registerClient,
  valuationClient,
  valuationStyles,
  registerStyles,
  valuationRoute,
  leadsClient,
  leadsStyles,
] = await Promise.all([
  read('components/AppHeader.tsx'),
  read('app/asset-register/page.tsx'),
  read('app/asset-register/dealer-register-gateway.tsx'),
  read('app/dealer/inventory/page.tsx'),
  read('app/asset-register/asset-register-client.tsx'),
  read('app/valuation/valuation-client.tsx'),
  read('app/valuation/page.module.css'),
  read('app/asset-register/page.module.css'),
  read('app/api/valuation-runs/route.ts'),
  read('app/leads/leads-client.tsx'),
  read('app/leads/page.module.css'),
]);

test('dealer navigation is consistently named Asset Register', () => {
  assert.match(header, /accountType === 'dealer'[\s\S]*label: 'Asset Register'/);
  assert.doesNotMatch(header, /label: 'My Inventory'/);
});

test('dealer Asset Register sends client management directly to the registers page', () => {
  assert.match(registerPage, /DealerRegisterGateway/);
  assert.match(registerPage, /requestedView === "dealer"/);
  assert.match(registerPage, /requestedView === "client"/);
  assert.match(registerPage, /requestedView === "client"\)[\s\S]*?redirect\("\/asset-registers"\)/);
  assert.match(registerGateway, /Business Asset Register/);
  assert.match(registerGateway, /Client Asset Registers/);
  assert.match(registerGateway, /label="Client Asset Registers" href=\{registerManagementHref\}/);
  assert.doesNotMatch(registerGateway, /Choose a client register|openClientPicker|isClientPickerOpen/);
  assert.match(registerGateway, /<WorkspaceTile/);
  assert.match(registerGateway, /dealerRegister \? registerHref\(dealerRegister, 'dealer', workspacePath\) : registerManagementHref/);
  assert.doesNotMatch(registerGateway, /<video/);
  assert.match(dealerInventoryPage, /<DealerRegisterGateway/);
  assert.match(dealerInventoryPage, /workspacePath="\/dealer\/inventory"/);
  assert.match(dealerInventoryPage, /redirect\('\/dealer\/inventory\/registers'\)/);
  assert.match(dealerInventoryPage, /dealerRegisterMode=\{registerMode\}/);
});

test('client registers reuse the complete owner Asset Register and keep client switching scoped', () => {
  assert.match(registerPage, /<AssetRegisterClient[\s\S]*dealerRegisterMode="client"/);
  assert.match(registerClient, /dealerRegisterMode\?: 'dealer' \| 'client'/);
  assert.match(registerClient, /dealerRegisterMode === 'client' && register\.isPrimary/);
  assert.match(registerClient, /Change Client Asset Register/);
  assert.match(registerClient, /dealerView=\$\{dealerRegisterMode\}/);
});

test('manual add chooses its destination without switching the current register', () => {
  assert.doesNotMatch(registerClient, /Where should this asset be added\?|dealerAddDestination|dealerClientRegisterOptions/);
  const openChooser = registerClient.slice(registerClient.indexOf('  function openAddAssetChoiceModal()'), registerClient.indexOf('  function closeAddAssetDestinationModal()'));
  assert.match(openChooser, /setIsAddAssetDestinationModalOpen\(true\)/);
  assert.match(openChooser, /option.value === currentRegisterId/);
  assert.doesNotMatch(openChooser, /window.location|router\.|isCombinedRegisterView/);
  assert.match(registerClient, /isCombinedRegisterView \|\| savedRegisterId === currentRegisterId/);
  assert.match(registerClient, /Adding to <strong>\{addAssetTargetRegisterName\}<\/strong>/);
  assert.match(registerClient, /params\.set\([\s\S]*'dealerRegisterMode'/);
  assert.match(registerClient, /registerId: destinationRegisterId \|\| null/);
  assert.match(registerStyles, /Add asset destination context[\s\S]*\.assetUpdateIdentity p strong/);
});

test('dealer estimates use one owner-style register action and route through a destination chooser', () => {
  assert.match(valuationClient, /normalizedSignedInAccountType === 'owner'[\s\S]*normalizedSignedInAccountType === 'dealer'/);
  assert.match(valuationClient, /onClick=\{openDealerRegisterDestination\}[\s\S]*Save to Asset Register/);
  assert.match(valuationClient, /Where should this asset be saved\?/);
  assert.match(valuationClient, /onClick=\{saveToDealerAssetRegister\}[\s\S]*Business Asset Register/);
  assert.match(valuationClient, /onClick=\{openDealerClientRegisterPicker\}[\s\S]*Client Asset Register/);
  assert.match(valuationClient, /setIsDealerRegisterDestinationOpen\(false\);[\s\S]*setIsDealerClientRegisterPickerOpen\(true\)/);
  assert.match(valuationClient, /Choose a client Asset Register/);
  assert.match(valuationClient, /openFinalSaveModal\('asset-register', register\.id\)/);
  assert.match(valuationClient, /targetRegisterId = dealerSaveTargetRegisterId/);
  assert.match(valuationClient, /aria-describedby="dealer-register-destination-description"/);
  assert.match(valuationClient, /ref=\{dealerRegisterDestinationDialogRef\}/);
  assert.match(valuationClient, /if \(!isDealerRegisterDestinationOpen\) return undefined;[\s\S]*event\.key === 'Escape'[\s\S]*querySelectorAll<HTMLElement>\(focusableSelector\)[\s\S]*returnFocusTarget\?\.focus\(\)/);
  assert.match(valuationClient, /dealerRegisterDestinationReturnFocusRef\.current =[\s\S]*document\.activeElement instanceof HTMLElement/);
  assert.match(valuationClient, /dealerRegisterDestinationRestoreFocusRef\.current = false;[\s\S]*setIsDealerClientRegisterPickerOpen\(true\)/);
  assert.match(valuationClient, /aria-describedby="dealer-client-register-picker-description"/);
  assert.match(valuationClient, /aria-describedby="final-save-description"/);
  assert.match(valuationClient, /styles\.dealerClientRegisterPickerAction/);
  assert.match(valuationClient, /styles\.finalSaveDestination/);
  assert.doesNotMatch(valuationClient, /Add to Business Asset Register|Add to Client Asset Register|Client destination|Final save step/);
  assert.doesNotMatch(valuationClient, /data-result-action="(?:dealer-register|client-register)"|styles\.resultClientRegisterActionButton/);

  for (const action of ['create-ad', 'download-pdf']) {
    assert.match(valuationClient, new RegExp(`data-result-action="${action}"`));
  }

  assert.match(valuationStyles, /\.resultFinalActionsCopy span \{[\s\S]*text-transform: none/);
  assert.match(valuationStyles, /\.resultFinalActionsButtons > button \{[\s\S]*min-height: 3\.75rem/);
  assert.match(valuationStyles, /\.dealerRegisterDestinationGrid \{[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(valuationStyles, /@media \(max-width: 680px\) \{[\s\S]*\.dealerRegisterDestinationGrid \{[\s\S]*grid-template-columns: 1fr/);
  assert.match(valuationStyles, /\.dealerRegisterDestinationOption:focus-visible/);
  assert.match(valuationStyles, /\.dealerClientRegisterPickerAction/);
  assert.match(valuationStyles, /\.finalSaveDestination/);
  assert.doesNotMatch(valuationStyles, /resultClientRegisterActionButton|data-result-action='(?:dealer-register|client-register)'|\.finalSaveHeader span \{/);
  assert.match(valuationClient, /savePayload\.registerId = resolvedTargetRegisterId/);
  assert.match(valuationRoute, /accountType === 'owner' \|\| accountType === 'dealer'/);
});

test('shared umbrella assets appear as ordinary independent leads', () => {
  assert.match(leadsClient, /function isAssetGroupLead/);
  assert.match(leadsClient, /if \(isAssetGroupLead\(lead\)\) return false/);
  assert.match(leadsClient, /renderLeadDetails\(lead\)/);
  assert.match(leadsClient, /Replacement Price/);
  assert.match(leadsClient, /styles\.leadAssetIdentifier/);
  assert.doesNotMatch(leadsClient, /styles\.leadStatusBadge|leadStatusLabel|leadStatusClass/);
  assert.doesNotMatch(leadsStyles, /\.leadStatusBadge/);
  assert.doesNotMatch(leadsClient, /Shared group|umbrellaLeadBatchHeader|umbrellaLeadChildThread/i);
  assert.doesNotMatch(leadsStyles, /umbrellaLeadBatchHeader|umbrellaLeadChildThread/i);
});
