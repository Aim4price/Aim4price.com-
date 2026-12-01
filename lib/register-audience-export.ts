import { createXlsxWorkbook, type XlsxSheet } from './simple-xlsx';
import { renderReportHtmlToPdf } from './report-pdf';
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

export async function audienceExport(report:AudienceReport,format:'pdf'|'xlsx',summary:boolean) {
  const rows = summary ? report.summary : report.rows;
  const title = report.audience+' '+(summary ? 'summary' : 'asset register');
  const topics = summary ? undefined : report.topics;
  let buffer:Buffer;
  if (format==='xlsx') {
    const sheets=[audienceSheet('Register',title,report.date,rows)];
    for (const topic of topics ?? []) sheets.push(audienceSheet(topic.name,topic.name,report.date,topic.rows));
    buffer=createXlsxWorkbook(sheets);
  } else {
    const content=rows.map((row,index)=>{
      if(summary) return '<p>'+(row.Section?escape(row.Section)+' · ':'')+escape(row.Metric)+' · '+escape(row.Count)+'</p>';
      const entries=Object.entries(row).filter(([key])=>key!=='Asset');
      let details=table(entries);
      for (const topic of topics ?? []) {
        const facts=Object.entries(topic.rows[index]).filter(([key,value])=>
          key!=='Asset' && key!=='Serial / VIN' && value!=='Not recorded' && value!=='');
        if(facts.length) details+='<h3>'+escape(topic.name)+'</h3>'+table(facts);
      }
      return '<section><h2>'+escape(row.Asset)+'</h2>'+details+'</section>';
    }).join('');
    buffer=await renderReportHtmlToPdf(`<!doctype html><html><head><style>${REPORT_THEME_CSS}
      body{font:12px Arial;color:#173c32}section{break-inside:${topics?'auto':'avoid'}}h2,h3{break-after:avoid}
      table{width:100%;border-collapse:collapse}tr{break-inside:avoid}th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #d6e4dd;overflow-wrap:anywhere}
      </style></head><body><h1>${escape(title)}</h1><p>${escape(report.date)}</p>${content}</body></html>`);
  }
  return new Response(new Uint8Array(buffer),{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',
    'Content-Disposition':`attachment; filename="Aim4price-${title.replaceAll(' ','-')}.${format}"`,'Cache-Control':'private, no-store'}});
}
