import { createXlsxWorkbook } from './simple-xlsx';
import { renderReportHtmlToPdf } from './report-pdf';
import { REPORT_THEME_CSS } from './report-theme';
import type { AudienceReport } from './register-audience-report';
const escape = (v:unknown) => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

export async function audienceExport(report:AudienceReport,format:'pdf'|'xlsx',summary:boolean) {
  const rows = summary ? report.summary : report.rows;
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const title = report.audience+' '+(summary ? 'summary' : 'asset register');
  const buffer = format === 'xlsx' ? createXlsxWorkbook([{name:'Register',columns:columns.map(c=>Math.max(c.length+3,20)),freezeRow:3,
    rows:[[{value:title,style:'title'}],[{value:report.date,style:'subtitle'}],columns.map(value=>({value,style:'tableHeader'})),
      ...rows.map(row=>columns.map(key=>row[key] ?? ''))]}]) :
    await renderReportHtmlToPdf(`<!doctype html><html><head><style>${REPORT_THEME_CSS}
      body{font:12px Arial;color:#173c32}section{break-inside:avoid}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #d6e4dd}
      </style></head><body><h1>${escape(title)}</h1><p>${escape(report.date)}</p>${rows.map(row=>summary ?
      '<p>'+(row.Section?escape(row.Section)+' · ':'')+escape(row.Metric)+' · '+escape(row.Count)+'</p>' :
      '<section><h2>'+escape(row.Asset)+'</h2><table>'+Object.entries(row).filter(([key])=>key!=='Asset').map(([key,value])=>'<tr><th>'+escape(key)+'</th><td>'+escape(value)+'</td></tr>').join('')+'</table></section>').join('')}</body></html>`);
  return new Response(new Uint8Array(buffer),{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',
    'Content-Disposition':`attachment; filename="Aim4price-${title.replaceAll(' ','-')}.${format}"`,'Cache-Control':'private, no-store'}});
}
