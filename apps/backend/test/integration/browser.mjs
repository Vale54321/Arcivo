/** Follows redirects and keeps cookies like a browser, but shows every step. */
export function createBrowser(server) {
  const cookies = new Map();

  async function open(url, { method = 'GET', token, json, headers } = {}) {
    const target = new URL(url, server.origin);
    const isArcivo = target.origin === server.origin;
    const sent = [...cookies.values()].filter((cookie) => target.pathname.startsWith(cookie.path));
    const response = await fetch(target, {
      method,
      redirect: 'manual',
      headers: {
        ...(isArcivo && sent.length > 0 && { Cookie: sent.map(({ pair }) => pair).join('; ') }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(json && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: json && JSON.stringify(json),
    });
    for (const line of isArcivo ? response.headers.getSetCookie() : []) {
      const [pair, ...attributes] = line.split('; ');
      const [name, value] = pair.split('=');
      const path = attributes.find((attribute) => attribute.startsWith('Path=')).slice(5);
      if (value) cookies.set(name, { pair, path, line });
      else cookies.delete(name);
    }
    return response;
  }

  /** Opens an address and returns the page of Arcivo where the redirects end. */
  async function follow(url) {
    let current = new URL(url, server.origin);
    for (let step = 0; step < 10; step++) {
      const response = await open(current);
      const location = response.headers.get('location');
      if (!location) throw new Error(`${current} answered ${response.status} without a redirect`);
      current = new URL(location, current);
      if (current.origin === server.origin && !current.pathname.startsWith('/api/')) {
        return current.pathname + current.search;
      }
    }
    throw new Error('Too many redirects');
  }

  /** The access token that the page gets after it was loaded, or null. */
  async function accessToken() {
    const response = await open('/api/v1/auth/refresh', { method: 'POST' });
    return response.ok ? (await response.json()).accessToken : null;
  }

  return { cookies, open, follow, accessToken };
}
