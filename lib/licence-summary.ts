import { licenceCanRenew, licenceLabels, parseLicenceStatus } from './licence-share-readiness';
import type { ReportRow } from './register-audience-report';

export const licenceSections = ['Overview', 'Renewals', 'Asset list'] as const;
export type LicenceSection = typeof licenceSections[number];

export const licenceColumns: Record<LicenceSection, string[]> = {
  Overview: ['Licence status', 'Assets'],
  Renewals: ['Asset', 'Registration', 'Expiry date', 'Renewal submitted'],
  'Asset list': ['Asset', 'Registration', 'Licence type', 'Licence status', 'Expiry date'],
};

const windows = ['Expired', 'Due in 0–30 days', 'Due in 31–60 days', 'Due in 61–90 days',
  'Other submitted renewals', 'Expiry date missing'] as const;
const missing = 'Not recorded';
const dateFormat = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});

export function reportDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value ? time : null;
}

export function licenceDisplayDate(value: unknown) {
  const day = reportDay(value);
  return day === null ? missing : dateFormat.format(day);
}

function renewalWindow(expired: boolean, days: number | null, submitted: boolean) {
  if (expired) return windows[0];
  if (days === null) return windows[5];
  if (days <= 30) return windows[1];
  if (days <= 60) return windows[2];
  if (days <= 90) return windows[3];
  return submitted ? windows[4] : null;
}

/** Project only the licence fields needed by both the summary dialog and its export. */
export function licenceSummaryRows(rows: ReportRow[], date: string): ReportRow[] {
  const today = reportDay(date);
  if (today === null) throw Error('Invalid licence reporting date.');
  const counts = new Map<string, number>();
  const assets: ReportRow[] = [];
  const renewals: ReportRow[] = [];
  const followups:ReportRow[]=[];
  for (const row of rows) {
    const savedStatus = parseLicenceStatus(row.Status) ?? 'unknown';
    const renewable = licenceCanRenew(savedStatus);
    const expiry = renewable ? reportDay(row.Expiry) : null;
    const days = expiry === null ? null : (expiry - today) / 86_400_000;
    const expired = savedStatus === 'expired' || (days !== null && days < 0);
    const status = expired ? licenceLabels.expired : licenceLabels[savedStatus];
    counts.set(status, (counts.get(status) ?? 0) + 1);
    const identity = {Asset: row.Asset, Registration: row.Registration ?? (savedStatus === 'unknown' ? missing : '—')};
    const expiryLabel = renewable ? licenceDisplayDate(row.Expiry) : '—';
    assets.push({Section:'Asset list', ...identity, 'Licence type':row['Licence type'] ?? (renewable ? missing : '—'),
      'Licence status':status, 'Expiry date':expiryLabel});
    if (row['Follow-up']==='Waiting for information') {
      const when=reportDay(row['Review date']);
      const what=[row['Information needed'],row['Waiting for'],row['Expected from']].filter(v=>v && v!==missing).join(' · ') || 'Information';
      followups.push({Section:'Follow-ups',Asset:row.Asset,Action:(when!==null && when<=today?'Review due · ':'Waiting for · ')+what,Date:when===null?'—':licenceDisplayDate(row['Review date'])});
    }
    if (!renewable) continue;
    const submitted = row['Renewal submitted?'] === 'Yes';
    const window = renewalWindow(expired, days, submitted);
    if (window) {
      const submissionDate = licenceDisplayDate(row['Submission date']);
      const submission = submitted ? (submissionDate === missing ? 'Yes · date not recorded' : 'Yes · ' + submissionDate)
        : row['Renewal submitted?'] || missing;
      renewals.push({Section:'Renewals', Window:window, ...identity, 'Expiry date':expiryLabel,
        'Renewal submitted':submission, SortDate:expiry === null ? '9999-12-31' : String(row.Expiry)});
    }
  }
  const byName = (a:ReportRow, b:ReportRow) => String(a.Asset).localeCompare(String(b.Asset), 'en-ZA', {numeric:true});
  assets.sort(byName);
  renewals.sort((a,b) => String(a.SortDate).localeCompare(String(b.SortDate)) || byName(a,b));
  const overview: ReportRow[] = [{Section:'Overview', 'Licence status':'Total assets', Assets:rows.length}];
  for (const label of Object.values(licenceLabels)) {
    overview.push({Section:'Overview', 'Licence status':label, Assets:counts.get(label) ?? 0});
  }
  return [...overview, ...renewals.map(({SortDate, ...row}) => row), ...assets,...followups];
}

export function licenceTables(rows:ReportRow[], section:LicenceSection) {
  const selected = rows.filter(row => row.Section === section);
  if (section === 'Renewals') {
    return windows.map(title => ({title, rows:selected.filter(row => row.Window === title)}))
      .filter(group => group.rows.length);
  }
  return [{title:section === 'Overview' ? 'Status breakdown' : 'Assets', rows:selected}];
}

export function licenceHighlights(rows:ReportRow[]) {
  const renewals = rows.filter(row => row.Section === 'Renewals');
  return [
    {label:'Expired', count:renewals.filter(row => row.Window === windows[0]).length},
    {label:'Due within 30 days', count:renewals.filter(row => row.Window === windows[1]).length},
  ];
}
