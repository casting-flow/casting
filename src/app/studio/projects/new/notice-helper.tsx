'use client';

// 공고 작성 도우미 화면 조각.
// - NoticeImport: 이미 만들어 둔 공고 PDF를 올리면 AI가 읽은 값을 보여 주고, 고른 항목만 채운다.
// - RoleIdeas: 시놉시스·메모로 배역 초안을 만들고, 고른 배역만 배역 칸에 넣는다.
// 둘 다 바로 저장하지 않는다. 채운 값은 제작자가 그대로 고칠 수 있다.

import { useRef, useState } from 'react';
import { uploadPdfDirect } from '@/lib/direct-upload';
import { readApiJson } from '@/lib/image-resize';
import { appearanceWords, type NoticeFields, type RoleIdea } from '@/lib/notice-draft';
import {
  PERKS,
  PRODUCTION_TYPES,
  RELEASE_CHANNELS,
  ROLE_GENDERS,
  ROLE_TYPES,
  SPECIAL_SCENES,
  ageRangeLabel,
} from '@/lib/project-meta';
import { isPdfFile } from '@/lib/upload-limits';

const SERVER_PDF_MAX = 4 * 1024 * 1024;

/** 공고 PDF에서 읽은 항목의 화면 이름. 화면의 단계 순서대로 둔다. */
const FIELD_LABELS: [keyof NoticeFields, string][] = [
  ['title', '작품명'],
  ['genre', '형식'],
  ['productionType', '제작 구분'],
  ['genres', '장르'],
  ['runtime', '분량'],
  ['releasePeriod', '공개 예정 시기'],
  ['releaseChannels', '공개처'],
  ['company', '제작사·단체'],
  ['director', '연출'],
  ['producerName', '프로듀서'],
  ['logline', '한 줄 소개'],
  ['description', '시놉시스'],
  ['region', '촬영 지역(시·도)'],
  ['locationDetail', '상세 위치'],
  ['auditionStart', '오디션 시작일'],
  ['auditionEnd', '오디션 종료일'],
  ['prepStart', '리딩·리허설 시작일'],
  ['prepEnd', '리딩·리허설 종료일'],
  ['shootStart', '촬영 시작일'],
  ['shootEnd', '촬영 종료일'],
  ['shootSessions', '촬영 회차'],
  ['deadline', '지원 마감일'],
  ['announcementDate', '결과 안내일'],
  ['pay', '출연료·교통·식비'],
  ['perks', '제공'],
];

function fieldText(key: keyof NoticeFields, value: string | string[]) {
  const labels = (table: Record<string, string>) =>
    (value as string[]).map((item) => table[item] ?? item).join(', ');
  if (key === 'productionType') return PRODUCTION_TYPES[value as string] ?? String(value);
  if (key === 'releaseChannels') return labels(RELEASE_CHANNELS);
  if (key === 'perks') return labels(PERKS);
  if (key === 'shootSessions') return `총 ${value}회차`;
  return Array.isArray(value) ? value.join(', ') : value;
}

function short(text: string, max = 120) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 배역 초안 카드 내용(공고 읽기와 배역 초안이 같이 쓴다). */
function RoleSummary({ role }: { role: RoleIdea }) {
  const meta = [
    ROLE_TYPES[role.roleType],
    ROLE_GENDERS[role.gender],
    ageRangeLabel(role.ageMin, role.ageMax),
    role.headcount > 1 ? `${role.headcount}명` : '',
  ].filter(Boolean);
  const flagged = appearanceWords(`${role.description} ${role.requirement}`);
  return (
    <>
      {meta.length > 0 && <small className="draft-tag">{meta.join(' · ')}</small>}
      <p className="ai-role-text">{role.description}</p>
      {role.requirement && (
        <p className="ai-role-text">
          <b>지원 조건</b> {role.requirement}
        </p>
      )}
      {role.sceneHints.length > 0 && (
        <p className="wiz-note warn">
          이런 장면이 있을 수 있어요:{' '}
          {role.sceneHints.map((hint) => SPECIAL_SCENES[hint]).join('·')}
          {role.sceneNote && ` (${role.sceneNote})`}. 특수 장면 안내는 직접 확인해서 골라 주세요.
        </p>
      )}
      {flagged.length > 0 && (
        <p className="wiz-note warn">
          외모를 평가하는 표현({flagged.join(', ')})이 있어요. 연기·장면에 필요한 조건으로 바꿔
          주세요.
        </p>
      )}
    </>
  );
}

type ImportProps = {
  /** 고른 작품 정보와 배역을 공고에 채운다. */
  onApply: (fields: NoticeFields, roles: RoleIdea[]) => void;
};

export function NoticeImport({ onApply }: ImportProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [result, setResult] = useState<{ fields: NoticeFields; roles: RoleIdea[] } | null>(null);
  const [pickedFields, setPickedFields] = useState<Record<string, boolean>>({});
  const [pickedRoles, setPickedRoles] = useState<boolean[]>([]);

  async function read(file: File) {
    if (!isPdfFile(file)) {
      setError('PDF 파일만 읽을 수 있어요.');
      return;
    }
    setBusy(true);
    setError('');
    setDone('');
    setResult(null);
    try {
      // 저장소에 바로 올릴 수 있으면 큰 PDF(20MB)도 읽는다. 아니면 서버로 직접(4MB까지).
      const stored = await uploadPdfDirect(file, 'draft');
      let response: Response;
      if (stored !== 'unavailable') {
        response = await fetch('/api/projects/draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'notice', stored }),
        });
      } else {
        if (file.size > SERVER_PDF_MAX) throw new Error('PDF는 4MB 이하만 올릴 수 있어요.');
        const form = new FormData();
        form.append('file', file);
        response = await fetch('/api/projects/draft', { method: 'POST', body: form });
      }
      const data = await readApiJson<{
        fields?: NoticeFields;
        roles?: RoleIdea[];
        error?: string;
      }>(response);
      if (!response.ok) throw new Error(data.error || '공고를 읽지 못했어요.');
      const fields = data.fields ?? {};
      const roles = data.roles ?? [];
      if (Object.keys(fields).length === 0 && roles.length === 0)
        throw new Error(
          '공고에서 읽을 수 있는 내용을 찾지 못했어요. 글자가 또렷한 PDF로 올려 주세요.',
        );
      setResult({ fields, roles });
      setPickedFields(Object.fromEntries(Object.keys(fields).map((key) => [key, true])));
      setPickedRoles(roles.map(() => true));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '공고를 읽지 못했어요.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  function apply() {
    if (!result) return;
    const fields: NoticeFields = {};
    for (const [key] of FIELD_LABELS)
      if (pickedFields[key] && result.fields[key] !== undefined)
        (fields as Record<string, unknown>)[key] = result.fields[key];
    const roles = result.roles.filter((_, index) => pickedRoles[index]);
    onApply(fields, roles);
    setResult(null);
    setDone(
      `${Object.keys(fields).length}개 항목${roles.length ? `과 배역 ${roles.length}개` : ''}를 채웠어요. 단계마다 내용을 확인해 주세요.`,
    );
  }

  const fieldCount = result ? Object.keys(result.fields).length : 0;
  const pickedCount =
    Object.values(pickedFields).filter(Boolean).length + pickedRoles.filter(Boolean).length;

  return (
    <div className="ai-helper">
      <strong>이미 만든 공고가 있나요?</strong>
      <p className="wiz-note">
        공고 PDF를 올리면 AI가 작품 정보·일정·배역·조건을 읽어 칸에 채울 초안을 보여 드려요. 확인한
        항목만 채우고, 올린 파일은 읽는 동안에만 쓰고 저장하지 않아요.
      </p>
      <button
        type="button"
        className="button button-soft"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? '읽는 중… (최대 1분)' : '공고 PDF로 채우기'}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void read(file);
        }}
      />
      {error && <p className="form-error">{error}</p>}
      {done && <p className="wiz-note">{done}</p>}
      {result && (
        <div className="draft-result">
          <strong>
            {fieldCount}개 항목{result.roles.length ? ` · 배역 ${result.roles.length}개` : ''}를
            읽었어요
          </strong>
          <p className="wiz-note">
            AI가 읽은 내용은 틀릴 수 있어요. 채울 항목을 골라 주세요. 고른 항목은 지금 입력한 값을
            덮어써요.
          </p>
          {FIELD_LABELS.filter(([key]) => result.fields[key] !== undefined).map(([key, label]) => (
            <div key={key} className={`draft-row${pickedFields[key] ? ' on' : ''}`}>
              <label className="draft-head">
                <input
                  type="checkbox"
                  checked={pickedFields[key] ?? false}
                  onChange={(event) =>
                    setPickedFields((current) => ({ ...current, [key]: event.target.checked }))
                  }
                />
                <span className="draft-label">{label}</span>
              </label>
              <p className="ai-role-text">{short(fieldText(key, result.fields[key]!), 200)}</p>
            </div>
          ))}
          {result.roles.map((role, index) => (
            <div
              key={`${role.title}-${index}`}
              className={`draft-row${pickedRoles[index] ? ' on' : ''}`}
            >
              <label className="draft-head">
                <input
                  type="checkbox"
                  checked={pickedRoles[index] ?? false}
                  onChange={(event) =>
                    setPickedRoles((current) =>
                      current.map((value, at) => (at === index ? event.target.checked : value)),
                    )
                  }
                />
                <span className="draft-label">배역: {role.title}</span>
              </label>
              <RoleSummary role={role} />
            </div>
          ))}
          <div className="split-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={pickedCount === 0}
              onClick={apply}
            >
              고른 항목 채우기
            </button>
            <button type="button" className="button button-soft" onClick={() => setResult(null)}>
              닫기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type IdeasProps = {
  title: string;
  logline: string;
  /** 1단계에 적은 시놉시스. 처음 열 때 입력칸에 넣어 둔다. */
  synopsis: string;
  /** 더 넣을 수 있는 배역 수. 0이면 추가 버튼을 막는다. */
  room: number;
  onAdd: (role: RoleIdea) => void;
};

export function RoleIdeas({ title, logline, synopsis, room, onAdd }: IdeasProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ideas, setIdeas] = useState<RoleIdea[] | null>(null);
  const [added, setAdded] = useState<boolean[]>([]);

  function toggleOpen() {
    if (!open && !text) setText(synopsis);
    setOpen((current) => !current);
  }

  async function make() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/projects/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'roles', title, logline, synopsis: text }),
      });
      const data = await readApiJson<{ roles?: RoleIdea[]; error?: string }>(response);
      if (!response.ok) throw new Error(data.error || '배역 초안을 만들지 못했어요.');
      const roles = data.roles ?? [];
      if (!roles.length)
        throw new Error('배역을 찾지 못했어요. 인물이 드러나게 조금 더 적어 주세요.');
      setIdeas(roles);
      setAdded(roles.map(() => false));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '배역 초안을 만들지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-helper">
      <div className="ai-helper-head">
        <strong>시놉시스로 배역 초안 만들기</strong>
        <button type="button" className="text-button" onClick={toggleOpen} aria-expanded={open}>
          {open ? '접기' : '열기'}
        </button>
      </div>
      {open && (
        <>
          <p className="wiz-note">
            시놉시스나 메모를 넣으면 AI가 배역 설명·지원 조건 초안을 만들어요. 마음에 드는 배역만
            추가하고, 추가한 뒤에도 자유롭게 고칠 수 있어요. 출연료·날짜는 채우지 않아요.
          </p>
          <textarea
            rows={5}
            maxLength={8000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              '예: 서른 살 민지는 이별 후 부산 고향에 돌아온다. 아버지가 하던 낡은 편의점에서\n고등학생 알바생 준호와 부딪히며…'
            }
            aria-label="시놉시스·메모"
          />
          <button
            type="button"
            className="button button-soft"
            disabled={busy || text.trim().length < 20}
            onClick={() => void make()}
          >
            {busy ? '만드는 중… (30초쯤 걸려요)' : ideas ? '다시 만들기' : '배역 초안 만들기'}
          </button>
          {error && <p className="form-error">{error}</p>}
          {ideas?.map((role, index) => (
            <div key={`${role.title}-${index}`} className="draft-row">
              <div className="draft-head">
                <span className="draft-label">{role.title}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={added[index] || room === 0}
                  onClick={() => {
                    onAdd(role);
                    setAdded((current) => current.map((value, at) => value || at === index));
                  }}
                >
                  {added[index] ? '추가함' : room === 0 ? '배역이 가득 찼어요' : '배역에 추가'}
                </button>
              </div>
              <RoleSummary role={role} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}
