/**
 * Synthetic report evidence; no database, account cookies or client data.
 * Exercise real HTML builders, native Chromium print layout and XLSX output.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { execFileSync } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const out = path.resolve(process.env.REPORT_EVIDENCE_DIR || 'report-evidence');
fs.mkdirSync(out, { recursive: true });

const pure = new Set([
  'email-brand',
  'fuel-report', 'report-theme', 'maintenance-report-style', 'report-print', 'simple-xlsx', 'usage-readings',
  'asset-finance-status', 'asset-insurance-cover', 'licence-share-readiness', 'licence-report', 'accounting-paperwork', 'register-paperwork', 'asset-sheet', 'asset-field-rules', 'general-asset-catalogue', 'asset-groups-shared', 'admin-work-tracker-shared', 'report-chronology',
  'asset-depreciation-timeline', 'depreciation-umbrella-summary',
  'ownership-budget-tracker',
]);
const cache = new Map();
function load(file, extra = []) {
  const filename = path.resolve(file.endsWith('.ts') ? file : file + '.ts');
  const key = filename + extra.join(',');
  if (cache.has(key)) return cache.get(key);
  const source = fs.readFileSync(filename, 'utf8') +
    (extra.length ? '\nObject.assign(module.exports, { ' + extra.join(',') + ' });' : '');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename, reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics.length, 0, filename + ': syntax diagnostics');
  const module = { exports: {} };
  cache.set(key, module.exports);
  const req = (name) => {
    if (!name.startsWith('.')) return require(name);
    const target = path.resolve(path.dirname(filename), name);
    const stem = path.basename(target).replace(/\.ts$/, '');
    if (pure.has(stem)) return load(target);
    if (stem === 'report-logo') return { resolveReportLogoUrlForHtml: async () => logo };
    // Database/session imports are not executed by the pure report builders.
    return new Proxy({}, { get: (_target, property) => {
      throw Error('Unexpected live dependency in fixture: ' + name + '.' + String(property));
    } });
  };
  new Function('require', 'module', 'exports', compiled.outputText)(req, module, module.exports);
  return module.exports;
}
const logo = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" rx="8" fill="#eaf5ef"/><text x="15" y="49" font-size="25" fill="#103f35">DEMO</text></svg>').toString('base64');
const photos = [1,2,3,4,5].map(n => 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="#d6e4dd"/><text x="100" y="170" font-size="45" fill="#103f35">Photo '+n+'</text></svg>').toString('base64'));
const generatedAt = '14 September 2026, 10:40';
const date = new Date('2026-09-14T08:40:00Z');
const ownerDetails = { businessName: 'Demonstration Farm', contactDetails: '012 345 6789', businessEmail: 'owner@example.com', locationAddress: 'George, South Africa' };
const asset = {
  id: 'asset-1', title: '2021 Demonstration Tractor with a long descriptive model name',
  kind: 'equipment', value: 219725, yearModel: 2021, brandName: 'Demo', modelName: 'Model 6000',
  selectedMethod: 'aim4price', condition: 'good', serialNumber: 'SERIAL-123456789',
  hours: 6720, usageMetric: 'hours', replacementPriceExVat: 650000,
  specsJson: {}, documents: [], photoUrls: photos, publicAssetCode: 'A4P-DEMO',
  plateLabel: 'A4P-DEMO', fuelPercent: 100, equipmentFamilyLabel: 'Tractors',
  createdAtIso: date.toISOString(), updatedAtIso: date.toISOString(),
};
const profile = { businessName: 'Demonstration Farm', email: 'owner@example.com', phone: '012 345 6789', addressLine1: 'George', logoUrl: logo };
const base = { title: 'Report', subtitle: 'atASSET asset register', generatedAt, ownerEmail: ownerDetails.businessEmail, ownerDetails, logoUrl: logo, assetLabel: asset.title, selectedAsset: null, dateRangeLabel: 'All dates', xlsxUrl: '/api/maintenance/report?format=xlsx' };

function saveWorkbook(name, sheets) {
  const workbook = load('lib/simple-xlsx.ts').createXlsxWorkbook(sheets);
  assert.equal(Buffer.from(workbook).subarray(0,2).toString(), 'PK', name+' XLSX');
  fs.writeFileSync(path.join(out, name+'.xlsx'), workbook);
}

async function fixtures() {
  const reports = {};
  const shared = load('lib/report-print.ts');
  reports.valuation = shared.buildAssetSheetReportHtml({
    logoUrl: logo, generatedAt, assetBadge: 'Tractors', heroTitle: asset.title, heroMeta: '2021 · 6 720 hours · Good',
    valueLabel: 'Current value', value: 'R 219 725', valueNote: 'Excl. VAT', statusLabel: 'Saved',
    facts: [{ label: 'Serial / VIN', value: asset.serialNumber }, { label: 'Replacement price', value: 'R 650 000' }],
    photoUrls: photos, notes: [{ label: 'Notes', value: 'A long asset note. '.repeat(30) }],
    methodCards: [{ label: 'atASSET', value: 'R 219 725', note: 'Saved value', selected: true }],
  });
  reports['register-umbrella'] = shared.buildAssetRegisterSummaryReportHtml({
    logoUrl: logo, generatedAt, ownerName: 'Demonstration Farm', ownerMeta: 'George',
    intro: 'Selected umbrella assets', valueLabel: 'Ideal value', registerValue: 'R 4 394 500',
    stats: [{ label: 'Assets', value: '20' }], rows: Array.from({ length: 20 }, (_, i) => ({
      asset: asset.title + ' ' + (i+1), type: 'Tractor', method: 'atASSET',
      detail: 'Umbrella: Farm equipment', value: 'R 219 725', realisticSellingPrice: i % 3 ? 'R 180 000' : 'N/A', replacementPrice: 'R 650 000',
      status: 'Saved', serial: asset.serialNumber, year: '2021', usage: '6 720 hours', condition: 'Good',
    })),
  });
  reports['register-compact'] = shared.buildAssetRegisterSummaryReportHtml({
    logoUrl: logo, generatedAt, reportTitle: 'Yellow Machinery — Umbrella Report',
    ownerName: 'Demonstration Farm Pty Ltd', ownerMeta: 'George', intro: 'Yellow Machinery · 2 grouped assets',
    ownerRows: [{label:'Business email',value:'owner@example.com'},{label:'Phone',value:'082 000 0000'},{label:'Address',value:'George, Western Cape'}],
    valueLabel:'Ideal value', registerValue:'R 653 950', realisticSellingPrice:'R 536 000', sellingAssessmentNote:'2 of 2 assets assessed',
    stats:[{label:'Assets',value:'2'},{label:'Replacement value',value:'R 4 600 000',note:'R 5 290 000 incl. VAT'},{label:'Insured assets',value:'0',note:'R 0 insured value excl. VAT'},{label:'Financed assets',value:'1',note:'R 307 450 asset value excl. VAT'}],
    rows:[{asset:'1995 Volvo EC 24 OBLC',value:'R 346 500',realisticSellingPrice:'R 284 000',replacementPrice:'R 3 500 000',usage:'14 000 hours',condition:'Good',serial:'EC240V11609',insured:'No',financed:'No',licensed:'N/A'},
      {asset:'2017 JCB 3DX',value:'R 307 450',realisticSellingPrice:'R 252 000',replacementPrice:'R 1 100 000',usage:'8 853 hours',condition:'Used',serial:'SKB 16',licenseRegistrationNumber:'CAW 67982',insured:'No',financed:'Yes',licensed:'Yes'}].map(row=>({...row,type:'Demonstration Farm',method:'atASSET',updated:'Updated 29 Oct 2026',photoUrl:photos[0]}))
  });
  const maintenance = load('lib/asset-maintenance-report.ts');
  const maintenanceOptions = { ...base, reportScopeLabel: 'All maintenance',
    summary: { totalCount: 35, openCount: 0, doneCount: 35, dueSoonCount: 0, dueCount: 0, overdueCount: 0 },
    records: Array.from({ length: 35 }, (_, i) => ({
      id: 'record-'+i, status: 'done', computedStatus: 'done', title: 'Service record '+(i+1),
      assetTitle: asset.title, assetMeta: '2021 · Good', maintenanceType: 'service', triggerType: 'date',
      completedAtIso: date, completedUsage: 6720+i, completedBy: 'Demo mechanic',
      completedNotes: 'Oil, filters and coolant checked. '.repeat(i === 3 ? 25 : 2),
      updatedAtIso: date, usageMetric: 'hours', sourcePhotoUrls: i === 0 ? undefined : [],
    })),
  };
  reports.maintenance = maintenance.buildAssetMaintenanceReportHtml(maintenanceOptions);
  const workbook = load('lib/simple-xlsx.ts').createXlsxWorkbook(maintenance.buildAssetMaintenanceWorkbook(maintenanceOptions));
  assert.equal(Buffer.from(workbook).subarray(0,2).toString(), 'PK');
  fs.writeFileSync(path.join(out, 'maintenance.xlsx'), workbook);

  const invoices = load('lib/my-invoices-report.ts');
  const ownershipOptions = { ...base, title: 'Cost of Ownership Report',
    includeFuelSlipCosts: false,
    summary: { invoiceCount: 20, totalSpent: 23000, maintenanceSpend: 20000, partsSpend: 0, repairSpend: 0, vatTotal: 3000 },
    invoices: Array.from({ length: 20 }, (_, i) => ({
      id: 'invoice-'+i, assetId: asset.id, assetTitle: asset.title, source: 'manual',
      invoiceDate: '2026-09-14', invoiceNumber: 'INV-'+i, supplierName: 'Demonstration Supplier',
      totalIncVat: 1150, vatAmount: 150, notes: 'Scheduled service completed.',
      blocks: [{ blockType: 'maintenance', totalIncVat: 1150, description: 'Oil and filters', items: [] }],
      createdAtIso: date.toISOString(), updatedAtIso: date.toISOString(),
    })),
  };
  ownershipOptions.budgets = [{
    id: 'demo-budget', assetId: asset.id, period: 'monthly', periodLabel: 'September 2026',
    periodStart: '2026-09-01', periodEnd: '2026-10-01', amount: 20000,
    warningPercent: 80, includeFuelSlipCosts: false,
  }];
  reports.ownership = invoices.buildMyInvoicesReportHtml(ownershipOptions);
  assert.ok(reports.ownership.includes('115% used'), 'ownership running budget includes all costs');
  assert.ok(reports.ownership.includes('over budget'), 'ownership reports actual overspend');
  saveWorkbook('ownership', invoices.buildMyInvoicesWorkbook(ownershipOptions));
  const fuel = load('lib/fuel-report.ts', ['buildReportHtml', 'buildFuelWorkbook']);
  const fuelTest = fs.readFileSync('tests/fuel-report.test.mjs', 'utf8');
  const fuelEvent = new Function(fuelTest.slice(fuelTest.indexOf('function fuelEvent('), fuelTest.indexOf("\ntest(", fuelTest.indexOf('function fuelEvent('))) + ';return fuelEvent;')();
  const fuelOptions = { ...base, title: 'Fuel Ledger Report',
    storageName: 'Main tank', storageCode: 'FUEL-DEMO', storageFuelType: 'Diesel',
    totalIssued: 1500, totalWorkUseIssued: 1500, totalExcludedIssued: 0, totalStockIn: 3000,
    currentLitres: 1500, storageCount: 1, eventCount: 25,
    events: Array.from({ length: 25 }, (_, i) => fuelEvent({ id: 'fuel-'+i })),
  };
  reports['fuel-ledger'] = fuel.buildReportHtml(fuelOptions);
  saveWorkbook('fuel-ledger', fuel.buildFuelWorkbook(fuelOptions));

  const scan = load('app/api/asset-register/scan-report/route.ts', ['buildFuelReport', 'buildMaintenanceReport', 'buildDepreciationReport', 'buildFuelReportWorkbook', 'buildMaintenanceReportWorkbook', 'buildDepreciationReportWorkbook']);
  reports['asset-fuel-empty'] = scan.buildFuelReport(asset, [], ownerDetails, generatedAt, logo);
  reports['asset-maintenance-empty'] = scan.buildMaintenanceReport(asset, [], ownerDetails, generatedAt, logo);
  reports['depreciation-empty'] = scan.buildDepreciationReport(asset, [], ownerDetails, generatedAt, logo);

  const scanEvents = Array.from({ length: 25 }, (_, i) => ({
    id: 'scan-'+i, actorType: 'owner', operatorName: 'Demo operator', activityText: 'Field work',
    workAreaText: 'Field A', hours: 6500+i*10, assetUsageReading: 6500+i*10, assetUsageMetric: 'hours',
    fuelLitres: 35, fuelLedgerEventType: 'asset_issue', fuelStorageName: 'Main tank',
    note: 'Routine fuel issue', photoUrls: [], latitude: null, longitude: null, locationText: '',
    createdAtIso: date.toISOString(), reportOccurredAtIso: date.toISOString(),
  }));
  reports['asset-fuel'] = scan.buildFuelReport(asset, scanEvents, ownerDetails, generatedAt, logo);
  saveWorkbook('asset-fuel', scan.buildFuelReportWorkbook(asset, scanEvents, ownerDetails, generatedAt));
  const maintenanceEvents = scanEvents.slice(0,6).map((event,i) => ({
    ...event, photoUrls: i === 0 ? photos : [],
    note: 'Serviced\nWork done: Oil and filter replacement\nCompany: Demo Service\nMechanic: Demo mechanic\nNotes/Problems: Verified service record '+i,
  }));
  reports['asset-maintenance'] = scan.buildMaintenanceReport(asset, maintenanceEvents, ownerDetails, generatedAt, logo);
  assert.ok(reports['asset-maintenance'].includes('Oil and filter replacement'), 'maintenance fixture contains parsed work');
  saveWorkbook('asset-maintenance', scan.buildMaintenanceReportWorkbook(asset, maintenanceEvents, ownerDetails, generatedAt));
  const depreciation = load('lib/asset-depreciation-timeline.ts');
  const depreciationEntries = Array.from({ length: 25 }, (_, i) => ({
    id: 'depreciation-'+i, assetRegisterItemId: asset.id, capturedAtIso: new Date(Date.UTC(2024, i, 14)).toISOString(),
    createdAtIso: date.toISOString(), eventType: 'valuation_saved', eventSource: 'asset_register',
    assetTitle: asset.title, brandName: asset.brandName, modelName: asset.modelName, yearModel: 2021,
    usageAmount: 6000+i*30, usageMetric: 'hours', condition: 'good', replacementPriceExVat: 650000,
    previousValueExVat: 250000-i*1000, newValueExVat: 249000-i*1000,
    differenceValueExVat: -1000, differencePercent: -.4, selectedMethod: 'aim4price',
    depreciationMethodUsed: 'market', metadataJson: { note: 'Saved valuation' },
    estimatedValueExVat: 249000-i*1000, previousEstimatedValueExVat: 250000-i*1000,
    depreciationSincePreviousExVat: 1000, depreciationSincePreviousPercent: .4,
  }));
  reports.depreciation = scan.buildDepreciationReport(asset, depreciationEntries, ownerDetails, generatedAt, logo);
  saveWorkbook('depreciation', scan.buildDepreciationReportWorkbook(asset, depreciationEntries,
    depreciation.buildDepreciationAnnualSummary(depreciationEntries),
    depreciation.buildDepreciationLogSummary(depreciationEntries, asset), ownerDetails, generatedAt));
  const map = load('app/api/asset-map/report/route.ts', ['buildReportHtml', 'buildAssetGpsWorkbook']);
  const mappedAsset = {
    number: 2, title: asset.title, plateLabel: asset.plateLabel, publicAssetCode: asset.publicAssetCode,
    serialNumber: asset.serialNumber, assetTypeLabel: 'Tractors', registerId: 'register-1',
    registerName: 'Demonstration Farm', yearModel: '2021', currentValueRaw: 219725, currentValue: 'R 219 725',
    replacementValueRaw: 650000, replacementValue: 'R 650 000', insuredValueRaw: null, insuredValue: 'Not saved',
    fuel: '100%', financed: 'No', insured: 'Yes', licensed: 'Yes', licenseRegistrationNumber: 'DEMO-123',
    usage: '6 720 hours', condition: 'Good', lastScanned: generatedAt, locationText: 'George',
    photoUrls: photos, latitude: -33.952511, longitude: 22.474037, latLngText: '-33.952511, 22.474037',
    googleMapsUrl: 'https://maps.google.com/?q=-33.952511,22.474037',
  };
  const mapOptions = { generatedDate: '14 September 2026', generatedTime: '10:40', ownerEmail: ownerDetails.businessEmail, logoUrl: logo, scopeLabel: 'Demonstration Farm' };
  // Maps are layout-only here: external tile loading is deliberately disabled.
  reports['asset-map-layout'] = map.buildReportHtml([mappedAsset], mapOptions);
  const gpsWorkbook = map.buildAssetGpsWorkbook([mappedAsset], mapOptions.scopeLabel, date);
  assert.equal(Buffer.from(gpsWorkbook).subarray(0,2).toString(), 'PK', 'GPS XLSX');
  fs.writeFileSync(path.join(out, 'asset-map-gps.xlsx'), gpsWorkbook);

  const register = load('app/api/asset-register/export/route.ts', ['renderRegisterSummaryReportHtml', 'renderFullRegisterReportHtml']);
  const assets = Array.from({ length: 25 }, (_, i) => ({ ...asset, id: 'asset-'+i, publicAssetCode: 'A4P-DEMO-'+i, realisticSellingAssessment: i % 3 === 0 ? null : {priceExVat:180000,assessedAt:'2026-09-14T08:40:00Z',needsReview:i%3===2} }));
  reports.summary = await register.renderRegisterSummaryReportHtml(assets, profile, date, 'https://www.aim4price.com/api/asset-register/export');
  reports['full-register'] = await register.renderFullRegisterReportHtml([{ register: { id: 'register-1', ...profile }, items: assets }], profile, date, 'https://www.aim4price.com/api/asset-register/export');
  const valuation = load('app/api/valuation/report/route.ts', ['normalizePayload', 'renderValuationReportHtml']);
  reports.estimate = valuation.renderValuationReportHtml(valuation.normalizePayload({
    machineTitle: asset.title, sectorLabel: 'Agriculture', familyLabel: 'Tractors',
    selectedMethodLabel: 'atASSET', selectedValueExVat: 219725, replacementPriceExVat: 650000,
    yearSummary: '2021', usageSummary: '6 720 hours', conditionSummary: 'Good', generatedAt: date.toISOString(),
  }, logo));

  const admin = load('lib/admin-work-tracker-report.ts');
  reports.retainer = admin.buildAdminWorkReportHtml({ client: { name: 'Demonstration Farm', accountType: 'owner' },
    generatedAt: date, history: { period: 'month', startIso: '2026-09-01T00:00:00Z', endIso: '2026-10-01T00:00:00Z', sessions: [] } }).replace('/brand/atasset-wordmark-outline.png', logo);
  const fuelSlips = load('lib/fuel-slip-export.ts');
  const slipRecords = Array.from({ length: 35 }, (_, i) => ({
    documentDate: '2026-09-14', supplierName: 'Demonstration Supplier', targetType: 'asset',
    assetTitle: asset.title, latitude: -33.96, longitude: 22.46, documentFileUrl: '/api/capture-requests/demo/files/slip', activityText: 'Delivering feed to Farm A', workAreaText: 'Farm A', assetSerialNumber: 'VIN-DEMO', assetPlateLabel: 'A4P-DEMO', slipNumber: '1234567890123456', litres: 12.345,
    pricePerLitre: 23.67, totalAmount: 292.21, vatAmount: 38.11, fuelType: 'Diesel',
    extractionStatus: 'extracted', reviewRequired: false,
  }));
  reports['fuel-slips'] = fuelSlips.buildFuelSlipReportHtml(slipRecords, { accountName: ownerDetails.businessName, logoUrl: logo });
  fs.writeFileSync(path.join(out, 'fuel-slips.xlsx'), fuelSlips.buildFuelSlipWorkbook(slipRecords));
  return reports;
}

(async () => {
  const reports = await fixtures();
  const font = fs.readFileSync('public/fonts/montserrat-latin.woff').toString('base64');
  for (const name of Object.keys(reports)) {
    reports[name] = reports[name].replace('</head>', '<style>@font-face{font-family:Montserrat;font-style:normal;font-weight:100 900;src:url(data:font/woff;base64,'+font+') format("woff");font-display:block}</style></head>');
  }
  const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  const results = [];
  const failures = [];
  try {
    for (const [name, html] of Object.entries(reports)) {
      if (process.env.REPORT_ONLY && !process.env.REPORT_ONLY.split(',').includes(name)) continue;
      fs.writeFileSync(path.join(out, name+'.html'), html);
      const page = await browser.newPage();
      try {
      assert.ok(html.includes('#edf4f0'), name+' shared palette');
      if (name !== 'fuel-slips') { // This endpoint delivers a binary PDF, with native reader controls.
        assert.ok(html.includes('Save PDF / Print'), name+' standard print button');
        assert.ok(html.includes('window.close()'), name+' close button');
      }
      assert.ok(html.includes('Powered by atASSET'), name+' branded footer');
      await page.setJavaScriptEnabled(false); // Do not auto-open native print dialogs.
      await page.setRequestInterception(true);
      page.on('request', request => {
        if (request.url().startsWith('data:')) request.continue();
        else request.abort(); // Fixture rendering never contacts clients or external services.
      });
      await page.setViewport({ width: 1400, height: 1000, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load' });
      if (name === 'register-compact') {
        assert.equal(await page.$$eval('.fullRegisterStatCard', nodes=>nodes.length),4);
        assert.equal(await page.$$eval('.fullRegisterOwnerDetailsPanel', nodes=>nodes.length),0);
        assert.equal(await page.$eval('.fullRegisterSellingTotal strong', node=>node.textContent),'R 536 000');
        assert.ok(await page.$eval('.fullRegisterIdentifiers', node=>node.textContent.includes('EC240V11609')));
      }
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.screenshot({ path: path.join(out,name+'-desktop.png'), fullPage: true });
      // Small synthetic previews can be inspected through CI logs when a local
      // checkout is unavailable. No production data or external assets are used.
      await page.setViewport({ width: 1400, height: 1100, deviceScaleFactor: 0.7 });
      const preview = await page.screenshot({ type: 'jpeg', quality: 60, encoding: 'base64' });
      console.log('REPORT_PREVIEW:'+name+':'+preview);
      for (const width of [390, 768, 1400]) {
        await page.setViewport({ width, height: 1000 });
        const size = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          width: document.documentElement.clientWidth,
        }));
        assert.ok(size.scroll <= size.width+2, name+' overflows screen at '+width+': '+JSON.stringify(size));
      }
      await page.screenshot({ path: path.join(out,name+'-screen.png'), fullPage: true });
      await page.emulateMediaType('print');
      const printState = await page.evaluate(() => {
        const sheet = document.querySelector('.assetReportPage,.fullRegisterPage,.reportPage,.assetMapReportPage,.paper,.page');
        return {
          toolbarVisible: [...document.querySelectorAll('.assetReportScreenBar,.screenBar,.assetMapReportScreenBar,.actions')].some(node => getComputedStyle(node).display !== 'none'),
          overflow: sheet && getComputedStyle(sheet).overflow,
          shadow: sheet && getComputedStyle(sheet).boxShadow,
          rootBackground: getComputedStyle(document.documentElement).backgroundColor,
          height: sheet?.clientHeight, scroll: sheet?.scrollHeight,
        };
      });
      assert.equal(printState.toolbarVisible, false, name+' print toolbar');
      assert.equal(printState.shadow, 'none', name+' print sheet shadow');
      assert.equal(printState.rootBackground, 'rgb(255, 255, 255)', name+' printed paper background');
      assert.ok(printState.scroll <= printState.height+2 || printState.overflow === 'visible', name+' clips print content');
      const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
      const parsed = await PDFDocument.load(pdf);
      const pages = parsed.getPageCount();
      assert.ok(pages >= 1, name+' empty PDF');
      if (name === 'register-compact') assert.equal(pages, 1, 'two-asset report and footer fit on one page');
      if (['maintenance','asset-maintenance','ownership','full-register','register-umbrella'].includes(name)) assert.ok(pages > 1, name+' must exercise multiple pages');
      const pdfPath = path.join(out,name+'.pdf');
      fs.writeFileSync(pdfPath,pdf);
      const extracted = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' });
      fs.writeFileSync(path.join(out,name+'-text.txt'),extracted);
      const pageTexts = extracted.split('\f').filter((text, index, all) => index < all.length-1 || text.trim());
      assert.equal(pageTexts.length, pages, name+' PDF text page count');
      if (name === 'full-register') assert.ok(pageTexts[0].includes('Register Values'), 'full register must not leave a mostly empty cover');
      assert.ok(pageTexts.every(text => text.trim().length > 0), name+' blank PDF page');
      assert.ok(extracted.includes('Powered by atASSET'), name+' missing printed footer');
      assert.doesNotMatch(extracted, /Page 0\b/, name+' invalid page counter');
      // Render every printed page for artifact review, plus compact first/last
      // previews in logs for remote review of page breaks and footers.
      execFileSync('pdftoppm', ['-png', '-scale-to', '1400', pdfPath, path.join(out,name+'-page')]);
      for (const pageNumber of new Set([1, pages])) {
        const prefix = path.join(out,name+'-preview-'+pageNumber);
        execFileSync('pdftoppm', ['-jpeg', '-jpegopt', 'quality=65', '-scale-to', '1100', '-f', String(pageNumber), '-l', String(pageNumber), '-singlefile', pdfPath, prefix]);
        console.log('PDF_PREVIEW:'+name+'-page-'+pageNumber+':'+fs.readFileSync(prefix+'.jpg').toString('base64'));
      }
      results.push({ report: name, pages, screenWidths: [390,768,1400], printToolbarHidden: true });
      console.log('PASS '+name+': '+pages+' PDF pages, 3 screen widths');
      } catch (error) {
        failures.push(name+': '+error.message);
        results.push({ report: name, error: error.message });
        console.error('FAIL '+name+': '+error.message);
      } finally {
        await page.close();
      }
    }
    assert.equal(failures.length, 0, failures.join('\n'));
  } finally {
    fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
