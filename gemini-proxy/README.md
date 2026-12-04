# gemini-proxy

Render 데모 서버(싱가포르)에서 Gemini 를 부르면 `400 User location is not supported for the API use.` 로
막혀서(2026-12-04), 미국(Vercel `iad1`)에서 요청을 그대로 넘겨 주는 중계 함수입니다.

- `www` 는 `GEMINI_BASE_URL`(이 함수의 주소)과 `GEMINI_PROXY_SECRET` 이 있을 때만 이곳을 거칩니다 — `www/src/app/api/chat/route.ts`.
- `x-proxy-secret` 헤더가 Vercel 환경변수 `PROXY_SECRET` 과 다르면 403 입니다. API 키는 여기 저장하지 않고 호출하는 쪽이 보냅니다.

배포 (Vercel CLI, 이 폴더에서):

```bash
npx vercel link --yes --project gemini-proxy
npx vercel env add PROXY_SECRET production   # 값은 Render 의 GEMINI_PROXY_SECRET 과 같게
npx vercel deploy --prod --yes
```
