// 공고 작성 도우미(제작자 전용). 초안만 돌려주고 저장하지 않는다.
// - JSON { mode: 'roles', title, logline, synopsis } → 시놉시스·메모로 배역 초안 제안
// - JSON { mode: 'notice', stored } → 브라우저가 저장소 tmp/에 바로 올린 공고 PDF(20MB까지)를 읽는다
// - multipart(file) → 저장소를 쓸 수 없을 때 서버로 바로 올린 공고 PDF(4MB까지)를 읽는다
// 올린 PDF는 읽고 나면 성공·실패와 상관없이 지운다.

import { NextRequest, NextResponse } from 'next/server';
import { getProducerId } from '@/lib/auth';
import { CHAT_FILE_MAX_BYTES, detectChatFile } from '@/lib/chat-files';
import { noticeSize } from '@/lib/notice-draft';
import {
  NoticeAiUnavailable,
  noticeAiConfigured,
  readNoticePdf,
  suggestRoles,
} from '@/lib/notice-ai';
import { overLimit, TOO_MANY } from '@/lib/rate-limit';
import { kstToday } from '@/lib/result-deadline';
import { deleteStoredPaths, readStoredBytes } from '@/lib/storage';
import { isStoredPdfName, PROFILE_PDF_MAX_BYTES } from '@/lib/upload-limits';
import { requiredText } from '@/lib/validation';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const MAX_SYNOPSIS = 8000;
// 큰 PDF는 AI가 읽는 데 시간이 걸린다.
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  let temporary = '';
  try {
    return await handle(request, (path) => {
      temporary = path;
    });
  } finally {
    if (temporary) await deleteStoredPaths([temporary]);
  }
}

async function handle(request: NextRequest, remember: (path: string) => void) {
  const producerId = await getProducerId();
  if (!producerId)
    return NextResponse.json({ error: '제작자 계정으로 로그인해 주세요.' }, { status: 401 });

  const isJson = (request.headers.get('content-type') || '').includes('application/json');
  const body: Record<string, unknown> = isJson ? await request.json().catch(() => ({})) : {};
  const stored = typeof body.stored === 'string' ? body.stored : '';
  if (stored && !isStoredPdfName(stored))
    return NextResponse.json({ error: '파일 이름이 맞지 않아요.' }, { status: 400 });
  if (stored) remember(`tmp/${stored}`);

  const mode = isJson && body.mode === 'roles' ? 'roles' : 'notice';
  let synopsis = '';
  if (mode === 'roles') {
    synopsis = requiredText(body.synopsis, MAX_SYNOPSIS);
    if (synopsis.length < 20)
      return NextResponse.json(
        { error: '시놉시스나 메모를 조금 더 적어 주세요(20자 이상).' },
        { status: 400 },
      );
  }

  if (!noticeAiConfigured())
    return NextResponse.json(
      { error: '공고 도우미는 아직 준비 중이에요. 직접 입력해 주세요.' },
      { status: 503 },
    );

  // AI 호출에 비용이 들어서 한 사람이 하루에 쓸 수 있는 횟수를 정해 둔다(두 기능 합쳐서).
  if (await overLimit(`notice-ai:${producerId}`, 20, 24 * 3600))
    return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  try {
    if (mode === 'roles') {
      const roles = await suggestRoles({
        title: requiredText(body.title, 100),
        logline: requiredText(body.logline, 120),
        synopsis,
      });
      return NextResponse.json({ roles }, { headers: NO_STORE });
    }

    let bytes: Uint8Array;
    let fileName = 'notice.pdf';
    if (stored) {
      const read = await readStoredBytes(`tmp/${stored}`, PROFILE_PDF_MAX_BYTES);
      if (!read)
        return NextResponse.json(
          { error: '올린 PDF를 찾지 못했어요. 다시 올려 주세요.' },
          { status: 404 },
        );
      bytes = read;
    } else {
      const form = isJson ? null : await request.formData().catch(() => null);
      const file = form?.get('file');
      if (!(file instanceof File) || file.size === 0)
        return NextResponse.json({ error: '공고 PDF를 선택해 주세요.' }, { status: 400 });
      if (file.size > CHAT_FILE_MAX_BYTES)
        return NextResponse.json({ error: 'PDF는 4MB 이하만 올릴 수 있어요.' }, { status: 413 });
      bytes = new Uint8Array(await file.arrayBuffer());
      fileName = file.name;
    }
    if (detectChatFile(bytes, fileName) !== 'pdf')
      return NextResponse.json({ error: 'PDF 파일만 읽을 수 있어요.' }, { status: 415 });

    const { fields, roles } = await readNoticePdf(bytes, kstToday());
    return NextResponse.json(
      { fields, roles, filled: noticeSize(fields) + roles.length },
      { headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof NoticeAiUnavailable)
      return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
}
