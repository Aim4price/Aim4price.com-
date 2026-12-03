import { audienceDisplayLabel } from './asset-partner-labels';
import { createXlsxWorkbook, type XlsxSheet } from './simple-xlsx';
import { renderReportHtmlToPdf } from './report-pdf';
import {partnerSummary} from './partner-summary';
import { financeDisplayValue } from './finance-summary';
import { licenceDisplayDate } from './licence-summary';
import { REPORT_THEME_CSS } from './report-theme';
import type { AudienceReport, ReportRow } from './register-audience-report';
const escape = (v:unknown) => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

export function audienceSheet(name:string,title:string,date:string,rows:ReportRow[]):XlsxSheet {
  const columns=[...new Set(rows.flatMap(row=>Object.keys(row)))];
  return {name,columns:columns.map(c=>Math.max(c.length+3,20)),freezeRow:3,
    rows:[[{value:title,style:'title'}],[{value:date,style:'subtitle'}],columns.map(value=>({value,style:'tableHeader'})),
      ...rows.map(row=>columns.map(key=>row[key] ?? ''))]};
}

function table(entries:[string,string|number][]) {
  return '<table>'+entries.map(([key,value])=>'<tr><th>'+escape(key)+'</th><td>'+escape(value)+'</td></tr>').join('')+'</table>';
}

async function partnerSummaryHtml(report:AudienceReport, presentation:NonNullable<ReturnType<typeof partnerSummary>>) {
  const { getFallbackReportLogoUrl } = await import('./report-logo');
  const { MAINTENANCE_REPORT_FONT_CSS } = await import('./maintenance-report-style');
  const highlights = presentation.highlights.map(({label,count}) =>
    `<div><span>${escape(label)}</span><strong>${count}</strong></div>`).join('');
  const sections = presentation.sections.map(({name:section,columns,groups}) => {
    const tables = groups.map(group => {
      const heading = section === 'Renewals' ? `<h3>${escape(group.title)} · ${group.rows.length}</h3>` : '';
      if (!group.rows.length) return '<p>No assets in this selection.</p>';
      const header = columns.map(col => `<th scope="col">${escape(col)}</th>`).join('');
      const body = group.rows.map(row => '<tr>'+columns.map(col => `<td>${escape(row[col])}</td>`).join('')+'</tr>').join('');
      return `${heading}<table class="assetReportTable"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
    }).join('');
    return `<section><h2>${section}</h2>${tables || '<p>'+escape(presentation.empty)+'</p>'}</section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(presentation.title)}</title><style>
    ${MAINTENANCE_REPORT_FONT_CSS}
    @page {size:A4 portrait;margin:13mm 12mm 16mm}
    * {box-sizing:border-box}
    body {margin:0;font:10pt/1.4 Montserrat,Arial,sans-serif}
    .assetReportHeader {display:flex;gap:10px;align-items:center;border-bottom:1px solid;padding-bottom:10px}
    .assetReportHeader img {width:44px;height:44px;object-fit:contain}
    h1 {margin:0;font-size:19pt} .asOf {margin-left:auto;text-align:right;font-size:9pt}
    .assetReportOverview {display:flex;border:1px solid;margin:14px 0;break-inside:avoid}
    .assetReportIdentity {flex:1;min-width:0;padding:14px}
    .assetReportTitle {font-size:16pt;margin:4px 0 0}
    .assetReportValuationCard {display:flex;align-items:center;gap:20px;padding:10px 16px}
    .assetReportValuationCard span,.assetReportKicker {font-size:8pt}
    .assetReportValuationCard strong {display:block;font-size:17pt}
    h2,h3 {break-after:avoid;margin:13px 0 5px} h2 {font-size:13pt} h3 {font-size:10pt}
    table {width:100%;table-layout:fixed;border-collapse:collapse;font-size:9pt}
    th,td {text-align:left;padding:5px 7px;border:1px solid;vertical-align:top;overflow-wrap:anywhere}
    section:first-of-type td:last-child, section:first-of-type th:last-child {text-align:right}
    section:not(:first-of-type) th:first-child {width:28%}
    .assetReportFooter {border-top:1px solid;font-size:8pt}
    ${REPORT_THEME_CSS}
    </style></head><body><header class="assetReportHeader"><img alt="" src="${escape(await getFallbackReportLogoUrl())}"><h1>${escape(presentation.title)}</h1>
    <div class="asOf">Paperwork as at<br><strong>${escape(licenceDisplayDate(report.date))}</strong></div></header>
    <div class="assetReportOverview"><div class="assetReportIdentity"><span class="assetReportKicker">Asset register</span>
    <h2 class="assetReportTitle">${escape(report.businessName || 'Selected assets')}</h2></div><div class="assetReportValuationCard">${highlights}</div></div>
    ${sections}<footer class="assetReportFooter">Powered by Aim4price.com</footer></body></html>`;
}

export async function audienceExport(report:AudienceReport,format:'pdf'|'xlsx',summary:boolean, reportName = '', documentBase?:string) {
  const rows = summary ? report.summary : report.rows;
  const presentation = summary ? partnerSummary(report.audience,rows) : null;
  const roleTitle = presentation ? presentation.title : audienceDisplayLabel(report.audience)+' '+(summary ? 'summary' : 'asset register');
  const title = !summary && reportName ? reportName+' · '+roleTitle : roleTitle;
  const topics = summary ? undefined : report.topics;
  let buffer:Buffer;
  if (format==='xlsx') {
    const sheets = presentation ? presentation.sections.map(({name:section,groups}) => {
      const entries = groups.flatMap(group => group.rows.map(row => {
        const {Section, ...fields} = row;
        return fields;
      }));
      return audienceSheet(section,title+' · '+section,report.date,entries);
    }) : [audienceSheet('Register',title,report.date,rows)];
    for (const topic of topics ?? []) sheets.push(audienceSheet(topic.name,topic.name,report.date,topic.rows));
    buffer=createXlsxWorkbook(sheets);
  } else if (presentation) {
    buffer=await renderReportHtmlToPdf(await partnerSummaryHtml(report,presentation));
  } else {
    const content=rows.map((row,index)=>{
      if(summary) return '<p>'+(row.Section?escape(row.Section)+' · ':'')+escape(row.Metric)+' · '+escape(row.Count)+'</p>';
      const entries=Object.entries(row).filter(([key])=>key!=='Asset');
      const links=documentBase ? report.documents?.filter(d=>d.assetIndex===index) : undefined;
      const visibleEntries=links?.length ? entries.filter(([key])=>key!=='Documents') : entries;
      let details=table(report.audience==='Financier' ? visibleEntries.map(([field,value])=>[field,financeDisplayValue(field,value)]) : visibleEntries);
      if(links?.length) {
        details+='<h3>Shared documents</h3>'+links.map(doc=>{
          const url=new URL(encodeURIComponent(doc.assetId)+'/documents',documentBase);
          url.searchParams.set('id',doc.id);
          return '<p><a href="'+escape(url.href)+'">'+escape(doc.title)+'</a></p>';
        }).join('');
      }
      for (const topic of topics ?? []) {
        const facts=Object.entries(topic.rows[index]).filter(([key,value])=>
          key!=='Asset' && key!=='Serial / VIN' && value!=='Not available' && value!=='');
        if(facts.length) details+='<h3>'+escape(topic.name)+'</h3>'+table(facts);
      }
      return '<section><h2>'+escape(row.Asset)+'</h2>'+details+'</section>';
    }).join('');
    buffer=await renderReportHtmlToPdf(`<!doctype html><html><head><title>${escape(title)}</title><style>${REPORT_THEME_CSS}
      body{font:12px Arial;color:#173c32}section{break-inside:${topics?'auto':'avoid'}}h2,h3{break-after:avoid}
      table{width:100%;border-collapse:collapse}tr{break-inside:avoid}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #d6e4dd;overflow-wrap:anywhere}
      </style></head><body><h1>${escape(title)}</h1><p>${report.businessName?escape(report.businessName)+' · ':''}${escape(report.date)}</p>${content}</body></html>`);
  }
  return new Response(new Uint8Array(buffer),{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',
    'Content-Disposition':`attachment; filename="Aim4price-${roleTitle.replaceAll(' ','-')}.${format}"`,'Cache-Control':'private, no-store'}});
}
