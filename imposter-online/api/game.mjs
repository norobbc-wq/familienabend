const SECURITY = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
async function proxy(request) {
  const url = new URL(request.url);
  const route = url.searchParams.get('path') || url.pathname.replace(/^\/api\//, '');
  if (!/^(healthz|rooms(?:\/[A-Z2-9]{6}(?:\/(join|action))?)?)$/i.test(route)) return Response.json({ error: 'المسار غير موجود.' }, { status: 404, headers: SECURITY });
  if (request.method === 'POST') {
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== url.host) return Response.json({ error: 'مصدر الطلب غير مسموح.' }, { status: 403, headers: SECURITY });
  }
  try {
    const body = request.method === 'POST' ? await request.text() : undefined;
    if (body && new TextEncoder().encode(body).length > 8192) return Response.json({ error: 'الطلب أكبر من المسموح.' }, { status: 413, headers: SECURITY });
    const target = process.env.GAME_API_URL;
    if (!target) throw new Error('Missing GAME_API_URL');
    const upstream = await fetch(target + (route === 'healthz' ? '/healthz' : '/api/' + route), {
      method: request.method,
      headers: { 'Content-Type': request.headers.get('content-type') || 'application/json', ...(request.headers.has('authorization') ? { Authorization: request.headers.get('authorization') } : {}) },
      body, signal: AbortSignal.timeout(20000),
    });
    return new Response(upstream.body, { status: upstream.status, headers: SECURITY });
  } catch (error) {
    console.error('Game gateway failed', error?.name, error?.message);
    return Response.json({ error: 'تعذر الاتصال بالغرفة مؤقتاً. نحاول الرجوع تلقائياً.' }, { status: 503, headers: SECURITY });
  }
}
export const GET = proxy;
export const POST = proxy;
