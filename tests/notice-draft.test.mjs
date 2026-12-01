import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appearanceWords,
  MAX_ROLE_IDEAS,
  noticeFromAi,
  noticeSize,
  roleFromAi,
  rolesFromAi,
} from '../src/lib/notice-draft.ts';

test('배역 초안: 정해진 값만 남기고 나이는 순서를 바로잡는다', () => {
  const role = roleFromAi({
    title: '  민지 ',
    description: '이별 후 고향에 돌아온 청년. 담담하지만 속은 무너져 있다.',
    requirement: '부산 사투리 가능',
    role_type: 'lead',
    gender: 'girl',
    age_min: 29,
    age_max: 25,
    headcount: 0,
    scene_hints: ['smoking', 'none', 'flying'],
    scene_note: '술자리 장면',
  });
  assert.deepEqual(role, {
    title: '민지',
    description: '이별 후 고향에 돌아온 청년. 담담하지만 속은 무너져 있다.',
    requirement: '부산 사투리 가능',
    roleType: 'lead',
    gender: '',
    ageMin: 25,
    ageMax: 29,
    headcount: 1,
    sceneHints: ['smoking'],
    sceneNote: '술자리 장면',
  });
});

test('배역 초안: 배역명이나 설명이 없으면 버리고, 특수 장면이 없으면 근거도 비운다', () => {
  assert.equal(roleFromAi({ title: '민지', description: '' }), null);
  assert.equal(roleFromAi({ title: '', description: '설명' }), null);
  assert.equal(roleFromAi('민지'), null);
  const role = roleFromAi({
    title: '민지',
    description: '설명',
    scene_hints: [],
    scene_note: '없음',
  });
  assert.equal(role.sceneNote, '');
  assert.equal(role.ageMin, 0);
  assert.equal(role.roleType, '');
});

test('배역 목록: 같은 이름은 한 번만, 최대 개수까지만', () => {
  const many = Array.from({ length: 15 }, (_, index) => ({
    title: `배역${index}`,
    description: '설명',
  }));
  assert.equal(rolesFromAi(many).length, MAX_ROLE_IDEAS);
  const twice = rolesFromAi([
    { title: '민지', description: '하나' },
    { title: '민지', description: '둘' },
  ]);
  assert.equal(twice.length, 1);
  assert.equal(twice[0].description, '하나');
  assert.deepEqual(rolesFromAi(null), []);
});

test('공고 읽기: 목록에 없는 값과 잘못된 날짜는 빼고, 찾은 항목만 돌려준다', () => {
  const { fields, roles } = noticeFromAi({
    title: '여름의 문',
    format: '단편영화',
    genres: ['드라마', '뮤지컬'],
    production_type: 'student',
    release_channels: ['festival', 'cinema'],
    company: '',
    region: '서울',
    location_detail: '성동구',
    shoot_start: '2027-03-10',
    shoot_end: '2027-03-02',
    audition_start: '2027-02-30',
    deadline: '2027-02-10',
    announcement_date: '2027-02-15',
    shoot_sessions: 4,
    pay: '회차당 15만 원, 식사 제공',
    perks: ['meal', 'car'],
    roles: [{ title: '민지', description: '주인공', role_type: 'lead' }],
  });
  assert.deepEqual(fields, {
    title: '여름의 문',
    genre: '단편영화',
    genres: ['드라마'],
    productionType: 'student',
    releaseChannels: ['festival'],
    region: '서울',
    locationDetail: '성동구',
    shootStart: '2027-03-10',
    shootSessions: '4',
    deadline: '2027-02-10',
    announcementDate: '2027-02-15',
    pay: '회차당 15만 원, 식사 제공',
    perks: ['meal'],
  });
  assert.equal(noticeSize(fields), 13);
  assert.equal(roles.length, 1);
  assert.equal(roles[0].roleType, 'lead');
});

test('공고 읽기: 결과 안내일이 마감일보다 빠르면 안내일은 버린다', () => {
  const { fields } = noticeFromAi({ deadline: '2027-02-10', announcement_date: '2027-02-01' });
  assert.deepEqual(fields, { deadline: '2027-02-10' });
  assert.deepEqual(noticeFromAi(undefined), { fields: {}, roles: [] });
});

test('외모 평가 표현을 찾는다', () => {
  assert.deepEqual(appearanceWords('예쁘고 날씬한 20대 여성'), ['예쁘', '날씬']);
  assert.deepEqual(appearanceWords('예쁜 얼굴'), ['예쁜']);
  assert.deepEqual(appearanceWords('부산 사투리 가능, 운전 가능'), []);
});
