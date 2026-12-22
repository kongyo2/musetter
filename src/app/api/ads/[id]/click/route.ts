import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDbSoon } from '@/lib/db';
import { getClientIp } from '@/lib/middleware/auth';
import { checkRateLimit } from '@/lib/rateLimit';

const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 5000;
const clickSeen = new Map<string, number>();

function isDuplicateClick(key: string): boolean {
  const now = Date.now();
  const prev = clickSeen.get(key);
  if (prev !== undefined && now - prev < DEDUPE_WINDOW_MS) {
    return true;
  }

  if (clickSeen.size >= DEDUPE_MAX_ENTRIES) {
    for (const [k, t] of clickSeen) {
      if (now - t >= DEDUPE_WINDOW_MS) clickSeen.delete(k);
    }
    while (clickSeen.size >= DEDUPE_MAX_ENTRIES) {
      const oldest = clickSeen.keys().next().value;
      if (oldest === undefined) break;
      clickSeen.delete(oldest);
    }
  }

  clickSeen.set(key, now);
  return false;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const adId = Number(id);

    if (!Number.isInteger(adId) || adId <= 0) {
      return NextResponse.json({ error: 'Invalid ad ID' }, { status: 400 });
    }

    const ip = getClientIp(request);
    const limited = checkRateLimit(`adclick:${ip}`, { windowMs: 60 * 1000, maxRequests: 60 });
    if (!limited.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const db = await getDb();

    const found = db.exec(
      "SELECT id FROM ads WHERE id = ? AND status = 'active' AND (ends_at IS NULL OR datetime(ends_at) > datetime('now')) AND (starts_at IS NULL OR datetime(starts_at) <= datetime('now'))",
      [adId]
    );
    if (found.length === 0 || found[0].values.length === 0) {
      return NextResponse.json({ success: true, counted: false });
    }

    if (isDuplicateClick(`${adId}:${ip}`)) {
      return NextResponse.json({ success: true, counted: false });
    }

    db.run('UPDATE ads SET clicks = clicks + 1 WHERE id = ?', [adId]);
    void saveDbSoon();

    return NextResponse.json({ success: true, counted: true });
  } catch (error) {
    console.error('Error tracking ad click:', error);
    return NextResponse.json({ error: 'Failed to track click' }, { status: 500 });
  }
}

