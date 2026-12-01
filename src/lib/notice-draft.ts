// AI가 돌려준 공고 초안(JSON)을 공고 작성 화면에 넣을 수 있는 값으로 다듬는다.
//
// AI 응답은 믿지 않는다: 정해진 목록에 없는 값, 길이를 넘는 글, 이상한 날짜와 나이는 여기서 걸러낸다.
// 저장은 하지 않는다. 제작자가 화면에서 고른 것만 공고에 들어가고, 저장할 때 project-input.ts가 다시 검사한다.

// './project-meta.ts'처럼 확장자를 적는 건 node --test가 이 파일을 그대로 읽을 수 있게 하려는 것이다.
import {
  FORMATS,
  GENRE_TAGS,
  PERKS,
  PRODUCTION_TYPES,
  PROJECT_REGIONS,
  RELEASE_CHANNELS,
  ROLE_GENDERS,
  ROLE_TYPES,
  SPECIAL_SCENES,
  pickKnown,
} from './project-meta.ts';
import { isIsoDate } from './schedule.ts';

/** 한 번에 제안하는 배역 수. 공고 한 개에 배역은 20개까지라 그보다 적게 둔다. */
export const MAX_ROLE_IDEAS = 10;

/** AI가 제안한 배역 하나. 화면의 배역 칸과 같은 모양이고, 특수 장면은 '확인해 달라'는 안내로만 쓴다. */
export type RoleIdea = {
  title: string;
  description: string;
  requirement: string;
  roleType: string;
  gender: string;
  ageMin: number;
  ageMax: number;
  headcount: number;
  /** 글에서 보인 특수 장면 종류. 자동으로 고르지 않고 제작자가 직접 확인하게 한다. */
  sceneHints: string[];
  /** 특수 장면을 짐작한 근거(짧게). */
  sceneNote: string;
};

/** 공고 PDF에서 읽은 작품 정보. 값을 찾은 항목만 들어 있다. 화면의 ProjectDraft와 같은 이름·모양이다. */
export type NoticeFields = {
  title?: string;
  genre?: string;
  genres?: string[];
  productionType?: string;
  runtime?: string;
  releaseChannels?: string[];
  releasePeriod?: string;
  company?: string;
  director?: string;
  producerName?: string;
  logline?: string;
  description?: string;
  region?: string;
  locationDetail?: string;
  auditionStart?: string;
  auditionEnd?: string;
  prepStart?: string;
  prepEnd?: string;
  shootStart?: string;
  shootEnd?: string;
  shootSessions?: string;
  deadline?: string;
  announcementDate?: string;
  pay?: string;
  perks?: string[];
};

export type NoticeImport = { fields: NoticeFields; roles: RoleIdea[] };

/**
 * 외모를 평가하는 말. 공고에 들어가면 차별 소지가 있어서, AI에게도 쓰지 말라고 하고
 * 그래도 남아 있으면 화면에서 '확인해 주세요'로 알린다(지우지는 않는다: 제작자가 판단한다).
 */
const APPEARANCE_WORDS = [
  '예쁜',
  '예쁘',
  '이쁜',
  '미인',
  '미녀',
  '미남',
  '잘생긴',
  '잘 생긴',
  '훈훈한',
  '날씬',
  '마른',
  '뚱뚱',
  '통통',
  '몸매',
  '글래머',
  '섹시',
  '비주얼',
  '외모',
  '얼굴형',
  '피부가 하얀',
  '하얀 피부',
  '동안',
];

/** 글에 들어 있는 외모 평가 표현(중복 없이, 나온 순서대로). */
export function appearanceWords(text: string): string[] {
  const found: string[] = [];
  for (const word of APPEARANCE_WORDS) if (text.includes(word)) found.push(word);
  // '예쁘'와 '예쁜'처럼 겹치면 긴 쪽만 남긴다.
  return found.filter((word) => !found.some((other) => other !== word && other.includes(word)));
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+\n/g, '\n').trim().slice(0, max);
}

function int(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function key(value: unknown, table: Record<string, string>): string {
  return typeof value === 'string' && Object.hasOwn(table, value) ? value : '';
}

/** AI의 배역 하나를 화면 값으로. 배역명이나 설명이 없으면 null. */
export function roleFromAi(raw: unknown): RoleIdea | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const title = text(item.title, 100);
  const description = text(item.description, 2000);
  if (!title || !description) return null;
  let ageMin = int(item.age_min, 0, 100, 0);
  let ageMax = int(item.age_max, 0, 100, 0);
  if (ageMin > 0 && ageMax > 0 && ageMax < ageMin) [ageMin, ageMax] = [ageMax, ageMin];
  const sceneHints = pickKnown(item.scene_hints, Object.keys(SPECIAL_SCENES));
  return {
    title,
    description,
    requirement: text(item.requirement, 500),
    roleType: key(item.role_type, ROLE_TYPES),
    gender: key(item.gender, ROLE_GENDERS),
    ageMin,
    ageMax,
    headcount: int(item.headcount, 1, 999, 1),
    sceneHints,
    sceneNote: sceneHints.length ? text(item.scene_note, 200) : '',
  };
}

/** AI의 배역 목록을 다듬는다. 같은 배역명은 한 번만 둔다. */
export function rolesFromAi(raw: unknown): RoleIdea[] {
  const list = Array.isArray(raw) ? raw : [];
  const roles: RoleIdea[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const role = roleFromAi(item);
    if (!role || seen.has(role.title)) continue;
    seen.add(role.title);
    roles.push(role);
    if (roles.length >= MAX_ROLE_IDEAS) break;
  }
  return roles;
}

function date(value: unknown): string {
  return isIsoDate(value) ? value : '';
}

/** 시작·종료 날짜 쌍. 종료가 시작보다 빠르면 종료는 버린다(제작자가 직접 넣게). */
function period(start: unknown, end: unknown): [string, string] {
  const from = date(start);
  const to = date(end);
  return [from, from && to && to < from ? '' : to];
}

/** AI가 공고 PDF에서 읽은 내용을 화면 값으로 다듬는다. 비어 있는 항목은 빼고 돌려준다. */
export function noticeFromAi(raw: unknown): NoticeImport {
  const facts = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const [auditionStart, auditionEnd] = period(facts.audition_start, facts.audition_end);
  const [prepStart, prepEnd] = period(facts.prep_start, facts.prep_end);
  const [shootStart, shootEnd] = period(facts.shoot_start, facts.shoot_end);
  const [deadline, announcementDate] = period(facts.deadline, facts.announcement_date);
  const sessions = int(facts.shoot_sessions, 0, 365, 0);
  const region = typeof facts.region === 'string' ? facts.region : '';

  const all: NoticeFields = {
    title: text(facts.title, 100),
    genre: FORMATS.includes(String(facts.format)) ? String(facts.format) : '',
    genres: pickKnown(facts.genres, GENRE_TAGS),
    productionType: key(facts.production_type, PRODUCTION_TYPES),
    runtime: text(facts.runtime, 40),
    releaseChannels: pickKnown(facts.release_channels, Object.keys(RELEASE_CHANNELS)),
    releasePeriod: text(facts.release_period, 40),
    company: text(facts.company, 60),
    director: text(facts.director, 60),
    producerName: text(facts.producer_name, 60),
    logline: text(facts.logline, 120),
    description: text(facts.synopsis, 2000),
    region: PROJECT_REGIONS.includes(region) ? region : '',
    locationDetail: text(facts.location_detail, 80),
    auditionStart,
    auditionEnd,
    prepStart,
    prepEnd,
    shootStart,
    shootEnd,
    shootSessions: sessions ? String(sessions) : '',
    deadline,
    announcementDate,
    pay: text(facts.pay, 100),
    perks: pickKnown(facts.perks, Object.keys(PERKS)),
  };
  const fields: NoticeFields = {};
  for (const [name, value] of Object.entries(all) as [keyof NoticeFields, string | string[]][]) {
    if (Array.isArray(value) ? value.length : value)
      (fields as Record<string, unknown>)[name] = value;
  }
  return { fields, roles: rolesFromAi(facts.roles) };
}

/** 읽어 온 항목 수(배역 제외). */
export function noticeSize(fields: NoticeFields): number {
  return Object.keys(fields).length;
}
