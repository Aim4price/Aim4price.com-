import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const ownerRegister = read('app/asset-register/asset-register-client.tsx');
const ownerStatusRoute = read('app/api/asset-register/status/route.ts');
const styles = read('app/asset-register/page.module.css');

test('owner finance flows support paid-off assets', () => {

  assert.match(ownerRegister, /type FinanceStatusChoice = AssetStatusChoice \| 'paid'/);
  assert.match(ownerStatusRoute, /normalizeFinanceStatusChoice/);
  assert.match(ownerStatusRoute, /financeStatus === 'paid'/);
  assert.match(ownerRegister, /function statusChoiceReportLabel\(value: FinanceStatusChoice\)/);
  assert.match(ownerRegister, /if \(value === 'paid'\) return 'Paid off'/);
  assert.match(ownerRegister, /function renderAssetStatusMark\(value: FinanceStatusChoice\)/);
});

test('acquisition details stay on the Accounting slide when Finance is paginated', () => {
  const paperwork = read('components/AssetPaperworkFields.tsx');
  const financePage = paperwork.split("if (section === 'finance') {")[1].split("} else if (section === 'insurance'")[0];
  assert.doesNotMatch(financePage, /financeBoughtWhen|financeBoughtForExVat|acquisitionCost|acquisitionDate/);
  const accountingPage = paperwork.split("questions('Classification','treatment','assetClass')")[1];
  assert.match(accountingPage, /questions\('Acquisition',\s*'acquisitionDate',\s*'acquisitionCost'/);
  assert.doesNotMatch(ownerRegister, /openAcquisitionDetails\(activeAsset\)/);
  assert.doesNotMatch(ownerRegister, /aria-labelledby="acquisition-details-title"/);
});

test('owner disposal reuses the marketplace choice-card layout', () => {
  assert.match(ownerRegister, /disposalStyles\.reasonGrid/);
  assert.match(ownerRegister, /disposalStyles\.optionSelected/);
  assert.match(ownerRegister, /disposalStyles\.close/);
  assert.match(ownerRegister, /disposalStyles\.wizardActions/);
});
