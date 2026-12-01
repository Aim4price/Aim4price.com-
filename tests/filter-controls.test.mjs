import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const assetRegister = read('../app/asset-register/asset-register-client.tsx');
const registerHeaderButton = read('../components/asset-register/RegisterHeaderButton.tsx');
const sharedRegister = read('../components/asset-register/SharedRegisterWorkspace.tsx');
const assetRegisterStyles = read('../app/asset-register/page.module.css');
const documents = read('../app/documents/documents-client.tsx');
const documentStyles = read('../app/documents/page.module.css');

const leads = read('../app/leads/leads-client.tsx');
const filterClients = [
  registerHeaderButton,
  documents,
  read('../app/fuel/fuel-client.tsx'),
  leads,
  read('../app/maintenance/maintenance-client.tsx'),
  read('../app/my-invoices/my-invoices-client.tsx'),
];

test('all filter launchers use the Documents slider icon', () => {
  for (const client of filterClients) {
    assert.match(client, /M4 5h16M7 12h10M10 19h4/);
    assert.match(client, /<circle cx="15" cy="5" r="1\.5" \/>/);
    assert.match(client, /<circle cx="9" cy="12" r="1\.5" \/>/);
    assert.match(client, /<circle cx="15" cy="19" r="1\.5" \/>/);
  }
});

test('filter launchers do not show a decorative dropdown icon', () => {
  const documentsFilterButton = documents.slice(
    documents.indexOf('className={`${styles.headerButton} ${styles.filtersButton}`}'),
    documents.indexOf('</button>', documents.indexOf('className={`${styles.headerButton} ${styles.filtersButton}`}')),
  );
  const leadsFilterButton = leads.slice(
    leads.indexOf('${assetStyles.secondaryButton} ${assetStyles.filterTriggerButton}'),
    leads.indexOf('</button>', leads.indexOf('${assetStyles.secondaryButton} ${assetStyles.filterTriggerButton}')),
  );

  for (const register of [assetRegister, sharedRegister]) {
    assert.match(register, /<RegisterHeaderButton\s+action="filters"/);
  }
  assert.match(registerHeaderButton, /label: 'Filters', icon: FilterIcon/);
  assert.doesNotMatch(registerHeaderButton, /ChevronDownIcon|filterChevron/);
  assert.match(documentsFilterButton, /<Icon name="filter" \/>/);
  assert.doesNotMatch(documentsFilterButton, /chevron-down|buttonChevron/);
  assert.match(leadsFilterButton, /<FilterIcon/);
  assert.doesNotMatch(leadsFilterButton, /ChevronDownIcon|filterChevron/);
  assert.doesNotMatch(documentStyles, /\.buttonChevron/);
});

test('Asset Register Filters matches the Summary and Download heading size', () => {
  assert.match(
    assetRegisterStyles,
    /\.registerHeader \.headerActions \.secondaryButton,\s*\.registerHeader \.headerActions \.filterTriggerButton\s*\{[\s\S]*?min-height:\s*clamp\(3\.45rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 4\.2\), 3\.9rem\)[\s\S]*?font-size:\s*clamp\(0\.98rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 1\.15\), 1\.08rem\)/,
  );

  const sizingRefinement = assetRegisterStyles.slice(
    assetRegisterStyles.indexOf('/* === Filter dropdown sizing refinement === */'),
    assetRegisterStyles.indexOf('.registerHeader .assetFilterMenu {', assetRegisterStyles.indexOf('/* === Filter dropdown sizing refinement === */')),
  );
  assert.doesNotMatch(sizingRefinement, /filterTriggerButton/);
});

test('Filter assets and Export asset register use identical heading typography', () => {
  assert.match(
    assetRegisterStyles,
    /\.assetFilterModalHeader h3,\s*\.exportModalHeader h3\s*\{[\s\S]*?font-family:\s*var\(--font-heading, 'Montserrat'\), var\(--font-body, 'Inter'\), sans-serif !important;[\s\S]*?font-size:\s*clamp\(2rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 3\), 2\.75rem\) !important;[\s\S]*?font-weight:\s*900 !important;[\s\S]*?line-height:\s*1\.02 !important;[\s\S]*?letter-spacing:\s*-0\.065em !important;/,
  );
});

test('summary arrows show concise Previous and Next hover words', () => {
  const registerSummary = assetRegister.slice(
    assetRegister.indexOf('<section className={styles.assetSummaryCarousel}'),
    assetRegister.indexOf('<div className={styles.toolbar}>', assetRegister.indexOf('<section className={styles.assetSummaryCarousel}')),
  );

  assert.match(registerSummary, /styles\.assetSummaryArrow} \$\{styles\.controlTooltip/);
  assert.match(registerSummary, /data-tooltip="Previous"/);
  assert.match(registerSummary, /data-tooltip="Next"/);
  assert.match(registerSummary, /aria-label="Show previous asset register summary cards"/);
  assert.match(registerSummary, /aria-label="Show next asset register summary cards"/);
  assert.match(assetRegisterStyles, /\.assetSummaryArrow span\s*\{\s*display:\s*block;/);
  assert.doesNotMatch(assetRegisterStyles, /\.assetSummaryCarousel > \.assetSummaryArrow:(?:first|last)-of-type::before/);
  assert.match(assetRegisterStyles, /\.controlTooltip::after\s*\{[\s\S]*?content:\s*attr\(data-tooltip\)/);

  assert.match(documents, /aria-label="Previous summary cards"\s*data-tooltip="Previous"/);
  assert.match(documents, /aria-label="Next summary cards"\s*data-tooltip="Next"/);
  assert.match(documentStyles, /\.summaryNav::after\s*\{[\s\S]*?content:\s*attr\(data-tooltip\)/);
  assert.match(documentStyles, /\.summaryNav:hover:not\(:disabled\)::after[\s\S]*?opacity:\s*1/);
});

test('quick export choices reuse the filter wording and exact option typography', () => {
  const quickChoices = assetRegister.match(/<FilterQuestion\s+label="Include assets"[\s\S]*?\/>/)?.[0] ?? '';

  assert.match(quickChoices, /ASSET_FILTER_LABEL_BY_VALUE\.get\(option\.value\) \?\? option\.label/);
  assert.match(assetRegister, /const ASSET_FILTER_LABEL_BY_VALUE:\s*ReadonlyMap<string, string>/);
  assert.match(quickChoices, /value: 'full', label: 'Full asset register'/);
  assert.match(quickChoices, /value: 'specific', label: 'Choose specific assets'/);
  assert.match(read('../components/AssetFilterDialog.tsx'), /<FilterQuestion/);
  assert.match(
    assetRegisterStyles,
    /\.assetFilterOptionGrid \.assetFilterOptionText strong,\s*\.exportModal \.pdfReportChoices \.pdfReportQuickLabel\s*\{[\s\S]*?font-family:\s*var\(--font-body, 'Montserrat'\), sans-serif !important;[\s\S]*?font-size:\s*0\.94rem !important;[\s\S]*?font-weight:\s*720 !important;[\s\S]*?line-height:\s*1\.16 !important;[\s\S]*?letter-spacing:\s*-0\.018em !important;/,
  );
  assertNoWebsiteReflow(assetRegisterStyles);
});

