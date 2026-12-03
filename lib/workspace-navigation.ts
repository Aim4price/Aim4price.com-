import { isMiddlemanAccountSubtype } from './middleman-account';

export type WorkspaceRole = 'owner' | 'business' | 'middleman';

export function workspaceRole(accountType?: string | null, subtype?: string | null, plan?: string | null): WorkspaceRole | null {
  if (accountType === 'owner') return 'owner';
  if (plan === 'free' || accountType === 'business') return 'business';
  if (accountType === 'dealer') return isMiddlemanAccountSubtype(subtype) ? 'middleman' : 'business';
  return null;
}

export function receivedAssetsHref(accountType?: string | null, plan?: string | null) {
  if (accountType === 'business') return '/business';
  return plan === 'free' ? '/shared-enquiries' : '/leads';
}

export function workspaceHeader(role: WorkspaceRole, receivedHref: string) {
  const primary = {
    owner: {key:'asset-register', href:'/asset-register', label:'Asset Register'},
    business: {key:'leads', href:receivedHref, label:'Shared Assets'},
    middleman: {key:'marketplace', href:'/marketplace', label:'Marketplace'},
  } as const;
  const workspace = {key:'workspace', href:'/workspace', label:'Workspace'} as const;
  return [
    {key:'home', href:'/', label:'Home'},
    ...(role === 'owner' ? [primary.owner, workspace] : [workspace, primary[role]]),
    {key:'valuation', href:'/valuation', label:'Value Asset'},
  ] as const;
}

const cards = {
  register: ['Asset Register','/asset-register'],
  value: ['Value Asset','/valuation'],
  marketplace: ['Marketplace','/marketplace/browse'],
  discovery: ['Discovery','/asset-discovery'],
  registers: ['Manage Registers','/asset-registers'],
  map: ['Asset Map','/asset-map'],
  maintenance: ['Maintenance','/maintenance'],
  costs: ['Cost Ledger','/my-invoices?view=costs'],
  budgets: ['Budgets','/budgets'],
  fuel: ['Fuel Slips','/fuel?view=slips'],
  storage: ['Fuel Storage','/fuel?view=storage'],
  documents: ['Documents','/documents'],
  shared: ['Shared Assets','/leads'],
  parts: ['Parts & Stock','/parts'],
  tracking: ['Maintenance Tracking','/tracking'],
  businessCosts: ['Cost Ledger','/dealer-costs'],
  showroom: ['My Showroom','/my-showroom'],
  template: ['Advert Template','/ad-studio?mode=template'],
  advert: ['Create Advert','/ad-studio?mode=create'],
  account: ['Account','/account'],
} as const;
export type CardKey = keyof typeof cards;
const inventories: Record<WorkspaceRole, CardKey[]> = {
  owner: ['registers','value','map','maintenance','fuel','storage','costs','budgets','documents','marketplace','discovery','account'],
  business: ['shared','value','marketplace','discovery','register','registers','parts','tracking','businessCosts','documents','showroom','template','advert'],
  middleman: ['marketplace','discovery','showroom','value','template','advert','account'],
};
const freeCards = new Set<CardKey>(['shared','value','marketplace','discovery','account']);
const licensingCards: CardKey[] = ['shared', 'value', 'register', 'marketplace'];

export function workspaceCards(role: WorkspaceRole, free: boolean, receivedHref: string, subtype?: string | null) {
  const licensing = role === 'business' && subtype === 'licensing-services';
  const keys = licensing ? licensingCards : inventories[role];
  return keys.map(key => {
    const [label,href] = cards[key];
    return {
      key,
      label: licensing && key === 'value' ? 'Value Assets' : label,
      href: key === 'shared' ? receivedHref : href,
      locked: role !== 'business' && free && !freeCards.has(key),
    };
  });
}

export function freeBusinessManageItems(receivedHref: string, hidden: readonly string[], subtype?: string | null) {
  const pages = workspaceCards('business', true, receivedHref, subtype);
  const visible = pages.filter(page => !hidden.includes(page.key));
  if (visible.length < pages.length) return visible;
  return [{ href: '/account', label: 'Account' }, { href: '/', label: 'Home' }, ...pages];
}
