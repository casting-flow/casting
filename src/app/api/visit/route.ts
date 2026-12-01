import { NextRequest, NextResponse } from 'next/server';
import { recordVisit } from '@/lib/admin-stats';
import { clientIp, overLimit } from '@/lib/rate-limit';
import { cleanSource, cleanVisitId } from '@/lib/traffic-source';

/** 홍보 링크로 들어온 방문 하나를 센다(components/source-tracker.tsx). 개인정보는 남기지 않는다. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const source = cleanSource(body.source);
  const id = cleanVisitId(body.id);
  if (!source || !id) return NextResponse.json({ ok: false }, { status: 400 });
  if (await overLimit(`visit:${clientIp(request.headers)}`, 60, 3600))
    return NextResponse.json({ ok: false }, { status: 429 });
  const path = typeof body.path === 'string' ? body.path.slice(0, 200) : '';
  await recordVisit(id, source, path);
  return NextResponse.json({ ok: true });
}
