import { useEffect, useState, useCallback } from 'react';

// 极简 hash 路由：#/editor、#/sync、#/check、#/export
// 支持查询参数：#/editor?p=5&b=img-craft（校验页“去修改”跳转）
export function parseHash(hash) {
  const h = hash.replace(/^#/, '') || '/editor';
  const [path, query = ''] = h.split('?');
  const name = path.replace(/^\//, '').split('/')[0] || 'editor';
  const params = {};
  for (const pair of query.split('&').filter(Boolean)) {
    const [k, v] = pair.split('=');
    params[decodeURIComponent(k)] = decodeURIComponent(v || '');
  }
  return { name, params, path };
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const navigate = useCallback((to) => {
    const target = to.startsWith('#') ? to : `#${to.startsWith('/') ? to : `/${to}`}`;
    if (window.location.hash === target) setRoute(parseHash(target));
    else window.location.hash = target;
    window.scrollTo({ top: 0 });
  }, []);
  return { route, navigate };
}
