export const RETIRED_MESSAGE = 'This project is retired.';
export const RETIRED_TARGET = '/kalshi/';

export function retiredRoute(pathname) {
  if (typeof pathname !== 'string') return null;
  if (/^\/api\/(portfolio|capital)(?:\/|$)/.test(pathname)) {
    return {
      status: 410,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      body: JSON.stringify({ error: RETIRED_MESSAGE }),
    };
  }
  if (/^\/(portfolio|capital)(?:\/|$)/.test(pathname)) {
    return { status: 301, headers: { Location: RETIRED_TARGET, 'Cache-Control': 'public, max-age=3600' }, body: '' };
  }
  return null;
}
