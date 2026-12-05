export const coverTermChoices = {
  basis:['Full value','First loss','Other','To confirm'],
  scope:['This item','Group','Location'],
  period:['Per event','Per period','Other'],
};

export type CoverTerm = {cover:string; basis?:string; scope?:string; period?:string; limit?:string; percent?:string;
  declared?:string; wording?:string; excess?:string; effective?:string; confirmed?:string};

const keys = new Set(['cover','basis','scope','period','limit','percent','declared','wording','excess','effective','confirmed']);
export function coverTerms(raw?:string): CoverTerm[] {
  if (!raw) return [];
  if (raw.length>64000) throw Error('Shorten the cover wording.');
  const entries:unknown = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length>60) throw Error('Invalid cover terms.');
  const seen=new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry!=='object' || Array.isArray(entry) || typeof entry.cover!=='string' || !entry.cover.trim() || seen.has(entry.cover)) throw Error('Choose a confirmed cover.');
    seen.add(entry.cover);
    for (const [key,value] of Object.entries(entry)) {
      if (!keys.has(key) || typeof value!=='string' || value.length>(key==='cover'?2000:600)) throw Error('Check the cover wording.');
      if (!value) continue;
      const choices=coverTermChoices[key as keyof typeof coverTermChoices];
      if (Object.hasOwn(coverTermChoices,key) && !choices.includes(value)) throw Error('Choose a schedule option.');
      if (['limit','percent','declared'].includes(key) && (!/^\d{1,12}(\.\d{1,2})?$/.test(value) || key==='percent' && Number(value)>100)) throw Error('Enter a valid limit or percentage.');
      if ((key==='effective' || key==='confirmed') && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)) throw Error('Enter a valid schedule date.');
    }
  }
  return entries as CoverTerm[];
}

export function replaceCoverTerm(terms: CoverTerm[], draft: CoverTerm) {
  const next = terms.filter(term => term.cover !== draft.cover);
  if (Object.entries(draft).some(([key,value]) => key !== 'cover' && value)) next.push(draft);
  const raw = next.length ? JSON.stringify(next) : '';
  coverTerms(raw);
  return raw;
}

export function describeCoverTerm(term:CoverTerm) {
  const rand=(amount:string)=>'R '+Number(amount).toLocaleString('en-ZA',{maximumFractionDigits:2}).replace(/[,\u00a0\u202f]/g,' ');
  return [term.basis,term.limit && rand(term.limit),term.percent && term.percent+'%',term.scope,term.period,
    term.declared && 'Declared value '+rand(term.declared),term.excess && 'Excess '+term.excess,term.wording,
    term.effective && 'Effective '+term.effective,term.confirmed && 'Confirmed '+term.confirmed].filter(Boolean).join(' · ');
}

// Vehicle values belong to the previous own-damage cover; wording and dates still apply.
export function withoutVehicleValues(term:CoverTerm):CoverTerm {
  const {basis,limit,percent,declared,...remaining}=term;
  return remaining;
}
