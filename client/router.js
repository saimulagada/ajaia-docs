import { useEffect, useState } from 'react';

export const navigate = (path) => {
  window.location.hash = path;
};

function parse() {
  const m = window.location.hash.match(/^#\/doc\/(\d+)/);
  return m ? { name: 'doc', id: Number(m[1]) } : { name: 'list' };
}

/** Minimal hash router: "#/" is the list, "#/doc/12" is a document. */
export function useRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onHash = () => setRoute(parse());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return route;
}
