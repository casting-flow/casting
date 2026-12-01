// 유입 경로(어느 홍보 링크로 들어왔는지) 판별. DB·Next에 기대지 않아 테스트로 지킨다.
//
// 홍보 링크 끝에 ?from=이름 을 붙인다. 예) 인스타 https://castingflow-kr.vercel.app/?from=insta
//                                        에타   https://castingflow-kr.vercel.app/?from=everytime
// 새 채널은 코드를 고치지 않아도 ?from=kakao 처럼 이름만 바꿔 쓰면 따로 세어진다(영문 소문자·숫자·-·_ 20자까지).
// 이름표를 붙이고 싶으면 아래 SOURCE_LABEL에 더한다.
// 링크에 from이 없어도 인스타그램·에브리타임 앱 안에서 열렸으면 그 앱으로 본다(이미 올려 둔 예전 링크용).

import type { InAppKind } from './in-app';

/** 링크에 붙이는 이름 → 관리자 화면에 보이는 이름 */
export const SOURCE_LABEL: Record<string, string> = {
  insta: '인스타그램',
  everytime: '에브리타임',
};

/** 앱 안 브라우저 종류 → 유입 경로 이름(링크에 from이 없을 때) */
const IN_APP_SOURCE: Partial<Record<InAppKind, string>> = {
  instagram: 'insta',
  everytime: 'everytime',
};

/** 주소의 from(또는 utm_source) 값으로 쓸 수 있는 이름이면 소문자로, 아니면 ''. */
export function cleanSource(value: unknown) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  // 흔히 쓰는 다른 표기는 같은 이름으로 모은다.
  const alias: Record<string, string> = { instagram: 'insta', ig: 'insta', eta: 'everytime' };
  const name = alias[text] ?? text;
  return /^[a-z0-9_-]{1,20}$/.test(name) ? name : '';
}

/** 이번 방문의 유입 경로. 링크의 from이 먼저, 없으면 앱 안 브라우저 종류로. 모르면 ''. */
export function sourceOf(params: URLSearchParams, inApp: InAppKind | null) {
  return (
    cleanSource(params.get('from')) ||
    cleanSource(params.get('utm_source')) ||
    (inApp ? (IN_APP_SOURCE[inApp] ?? '') : '')
  );
}

export function sourceLabel(source: string) {
  return source ? (SOURCE_LABEL[source] ?? source) : '링크 구분 없음';
}

/** 방문 하나를 가리키는 무작위 번호. 앱 안 브라우저 → 바깥 브라우저로 옮겨도 주소에 실려 같은 방문으로 센다. */
export function cleanVisitId(value: unknown) {
  return typeof value === 'string' && /^[a-z0-9]{16,40}$/.test(value) ? value : '';
}

/** 유입 경로를 기억하는 쿠키(가입할 때 함께 저장). 처음 들어온 경로를 30일 동안 둔다. */
export const SOURCE_COOKIE = 'cf_src';
export const SOURCE_COOKIE_DAYS = 30;
