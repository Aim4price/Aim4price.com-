// Old home-screen shortcuts and QR codes open the same pages as the website.
// Select destinations explicitly so login tokens, app modes and return URLs do
// not carry across from a retired app into a website session.
const destinations = new Map<string, string>([
  ['login', '/auth?returnTo=%2Fworkspace#login'], ['account', '/account'], ['more', '/workspace'],
  ['account/notifications', '/account/notifications'], ['notifications', '/account/notifications'],
  ['valuation', '/valuation'], ['discovery', '/asset-discovery'], ['leads', '/leads'],
  ['parts', '/parts'], ['cost', '/dealer-costs'], ['showroom', '/my-showroom'],
  ['ad-studio', '/ad-studio'], ['marketplace', '/marketplace'], ['marketplace/create', '/marketplace/create'],
  ['inventory', '/asset-register?dealerView=dealer'], ['inventory/registers', '/asset-registers'],
  ['inventory/transfers', '/account/asset-transfers'], ['assets', '/asset-register'],
  ['assets/add', '/asset-register'], ['assets/add/manual', '/asset-register'],
  ['maintenance', '/maintenance'], ['attention', '/maintenance'], ['report-problem', '/asset-problem'],
  ['diesel', '/fuel'], ['operations', '/workspace'], ['operations/maintenance', '/maintenance'], ['operations/fuel', '/fuel'],
  ['operations/fuel/petrol-station', '/fuel?add=1'], ['operations/fuel/storage', '/fuel?view=storage'],
  ['workspace/fuel', '/fuel'], ['workspace/maintenance', '/maintenance'], ['workspace/costs', '/my-invoices?view=costs'],
  ['workspace/budgets', '/budgets'], ['workspace/map', '/asset-map'], ['workspace/documents', '/documents'],
  ['manifest.webmanifest', '/manifest.webmanifest'],
]);

export function retiredAppDestination(url: URL): string | null {
  const path = url.pathname.replace(/\/$/, '');
  if (/^\/account\/(dealer-app|owner-app|field-manager|middleman-app)$/.test(path)) return '/account/team-access';
  const match = /^\/(dealer|middleman|owner-app|field-manager)(?:\/(.*))?$/.exec(path);
  if (!match) return null;
  const route = match[2] || '';
  const target = destinations.get(route);
  if (target) {
    const dest = new URL(target, url.origin);
    for (const key of ['assetId', 'registerId', 'openAsset', 'desktopMembershipId']) {
      const value = url.searchParams.get(key);
      if (value && /^[\w-]{1,120}$/.test(value) && ['assets','inventory','discovery','operations/fuel','operations/maintenance'].includes(route)) dest.searchParams.set(key, value);
    }
    return dest.pathname + dest.search + dest.hash;
  }

  const parts = route.split('/');
  const id = parts[1];
  if (id && /^[\w-]{1,120}$/.test(id)) {
    if (parts[0] === 'parts' && parts.length === 2) return '/parts/' + id;
    if (parts[0] === 'maintenance' && parts.length === 2) return '/tracking/' + id;
    if (parts[0] === 'assets') return (parts[2] === 'maintenance' ? '/maintenance' : '/asset-register') + '?assetId=' + id;
  }
  if (parts[0] === 'operations' && parts.length === 3 && /^[\w-]{1,120}$/.test(parts[2])) {
    if (parts[1] === 'fuel') return '/fuel-scan/' + parts[2];
    if (parts[1] === 'maintenance') return '/maintenance?assetId=' + parts[2];
  }
  if (route.startsWith('notifications/sourcing/')) return '/marketplace/sourcing-requests';
  if (route.startsWith('notifications/')) return '/account/notifications';
  return '/workspace';
}

export function retiredAppApi(path: string): boolean {
  return /^\/api\/(?:field-managers?|app-offline|owner-app|middleman)(?:\/|$)/.test(path)
    || /^\/api\/account\/(?:app-access-qr|app-login-name)(?:\/|$)/.test(path)
    || /^\/api\/dealer\/(?:login|session|logout|staff)(?:\/|$)/.test(path);
}
