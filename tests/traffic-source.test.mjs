import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanSource, cleanVisitId, sourceLabel, sourceOf } from '../src/lib/traffic-source.ts';

const q = (s) => new URLSearchParams(s);

test('링크의 from이 먼저, 흔한 다른 표기는 같은 이름으로', () => {
  assert.equal(sourceOf(q('from=insta'), null), 'insta');
  assert.equal(sourceOf(q('from=Instagram'), null), 'insta');
  assert.equal(sourceOf(q('from=everytime'), 'instagram'), 'everytime');
  assert.equal(sourceOf(q('utm_source=eta'), null), 'everytime');
  assert.equal(sourceOf(q('from=kakao_open'), null), 'kakao_open');
});

test('from이 없으면 인스타·에타 앱 안 브라우저로 판단, 그 밖은 빈 값', () => {
  assert.equal(sourceOf(q(''), 'instagram'), 'insta');
  assert.equal(sourceOf(q(''), 'everytime'), 'everytime');
  assert.equal(sourceOf(q(''), 'kakaotalk'), '');
  assert.equal(sourceOf(q(''), null), '');
});

test('이상한 값은 받지 않는다', () => {
  assert.equal(cleanSource('<script>'), '');
  assert.equal(cleanSource('a'.repeat(21)), '');
  assert.equal(cleanSource(3), '');
  assert.equal(cleanVisitId('abc'), '');
  assert.equal(cleanVisitId('0123456789abcdef01234567'), '0123456789abcdef01234567');
});

test('이름표', () => {
  assert.equal(sourceLabel('insta'), '인스타그램');
  assert.equal(sourceLabel('everytime'), '에브리타임');
  assert.equal(sourceLabel('kakao'), 'kakao');
  assert.equal(sourceLabel(''), '링크 구분 없음');
});
