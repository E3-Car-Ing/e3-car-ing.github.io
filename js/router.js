export const routes = ['home', 'reports', 'history', 'settings'];
export function route(hash) {
  const path = String(hash || '').slice(1).toLowerCase();
  return routes.includes(path) ? path : 'home';
}
