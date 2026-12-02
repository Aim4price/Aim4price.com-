// MM-end follows the last day of a month, including leap years. MM-DD is a fixed day.
export const defaultYearEnd = '12-end';

export function validYearEnd(value:unknown): value is string {
  if (typeof value !== 'string' || !/^(0[1-9]|1[0-2])-(end|0[1-9]|[12][0-9]|3[01])$/.test(value)) return false;
  const [month,day] = value.split('-');
  return day==='end' || Number(day)<=new Date(Date.UTC(2000,Number(month),0)).getUTCDate();
}

export function financialPeriod(date:string, yearEnd = defaultYearEnd) {
  const [month, day] = (validYearEnd(yearEnd) ? yearEnd : defaultYearEnd).split('-');
  function closing(year:number) {
    const last = new Date(Date.UTC(year,Number(month),0)).getUTCDate();
    return new Date(Date.UTC(year,Number(month)-1,day==='end' ? last : Math.min(Number(day),last)));
  }
  const year = Number(date.slice(0,4));
  const endYear = date > closing(year).toISOString().slice(0,10) ? year+1 : year;
  const start = closing(endYear-1);
  start.setUTCDate(start.getUTCDate()+1);
  return {start:start.toISOString().slice(0,10),end:closing(endYear).toISOString().slice(0,10)};
}
