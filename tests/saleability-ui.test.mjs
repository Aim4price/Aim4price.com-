import assert from 'node:assert/strict';
import { readFileSync } from './helpers/light-theme-source.mjs';
import test from 'node:test';
import {
  createSaleabilityPdfPlanSnapshot,
  formatSaleabilityPdfPrice,
  parseSaleabilityPdfPlanSnapshot,
  saleabilityPdfPlanMatchesEstimate,
} from '../lib/saleability-pdf.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const valuationClient = read('app/valuation/valuation-client.tsx');
const valuationPolish = read('app/valuation/ValuationFlowPolish.tsx');
const reportRoute = read('app/api/valuation/report/route.ts');
const ownerAsset = read('app/owner-app/assets/[assetId]/owner-asset-detail-client.tsx');
const assetRegister = read('app/asset-register/asset-register-client.tsx');
const assetRegisterStyles = read('app/asset-register/page.module.css');
const valuationStyles = read('app/valuation/page.module.css');
const pricingRoute = read('app/owner-app/assets/[assetId]/manage/pricing/[mode]/page.tsx');
const modal = read('components/SaleabilityModal.tsx');
const modalStyles = read('components/saleability-modal.module.css');
const assetDb = read('lib/asset-register-db.ts');
const revaluation = read('lib/asset-register-revaluation.ts');

test('the estimate result and standard PDF include General Saleability', () => {
  assert.match(valuationClient, /aria-label="Realistic Market Value"/);
  assert.match(valuationClient, /Calculate Realistic Market Value/);
  assert.match(valuationClient, /saleabilityRows:/);
  assert.match(reportRoute, /<h2>Realistic Market Value<\/h2>/);
  assert.match(reportRoute, /payload\.saleabilityRows/);
});

test('the refined Saleability asking price is carried into the estimate PDF without changing valuation', () => {
  const snapshot = createSaleabilityPdfPlanSnapshot({
    assetTitle: 'New Holland TT4.90 4WD Open Station',
    valuationExVat: 327_133,
    saleabilityPriceExVat: 315_000,
  });
  assert.ok(snapshot);
  assert.deepEqual(parseSaleabilityPdfPlanSnapshot(JSON.stringify(snapshot)), snapshot);
  assert.equal(saleabilityPdfPlanMatchesEstimate(snapshot, ' New Holland TT4.90 4WD Open Station ', 327_133), true);
  assert.equal(saleabilityPdfPlanMatchesEstimate(snapshot, 'Different asset', 327_133), false);
  assert.equal(saleabilityPdfPlanMatchesEstimate(snapshot, snapshot.assetTitle, 330_000), false);
  assert.equal(formatSaleabilityPdfPrice(315_000), 'R 315 000 excl. VAT');

  assert.match(modal, /step !== 'result' \|\| !plan/);
  assert.match(modal, /saleabilityPriceExVat: plan\.priceExVat/);
  assert.match(modal, /sessionStorage\.setItem\(SALEABILITY_PDF_PLAN_SESSION_KEY/);
  assert.match(valuationPolish, /enrichEstimatePdfFormWithSaleabilityPrice/);
  assert.match(valuationPolish, /actionPath !== '\/api\/valuation\/report'/);
  assert.match(valuationPolish, /label: 'Realistic Market Value'/);
  assert.match(valuationPolish, /formatSaleabilityPdfPrice\(snapshot\.saleabilityPriceExVat\)/);
  assert.match(valuationPolish, /saleabilityPdfPlanMatchesEstimate\(snapshot, payload\.machineTitle, payload\.selectedValueExVat\)/);
  assert.match(valuationPolish, /HTMLFormElement\.prototype\.submit = submitWithSaleabilityPrice/);
});

test('Manage Pricing opens the same Saleability calculator', () => {
  assert.match(ownerAsset, /OwnerAssetPricingMode = 'landing' \| 'recalculate' \| 'future' \| 'saleability'/);
  assert.match(ownerAsset, /pricingBase}\/saleability/);
  assert.match(ownerAsset, /<SaleabilityModal/);
  assert.match(pricingRoute, /\['recalculate', 'future', 'saleability'\]/);
  assert.match(assetRegister, /<strong>Realistic Market Value<\/strong>/);
  assert.match(assetRegister, /setSaleabilityAsset\(asset\)/);
  assert.match(assetRegister, /buildRegisterAssetSaleabilityInput/);
});

test('the questions use plain selectable answers and preserve the valuation boundary', () => {
  for (const wording of [
    'Where will you sell?',
    'How many similar assets are for sale in that area?',
    'How would you like to sell?',
    'Current demand?',
    'When would you like to sell?',
  ]) {
    assert.match(modal, new RegExp(wording.replace(/[?]/g, '\\?')));
  }
  assert.match(modal, /I’m not sure/);
  assert.match(modal, /Almost none/);
  assert.match(modal, /A few/);
  assert.match(modal, /Several/);
  assert.match(modal, /Many/);
  assert.doesNotMatch(modal, /Compared with usual/);
  assert.doesNotMatch(modal, />More than 10</);
  assert.doesNotMatch(modal, /<select/);
  assert.doesNotMatch(modal, /An estimate, not a guaranteed offer|Uses your previous answers|className=\{styles.questionProgress\}/);
  assert.match(modal, /\/api\/saleability\/quote/);
  assert.doesNotMatch(modal, /calculateGeneralSaleability|calculateRefinedSaleability|Rating details|marketScore/);
  assert.doesNotMatch(modal, /Outlook/i);
});

test('Saleability layouts preserve the estimate hierarchy and use the available modal height', () => {
  assert.match(valuationStyles, /\.resultHero\s*\{\s*order:\s*1;\s*\}[\s\S]*?\.saleabilitySummary\s*\{\s*order:\s*2;/);
  assert.match(modalStyles, /\.modal\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-direction:\s*column;/);
  assert.match(modalStyles, /\.body\s*\{[\s\S]*?min-height:\s*0;[\s\S]*?overflow-y:\s*auto;/);
  assert.match(modalStyles, /\.header p\s*\{[\s\S]*?white-space:\s*nowrap;/);
  assert.match(modalStyles, /@media \(max-width: 900px\)[\s\S]*?\.header p\s*\{\s*white-space:\s*normal;/);
  assert.match(modal, /id="saleability-title">Realistic Market Value<\/h2>/);
  assert.match(modal, /<legend>\{label\}<\/legend>/);
  assert.match(modal, /<SaleIcon kind=\{icon\} value=\{option.value\} \/>/);
  assert.match(modal, /<p>\{assetTitle\}<\/p>/);
  assert.doesNotMatch(modal, /<span>Realistic Market Value<\/span>/);
  assert.doesNotMatch(modal, /styles\.baselineStrip/);
  assert.match(modal, /styles\.settingsCard/);
  assert.match(modal, /styles\.resultHero/);
  assert.match(modalStyles, /\.baselineStrip\s*\{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(modalStyles, /\.choiceActive,[\s\S]*?linear-gradient\(180deg, #1d7255 0%, #10533e 100%\)/);
  assert.match(modalStyles, /\.resultHero\s*\{[\s\S]*?linear-gradient\(180deg, #f7fcf9 0%, #e7f5ee 100%\)/);
  assert.match(assetRegisterStyles, /Saleability completes the main Asset Register Manage pricing choices[\s\S]*?\.pricingOptionsGrid\s*\{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/);
});

test('valuation inputs needed by saved assets are retained without a database migration', () => {
  assert.match(assetDb, /aim4priceSaleabilityInputs/);
  assert.match(assetDb, /conditionFactorPercent/);
  assert.match(assetDb, /popularityStars/);
  assert.match(revaluation, /resolveAdvancedAssumptionsForRevaluation/);
  assert.match(revaluation, /\.\.\.\(saved \?\? \{\}\),[\s\S]*\.\.\.requested/);
});



test('saving offers a deliberate market-price choice and carries only a current completed assessment', () => {
  const marketOption = valuationClient.slice(valuationClient.indexOf('aria-label="Market value option"'), valuationClient.indexOf('id="final-save-error"'));
  assert.match(marketOption, /Realistic Market Value/);
  assert.match(marketOption, /registerMarketValue \?\? 'Optional'/);
  assert.match(marketOption, /Add market value<\/button>/);
  assert.doesNotMatch(valuationClient, /Save with Ideal Value only/);
  assert.match(valuationClient, /setSaveMarketChoice\('calculating'\); setSaleabilityOpen\(true\)/);
  assert.match(valuationClient, /saveMarketChoice === 'calculating'\) setSaveMarketChoice\(null\)/);
  assert.match(valuationClient, /completedMarketAssessment\?\.result === resultState && completedMarketAssessment.value === headlineValue/);
  assert.match(valuationClient, /savePayload.saleabilityAnswers = completedMarketAssessment.answers/);
  assert.match(modal, /if \(!plan \|\| !validCurrentSaleabilityAnswers\(answers\)\) return/);
  assert.match(modal, /if \(onComplete\) onComplete\(answers, plan\); else onClose\(\)/);
  const route=read('app/api/valuation-runs/route.ts');
  assert.equal((route.match(/await saveValuationSaleability\(/g)||[]).length,2);
  assert.match(route,/validCurrentSaleabilityAnswers\(body.saleabilityAnswers\)/);
  assert.match(valuationClient,/data.warning && options.redirectToAssetRegister && data.assetId/);
});
