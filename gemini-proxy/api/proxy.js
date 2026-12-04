/**
 * Super-Sub 데모용 Gemini 중계 함수 (2026-12-04).
 *
 * Render 싱가포르 서버에서 Gemini를 부르면 "User location is not supported"
 * (400 FAILED_PRECONDITION)로 막힌다. 이 함수는 Vercel 미국(iad1) 지역에서
 * 돌며 요청을 generativelanguage.googleapis.com 으로 그대로 넘긴다.
 *
 * - API 키는 여기 저장하지 않는다. 호출하는 쪽(www)이 x-goog-api-key 헤더로 보낸다.
 * - x-proxy-secret 헤더가 PROXY_SECRET 과 다르면 403 — 남이 중계로 쓰지 못하게 한다.
 */
export const config = { api: { bodyParser: false } }

const UPSTREAM = 'https://generativelanguage.googleapis.com'

async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  return Buffer.concat(chunks)
}

export default async function handler(req, res) {
  const secret = process.env.PROXY_SECRET
  if (!secret || req.headers['x-proxy-secret'] !== secret) {
    res.status(403).json({ error: { code: 403, message: 'forbidden' } })
    return
  }

  // vercel.json 의 rewrite 가 원래 경로를 ?path= 로 넘긴다.
  const url = new URL(req.url, 'http://local')
  const path = url.searchParams.get('path') || ''
  url.searchParams.delete('path')
  if (!path.startsWith('v1')) {
    res.status(404).json({ error: { code: 404, message: 'not found' } })
    return
  }
  const qs = url.searchParams.toString()
  const target = `${UPSTREAM}/${path}${qs ? `?${qs}` : ''}`

  const headers = {}
  for (const h of ['content-type', 'x-goog-api-key', 'x-goog-api-client', 'user-agent']) {
    if (req.headers[h]) headers[h] = req.headers[h]
  }

  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
  const upstream = await fetch(target, { method: req.method, headers, body })

  res.status(upstream.status)
  const ct = upstream.headers.get('content-type')
  if (ct) res.setHeader('content-type', ct)
  res.send(Buffer.from(await upstream.arrayBuffer()))
}
