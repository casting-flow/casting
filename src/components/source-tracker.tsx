'use client';

import { useEffect } from 'react';
import { detectInApp } from '@/lib/in-app';
import { cleanVisitId, SOURCE_COOKIE, SOURCE_COOKIE_DAYS, sourceOf } from '@/lib/traffic-source';

/**
 * 홍보 링크(?from=insta 등)로 들어온 방문을 한 번 센다(lib/traffic-source.ts).
 * - 앱 안 브라우저에서는 주소에 from과 방문 번호(v)를 붙여 둔다. InAppGate가 이 주소 그대로 바깥
 *   브라우저로 옮기므로, 옮긴 뒤에도 같은 방문으로 세고(중복 없음) 경로도 이어진다.
 *   그래서 layout.tsx에서 이 컴포넌트를 InAppGate보다 앞에 둔다(효과가 먼저 돈다).
 * - 바깥 브라우저에서는 센 뒤 주소에서 from·v를 지운다(주소를 남에게 보내도 따라가지 않게).
 * - 가입할 때 쓰도록 경로를 쿠키에 30일 둔다. 처음 들어온 경로를 지킨다.
 */
export default function SourceTracker() {
  useEffect(() => {
    const url = new URL(location.href);
    const inApp = detectInApp(navigator.userAgent);
    const source = sourceOf(url.searchParams, inApp);
    if (!source) return;
    const id =
      cleanVisitId(url.searchParams.get('v')) ||
      Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');

    if (!document.cookie.split('; ').some((c) => c.startsWith(`${SOURCE_COOKIE}=`)))
      document.cookie = `${SOURCE_COOKIE}=${source}; path=/; max-age=${SOURCE_COOKIE_DAYS * 86400}; samesite=lax`;

    void fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, id, path: url.pathname }),
      keepalive: true,
    }).catch(() => {});

    if (inApp) {
      url.searchParams.set('from', source);
      url.searchParams.set('v', id);
    } else {
      url.searchParams.delete('from');
      url.searchParams.delete('utm_source');
      url.searchParams.delete('v');
    }
    if (url.href !== location.href) history.replaceState(history.state, '', url.href);
  }, []);
  return null;
}
