import { categorySummary } from './cost-categories';
import { availableBudget, budgetStatusLabel, budgetUsageLabel, type TrackedBudget } from './budget-tracking';
import { REPORT_THEME_CSS, REPORT_TOOLBAR_CSS } from './report-theme';
import type { XlsxSheet } from './simple-xlsx';
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const money = (value: number) => `R ${value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function includeForecast(budget: TrackedBudget, override?: boolean) {
  return budget.expected !== undefined && (override ?? budget.includeRecurringCosts ?? true);
}
function scheduledCosts(budget: TrackedBudget) {
  return (budget.recurringCosts ?? []).filter(cost => !cost.paused && cost.count > 0);
}
function recurringSection(budget: TrackedBudget, override?: boolean) {
  if (!includeForecast(budget, override)) return '';
  const lines = scheduledCosts(budget).map(cost => `<li>${escape(cost.description)} · ${escape(cost.nextDue)} · ${cost.count} ${cost.count === 1 ? 'payment' : 'payments'} · ${cost.allocationNeeded ? 'Allocation needed' : money(cost.expected)}</li>`);
  return `<section><h3>Expected recurring costs</h3><p>${money(budget.expected ?? 0)} scheduled · ${money(availableBudget(budget, true))} available after recurring costs</p>
    ${lines.length ? '<ul>' + lines.join('') + '</ul>' : '<p>No recurring costs scheduled for ' + escape(budget.periodLabel) + '.</p>'}</section>`;
}
function budgetSection(b: TrackedBudget, recurringOverride?: boolean) {
  const members = b.members ?? [];
  const metadata = [b.period === 'monthly' ? 'Monthly' : 'Annual', b.periodLabel,
    b.includeVat === false ? 'Excl. VAT' : 'Incl. VAT', categorySummary(b.categories)].join(' · ');
  return `<article class="assetReportSection">
    <header class="budgetHeading"><h2>${escape(b.assetTitle)}</h2><strong>${escape(budgetStatusLabel(b))}</strong></header>
    <p>${escape(metadata)}</p>
    <dl><div><dt>Recorded spending</dt><dd>${money(b.spent)}</dd></div><div><dt>Budget</dt><dd>${money(b.amount)}</dd></div>
    <div><dt>${b.overBy > 0 ? 'Over budget' : 'Remaining'}</dt><dd>${money(b.overBy > 0 ? b.overBy : b.remaining)}</dd></div></dl>
    <div class="track"><div class="fill ${escape(b.status)}" style="width:${Math.max(0, Math.min(100, b.percentUsed))}%"></div></div>
    <p>${escape(budgetUsageLabel(b.percentUsed))} · Alert at ${b.warningPercent}% · Fuel ${b.includeFuelSlipCosts ? 'included' : 'excluded'}</p>
    ${members.length ? `<section><h3>Group assets</h3><table class="assetReportTable"><thead><tr><th>Asset</th><th>Recorded spending</th></tr></thead><tbody>
      ${members.map(member => `<tr><td>${escape(member.title)}</td><td>${money(member.spent)}</td></tr>`).join('')}
      </tbody></table></section>` : ''}
    ${recurringSection(b, recurringOverride)}</article>`;
}

export function buildBudgetReportHtml(budgets: TrackedBudget[], generated: string, recurringOverride?: boolean, pdfUrl?: string) {
  const title = 'Budget Tracking Report';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title><style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 13px/1.45 "Montserrat","Segoe UI",Arial,sans-serif; }
  .assetReportPage { width: min(100%, 210mm); margin: 18px auto; padding: 11mm; background: white; }
  .assetReportHeader,.budgetHeading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .assetReportHeader { padding-bottom: 12px; border-bottom: 2px solid var(--brand); }
  .assetReportHeader span,p,dt { color: var(--muted); }
  .assetReportOverview { padding: 18px; margin: 16px 0; background: var(--brand-soft); }
  h1,h2,h3,p,dl { margin: 0; }
  h1 { font-size: 24px; } h2 { font-size: 18px; } h3 { font-size: 14px; margin: 14px 0 5px; }
  .assetReportSection { border: 1px solid var(--line-strong); padding: 15px; margin: 12px 0; overflow-wrap: anywhere; }
  .budgetHeading strong { color: var(--brand); } p { margin: 5px 0; }
  dl { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 10px; margin: 12px 0; background: var(--brand-wash); padding: 10px; }
  dd { margin: 3px 0 0; font-size: 17px; font-weight: 700; }
  .track { height: 7px; background: var(--line); border-radius: 6px; overflow: hidden; }
  .fill { height: 100%; background: var(--brand-secondary); } .warning { background: #a76b12; } .over_budget { background: #b44242; }
  table { width: 100%; border-collapse: collapse; } th,td { padding: 5px 8px; text-align: left; border-bottom: 1px solid var(--line); }
  th:last-child,td:last-child { text-align: right; } li { break-inside: avoid; }
  h2,h3,dl,.budgetHeading { break-inside: avoid; } h3,.budgetHeading { break-after: avoid; }
  footer { border-top: 1px solid var(--line); font-size: 11px; color: var(--muted); }
  @media screen and (max-width: 600px) { .assetReportPage { padding: 16px; } dl { grid-template-columns: 1fr; } }
  ${REPORT_TOOLBAR_CSS}
  ${REPORT_THEME_CSS}
  </style></head><body>
  <nav class="assetReportScreenBar" aria-label="Report actions"><strong class="assetReportScreenText">${title}</strong>
    <div class="assetReportScreenActions"><button type="button" class="assetReportButton" onclick="window.close()">Close</button>
    <button type="button" class="assetReportButton" onclick="window.print()">Save PDF / Print</button>
    ${pdfUrl ? `<a class="assetReportButton assetReportButtonPrimary" data-report-pdf href="${escape(pdfUrl)}">Download PDF</a>` : ''}</div></nav>
  <main class="assetReportPage"><header class="assetReportHeader"><strong>Aim4price</strong><span>Generated ${escape(generated)}</span></header>
  <section class="assetReportOverview"><h1 class="assetReportTitle">${title}</h1><p>${budgets.length} ${budgets.length === 1 ? 'budget' : 'budgets'}</p></section>
  ${budgets.map(b => budgetSection(b, recurringOverride)).join('')}
  <footer class="assetReportFooter">Actual spending comes from Cost Ledger records dated within each budget period. Budgets may overlap.</footer></main></body></html>`;
}
export function buildBudgetWorkbook(budgets: TrackedBudget[], generated: string, recurringOverride?: boolean): XlsxSheet[] {
  const included = budgets.filter(budget => includeForecast(budget, recurringOverride));
  const withForecast = included.length > 0;
  const sheets: XlsxSheet[] = [{ name: 'Budgets', orientation: 'landscape', freezeRow: 4, columns: [42,16,24,20,20,20,20,18,18,18,26,26,18,...(withForecast ? [24,30] : [])], rows: [
    [{ value: 'Budget Tracking Report', style: 'title' }],
    [{ value: `Generated ${generated} · Current budget periods`, style: 'subtitle' }],
    [{ value: 'Budgets may overlap. Do not add their totals together.', style: 'note' }],
    ['Asset scope','Period','Current period','Budget','Recorded spending','Remaining','Over budget','Used','Alert at','Fuel included','Status','Categories','VAT basis',...(withForecast ? ['Expected recurring costs','Available after recurring costs'] : [])].map(value => ({ value, style: 'tableHeader' })),
    ...budgets.map(b => [b.assetTitle,b.period,b.periodLabel,...[b.amount,b.spent,b.remaining,b.overBy].map(value => ({ value, style: 'currency' as const })),{ value: b.percentUsed / 100, style: 'percent' as const },{ value: b.warningPercent / 100, style: 'percent' as const },b.includeFuelSlipCosts,budgetStatusLabel(b),categorySummary(b.categories),b.includeVat === false ? 'Excl. VAT' : 'Incl. VAT',
      ...(withForecast ? includeForecast(b, recurringOverride) ? [b.expected ?? 0, availableBudget(b, true)].map(value => ({value,style:'currency' as const})) : [null,null] : [])]),
  ] }];
  const memberRows = budgets.flatMap(budget => (budget.members ?? []).map(member => [
    budget.assetTitle, budget.periodLabel, member.title, {value: member.spent, style: 'currency' as const},
  ]));
  if (memberRows.length) sheets.push({
    name: 'Group assets', orientation: 'landscape', freezeRow: 1, columns: [36,22,42,22],
    rows: [
      ['Budget','Period','Asset','Recorded spending'].map(value => ({value,style:'tableHeader'})),
      ...memberRows,
    ],
  });
  if (withForecast) sheets.push({
    name: 'Recurring costs', orientation: 'landscape', freezeRow: 1, columns: [36,22,40,18,14,24,25],
    rows: [
      ['Budget','Period','Recurring cost','Next due','Payments','Expected amount','Allocation'].map(value => ({value,style:'tableHeader'})),
      ...included.flatMap(budget => scheduledCosts(budget).map(cost => [budget.assetTitle,budget.periodLabel,cost.description,cost.nextDue,cost.count,
        {value:cost.expected,style:'currency' as const},cost.allocationNeeded ? 'Allocation needed' : ''])),
    ],
  });
  return sheets;
}
