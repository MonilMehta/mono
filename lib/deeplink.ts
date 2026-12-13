export type LinkType = 'custom' | 'expo-go' | 'universal';

function parseHost(value: string) {
  try {
    const url = new URL('https://' + value.trim().replace(/^(https?|exp):\/\//i, ''));
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return '';
    return url.host;
  } catch {
    return '';
  }
}

export function buildDeepLinks(type: LinkType, schemeInput: string, hostInput: string, path: string, params: string) {
  const scheme = schemeInput.trim().replace(/:(\/\/)?$/, '');
  const host = parseHost(hostInput);
  const links: { label: string; url: string }[] = [];
  if (!/^[a-z][a-z0-9.+-]*$/i.test(scheme)) {
    return { links, scheme, host, error: 'Enter a scheme such as myapp.' };
  }
  if (type !== 'custom' && !host) {
    return { links, scheme, host, error: 'Enter a host without a path or query.' };
  }

  const url = new URL('/' + path.trim().replace(/^[\\/]+/, ''), 'https://example.com');
  for (const line of params.split('\n')) {
    const [key, ...value] = line.split('=');
    if (key.trim()) url.searchParams.append(key.trim(), value.join('=').trim());
  }
  const route = url.pathname + url.search + url.hash;
  if (type === 'expo-go') {
    const prefix = /^\/--(?:\/|$)/.test(url.pathname) ? '' : '/--';
    links.push({ label: 'Expo Go', url: `exp://${host}${prefix}${route}` });
  } else if (type === 'universal') {
    links.push({ label: 'Universal link', url: `https://${host}${route}` });
  }
  links.push({
    label: type === 'universal' ? 'App scheme fallback' : 'Custom scheme',
    url: `${scheme}://${type === 'expo-go' ? route.slice(1).replace(/^--\//, '') : route.slice(1)}`,
  });
  return { links, scheme, host, error: '' };
}
