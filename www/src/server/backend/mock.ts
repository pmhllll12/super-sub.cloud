import { REGIONS } from '@/lib/regions'
import { BackendError } from './errors'
import type { Backend } from './gateway'
import type {
  AdminUser,
  AdminUserDetail,
  AdminVideoRow,
  AppNotification,
  AuthToken,
  Contact,
  ContactRequest,
  UserSearchResult,
  TeamDetail,
  SquadCandidate,
  TeamMatchRequest,
  FeaturedVideo,
  Match,
  MercenaryCandidate,
  MyVideo,
  OpenMatch,
  Position,
  Squad,
  PlayerCard,
  PublicPlayerCard,
  PublicVideo,
  ReceivedInvitation,
  Region,
  TeamMatchPreference,
  MemberMatchPreference,
  MatchCandidate,
  SignupResult,
  TeamInvitation,
  User,
} from './types'

const DEMO_EMAIL = 'demo@super-sub.example'
const DEMO_PASSWORD = 'supersub2026'
const DEMO_TOKEN = 'mock-access-token-demo'
/** 데모 계정의 사용자 id — 받은 초대가 이 값을 가리켜야 나에게 온 것이 된다. */
const DEMO_USER_ID = '3f1c0000-0000-4000-8000-000000000001'
/** 데모 계정이 속한 팀. 스쿼드 · 경기가 이 id 를 함께 읽는다. */
const DEMO_TEAM_ID = '9a2e0000-0000-4000-8000-000000000002'
const EXPIRES_IN = 604800

/**
 * 🔴 **mock 의 상태는 `globalThis` 에 한 벌만 둔다**(2026-09-19). 개발 서버는
 * 라우트마다(Route Handler · 서버 컴포넌트) 이 파일을 **따로 불러올 수 있어서**,
 * 모듈 안의 `Map` 이 여러 벌이 된다 — `POST /api/me/card` 가 만든 카드를 `/me`
 * 페이지가 못 보고(「카드 만들기」가 200 인데 안 만들어진 것처럼 보였다), 가입한
 * 계정으로 로그인도 안 됐다. 실제 백엔드는 DB 라 이 문제가 없다.
 * (지금은 가입 · 로그인 · 카드 만들기에 걸리는 셋만 옮겼다.)
 */
function shared<T>(key: string, make: () => T): T {
  const g = globalThis as unknown as Record<string, unknown>
  const k = `__ssMock_${key}`
  if (!(k in g)) g[k] = make()
  return g[k] as T
}

/**
 * 이메일 -> 비밀번호. User/SignupResult 는 계약 응답 형태라 비밀번호를 넣지 않는다 —
 * 그래서 별도로 둔다. 프로세스가 살아 있는 동안만 유지된다.
 */
const passwords = shared('passwords', () => new Map<string, string>([[DEMO_EMAIL, DEMO_PASSWORD]]))

/**
 * **「심사위원용 로그인」 계정** (`judge-01` ~ `judge-10`, 2026-12-01 사용자 결정).
 *
 * 로그인 화면의 단추는 브라우저마다 심사위원 계정 하나로 들어가고, 없으면 그
 * 자리에서 가입시킨다(`app/login/page.tsx` · `lib/judgeSeat.ts`). 실서버에는 그
 * 계정들에 카드 · 팀이 미리 만들어져 있지만 **mock 에는 없어서**, 심사위원이 카드도
 * 팀도 없는 **빈 계정**으로 들어와 「MY SQUAD」와 「카드를 먼저 만들어주세요」만 봤다.
 *
 * 🔴 그래서 mock 에서는 **데모 계정(번개FC · 카드 · 영상)으로 들인다.** 대가는
 * 심사위원끼리 판을 **공유**한다는 것 — 동시에 같은 판을 고치면 서로 보인다.
 * 사람별로 데모 데이터를 복제하는 길(B)은 팀 · 스쿼드 · 초대 · 매칭을 전부 사람별로
 * 갈라야 해서 접었다. 실서버(`fastapiBackend`)는 이 길을 안 지난다.
 *
 * ⚠️ 규칙은 `lib/judgeSeat.ts` 의 `judgeEmail` · 로그인 화면의 `JUDGE_PASSWORD` 와
 * **같아야 한다.** 그 파일은 `'use client'` 라 서버 코드에서 가져다 쓰지 않는다.
 */
const JUDGE_EMAIL = /^judge-\d{2}@super-sub\.example$/
const JUDGE_PASSWORD = 'supersub-judge-2026'

/** 프로세스가 살아 있는 동안만 유지된다. mock 이므로 이걸로 충분하다. */
const users = shared('users', () => new Map<string, User>([
  [
    DEMO_TOKEN,
    {
      id: '3f1c0000-0000-4000-8000-000000000001',
      email: DEMO_EMAIL,
      nickname: '홍길동',
      created_at: '2026-08-25T10:30:00Z',
      teams: [
        {
          team_id: '9a2e0000-0000-4000-8000-000000000002',
          name: '번개FC',
          region: '서울 강남',
          sport_code: 'football',
          // 🔴 'owner'다 — 데모 계정으로 주장 전용 흐름(경기 등록 등)까지
          // 확인할 수 있어야 한다. 다른 곳은 이 값을 아직 안 쓴다(2026-09-04
          // 기준 실측 — 바꿔도 기존 동작에 영향 없음).
          role: 'owner',
          joined_at: '2026-07-01T00:00:00Z',
        },
      ],
    },
  ],
]))

const card: PlayerCard = {
  id: '7b4d0000-0000-4000-8000-000000000003',
  public_slug: 'hong-gildong-4f2a',
  og_image_key: 'cards/7b4d0000.png',
  user: { id: '3f1c0000-0000-4000-8000-000000000001', nickname: '홍길동' },
  titles: [
    {
      code: 'sharp_shooter',
      label: '슈팅이 매서운',
      category: '강점',
      granted_at: '2026-08-20T12:00:00Z',
    },
    {
      code: 'weekend_regular',
      label: '주말 개근',
      category: '활동',
      granted_at: '2026-08-01T09:00:00Z',
    },
  ],
  tagline: null,
  style: null,
}

function requireUser(token: string): User {
  const u = users.get(token)
  if (!u) throw new BackendError(401, 'INVALID_TOKEN', '다시 로그인해 주세요.')
  return u
}

/**
 * 실제 백엔드는 `ADMIN_EMAILS` 화이트리스트로 관리자를 가른다(계약 문서 3-2절).
 * mock 에는 그 목록이 없으므로 **데모 계정만 관리자로 취급한다.**
 */
function requireAdmin(token: string): User {
  const u = requireUser(token)
  if (u.email !== DEMO_EMAIL) {
    throw new BackendError(403, 'FORBIDDEN', '관리자만 접근할 수 있습니다.')
  }
  return u
}

/**
 * 종목별 포지션 — `GET /positions` 가 주는 것(계약 3-3절). 정본은 백엔드
 * 마이그레이션이고 여기 것은 그 사본이다.
 *
 * 🔴 **이 표가 mock 안에서 유일한 포지션 목록이다.** 전에는 등재 검사와 경기
 * 등록 검사가 `{ GK: '골키퍼', … }` 를 각자 들고 있었는데, 그러면 한쪽만
 * 고쳐졌을 때 어느 쪽이 맞는지 알 수 없다 — 화면에서 하드코딩을 걷어낸 것과
 * 같은 이유로 mock 안에서도 한 곳으로 모은다(CCC 28).
 *
 * 🔴 **`code` 는 종목 안에서만 유일하다** — 야구 `C`(포수)와 농구 `C`(센터)가
 * 둘 다 있다. 코드만으로 이름을 찾으면 안 된다.
 */
const POSITIONS: Position[] = [
  /* 🔴 **`id` 는 mock 안에서만 통하는 값이다**(실물은 UUID). 내 경기 조건이
     포지션을 `position_ids` 로 받으므로(계약 3-13절) 여기도 id 가 있어야
     그 경로를 시험할 수 있다. 사람이 읽을 수 있게 지어 두는 대신, 실서버
     값과 헷갈리지 않도록 **UUID 모양을 일부러 안 쓴다.** */
  { id: 'ps-baseball-p', sport_code: 'baseball', code: 'P', label: '투수' },
  { id: 'ps-baseball-c', sport_code: 'baseball', code: 'C', label: '포수' },
  { id: 'ps-baseball-if', sport_code: 'baseball', code: 'IF', label: '내야수' },
  { id: 'ps-baseball-of', sport_code: 'baseball', code: 'OF', label: '외야수' },
  { id: 'ps-basketball-g', sport_code: 'basketball', code: 'G', label: '가드' },
  { id: 'ps-basketball-f', sport_code: 'basketball', code: 'F', label: '포워드' },
  { id: 'ps-basketball-c', sport_code: 'basketball', code: 'C', label: '센터' },
  { id: 'ps-football-gk', sport_code: 'football', code: 'GK', label: '골키퍼' },
  { id: 'ps-football-df', sport_code: 'football', code: 'DF', label: '수비수' },
  { id: 'ps-football-mf', sport_code: 'football', code: 'MF', label: '미드필더' },
  { id: 'ps-football-fw', sport_code: 'football', code: 'FW', label: '공격수' },
  /* 🔴 **`futsal` 을 걷었다**(2026-09-16). 서버의 `sport` 참조 테이블에 그 행이
     없다 — 마이그레이션 `20260901_sport_and_position.py` 가 **폐기**하고
     `football` 로 옮겼다(`_RETIRED = "futsal"`). 여기 남겨 두면 없는 종목을
     mock 이 아는 척해서, 이번처럼 배포에서만 터진다. */
]

/** 서버의 `sport` 참조 테이블과 **같은 목록**이어야 한다(위 마이그레이션). */
const SPORT_CODES = ['football', 'baseball', 'basketball']

/** 종목 안에서 포지션 이름을 찾는다. 없으면 `undefined` — 부르는 쪽이 422 를 낸다. */
function positionLabel(sportCode: string, code: string): string | undefined {
  return POSITIONS.find((p) => p.sport_code === sportCode && p.code === code)?.label
}

/**
 * 그 팀의 종목 — 등재 포지션이 **어느 종목의 것인지** 가르는 값이다.
 * 🔴 코드만으로 찾으면 안 되는 이유가 `POSITIONS` 주석에 있다.
 */
function teamSport(u: User, teamId: string): string | undefined {
  return u.teams.find((t) => t.team_id === teamId)?.sport_code
}

/**
 * 판 칸을 검사해 저장할 모양으로 만든다 (계약 3-7절 「홈 판 격자」).
 *
 * 🔴 **함께 주거나 함께 비운다** — 한쪽만 오면 422 다. 조용히 채우면 판에
 * 없어야 할 카드가 0번 칸에 선다.
 * 🔴 서버는 `0 ≤ 값 ≤ 15` 만 본다(화면 픽셀이 실려 오는 것을 막는 방어).
 */
function checkCell(
  col: number | null | undefined,
  row: number | null | undefined,
): { grid_col: number | null; grid_row: number | null } {
  const hasCol = col !== null && col !== undefined
  const hasRow = row !== null && row !== undefined
  if (hasCol !== hasRow) {
    throw new BackendError(422, 'VALIDATION_ERROR', 'grid_col 과 grid_row 는 함께 보냅니다.')
  }
  if (!hasCol) return { grid_col: null, grid_row: null }
  for (const v of [col, row] as number[]) {
    if (!Number.isInteger(v) || v < 0 || v > 15) {
      throw new BackendError(422, 'VALIDATION_ERROR', '판 칸은 0~15 의 격자 번호입니다.')
    }
  }
  return { grid_col: col as number, grid_row: row as number }
}

/**
 * 데모 계정이 올린 클립들 — **최근 것이 앞에 온다**(계약 3-6절).
 *
 * 🔴 `storage_key` 에 **`public/` 의 목업 영상 경로**를 넣었다(사용자 요청:
 * "우리 목업으로 넣었던 영상 3개를 내가 업로드한 영상이라 생각하고"). 화면은
 * `/` 로 시작하는 키만 그대로 재생한다(`page.tsx` 의 `previewSrc`) — 진짜
 * 백엔드가 주는 키(`videos/<user_id>/<uuid>.mp4`)는 조회용 주소가 아직
 * 없어서(계약 3-6절 "아직 없는 것") 그림 없이 메타만 나온다.
 *
 * 🔴 세 상태를 일부러 갈라 두었다 — 화면이 구분해서 그려야 하는 것이
 * 그것이다: 분석까지 끝난 것 · 분석 중인 것 · 분석 없이 올리기만 한 것.
 */
/**
 * 🔴 **지울 수 있어야 해서 `let` 이다.** 삭제가 진짜로 목록에서 빠지는 것을
 * 이 자리에서 보여 주지 않으면, 계약이 생기기 전까지 그 흐름을 아무도 못
 * 밟아 본다(미결 paik 13번).
 *
 * ⚠️ **mock 으로 지운 것은 새로고침하면 되살아난다.** 버그가 아니라 개발
 * 모드의 성질이다 — Next 는 서버 컴포넌트와 라우트 핸들러를 **다른 모듈
 * 그래프**로 컴파일해서 이 파일이 두 벌 생긴다. 지우기는 라우트 쪽에서
 * 도는데(`/api/videos/[id]`) `/me` 를 그리는 것은 다른 쪽이라, 라우트 쪽만
 * 기억한다(실측 2026-09-08: 같은 영상을 다시 DELETE 하면 404 가 온다).
 *
 * 🔴 **진짜 백엔드에서는 안 그렇다** — 거기서는 상태가 DB 와 S3 에 있다.
 * 이걸 고치겠다고 화면 쪽에 자리를 만들지 말 것.
 */
/**
 * 데모 영상 파일의 **실제 화면 크기**(CCC 46). `public/` 의 파일을 `ffprobe` 로
 * 읽은 값이다 — `MyVideo` 에는 이 칸이 없어서(공개 목록에만 실린다) 여기 둔다.
 *
 * 🔴 **새 파일을 넣으면 재서 적는다.** 눈대중으로 16:9 를 적으면 세로 영상이
 * 가로 칸에 letterbox 되는데, 그게 바로 CCC 46 이 고친 그 증상이라 **mock 만
 * 보고는 고쳐졌는지 알 수 없게 된다.**
 */
const DEMO_SIZES: Record<string, { width: number; height: number }> = {
  '/coach-c001.mp4': { width: 1080, height: 1920 }, // 폰으로 세로
  '/coach-c002.mp4': { width: 1280, height: 720 },
  '/coach-c003.mp4': { width: 1920, height: 1080 },
}

let DEMO_VIDEOS: MyVideo[] = [
  {
    id: 'v1',
    sport_code: 'football',
    storage_key: '/coach-c002.mp4',
    duration_ms: 13000,
    side: null,
    created_at: '2026-09-03T09:00:00Z',
    passed: true,
    reject_reason: null,
    analysis_job_id: 'j1',
    analysis_status: 'succeeded',
    // 🔴 **사람당 하나다** — 셋 중 하나만 true 로 둔다(계약 3-6절).
    is_featured: true,
    /* 하나는 공개로 둔다 — 영상 모음이 서버 목록을 그리는 갈래를 실제로
       밟아 볼 수 있어야 한다(CCC 20). */
    is_public: true,
    title: '왼발 감아차기',
    description: '수비 둘 사이로 들어간 장면',
  },
  {
    id: 'v2',
    sport_code: 'football',
    storage_key: '/coach-c001.mp4',
    duration_ms: 5000,
    side: 'right',
    created_at: '2026-09-02T14:20:00Z',
    passed: true,
    reject_reason: null,
    analysis_job_id: 'j2',
    analysis_status: 'running',
    is_featured: false,
    is_public: false,
    title: null,
    description: null,
  },
  {
    id: 'v3',
    sport_code: 'football',
    storage_key: '/coach-c003.mp4',
    duration_ms: 15600,
    side: null,
    created_at: '2026-09-01T11:05:00Z',
    passed: true,
    reject_reason: null,
    // 분석을 걸지 않고 올리기만 한 클립.
    analysis_job_id: null,
    analysis_status: null,
    is_featured: false,
    is_public: false,
    title: null,
    description: null,
  },
]

/**
 * **서버 없는 시연에서 새로 올린 클립** (2026-12-01, 포트폴리오 심사용).
 *
 * 🔴 **상태를 메모리에 두지 않는다 — id 에 싣는다.** Vercel 같은 서버리스에서는
 * 등록(`POST /videos`)과 리포트 폴링(`GET /videos/{id}/report`)이 **다른
 * 인스턴스**에 떨어질 수 있다. `DEMO_VIDEOS` 에 넣어 두면 다른 인스턴스는
 * 모르는 영상이라 404 가 난다. 올린 시각·길이를 id 에 넣으면 어느 인스턴스든
 * 같은 답을 낸다.
 *
 * 형식: `up-<올린 시각 ms, 36진>-<길이 ms, 36진>-<난수>`
 */
const UPLOAD_ID_PREFIX = 'up-'
/** 「분석 중」으로 보이는 시간. 진행 칸이 다 돌기 전에 끝나도 화면이 남은 칸을 채운다. */
const MOCK_ANALYSIS_MS = 12_000

function makeUploadId(durationMs: number): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${UPLOAD_ID_PREFIX}${Date.now().toString(36)}-${Math.max(0, Math.round(durationMs)).toString(36)}-${rand}`
}

/** 시연 업로드 id 면 그 클립을 되살린다. 아니면 `null`. */
function uploadedVideo(videoId: string): MyVideo | null {
  if (!videoId.startsWith(UPLOAD_ID_PREFIX)) return null
  const [at36, dur36] = videoId.slice(UPLOAD_ID_PREFIX.length).split('-')
  const at = parseInt(at36 ?? '', 36)
  const duration = parseInt(dur36 ?? '', 36)
  if (!Number.isFinite(at) || !Number.isFinite(duration)) return null
  return {
    id: videoId,
    sport_code: 'football',
    storage_key: `mock/uploads/${videoId}`,
    duration_ms: duration,
    side: null,
    created_at: new Date(at).toISOString(),
    passed: true,
    reject_reason: null,
    analysis_job_id: `job-${videoId}`,
    analysis_status: Date.now() - at >= MOCK_ANALYSIS_MS ? 'succeeded' : 'running',
    is_featured: false,
    is_public: false,
    title: null,
    description: null,
  }
}

/**
 * 번개FC 의 **다가오는** 경기들. 계약대로 이른 것이 앞에 온다.
 * 🔴 지난 경기는 이 목록에 없다 — mock 도 그 성질을 지킨다.
 */
const DEMO_MATCHES: Match[] = [
  {
    id: 'm1',
    team_id: '9a2e0000-0000-4000-8000-000000000002',
    played_at: '2026-09-10T10:00:00Z',
    place: '강남 풋살장 2구장',
    needs: [
      { position_code: 'FW', position_label: '공격수', head_count: 2 },
      { position_code: 'GK', position_label: '골키퍼', head_count: 1 },
    ],
  },
  {
    id: 'm2',
    team_id: '9a2e0000-0000-4000-8000-000000000002',
    played_at: '2026-09-17T19:30:00Z',
    place: '잠실 실내구장 A',
    needs: [{ position_code: 'MF', position_label: '미드필더', head_count: 1 }],
  },
]

/**
 * 용병 후보 검색(`POST /matching/search-candidates`, api-contract.md 3-11절)의
 * mock 데이터. 실제로는 서버가 `query_text`를 임베딩으로 바꿔 코사인 유사도로
 * 정렬하지만, mock은 그럴 이유가 없다 — **포지션이 맞으면 고정 순서로** 준다.
 */
const DEMO_CANDIDATES: Record<string, MercenaryCandidate[]> = {
  GK: [
    {
      user_id: 'c1',
      nickname: '이골키',
      location: '서울 강남',
      skill_summary: '공중볼 처리에 강함, 주말 저녁 위주로 가능',
      similarity: 0.86,
    },
  ],
  FW: [
    {
      user_id: 'c2',
      nickname: '박공격',
      location: '서울 송파',
      skill_summary: '스피드 좋은 윙 포워드, 평일 저녁 가능',
      similarity: 0.79,
    },
  ],
}

/**
 * 모집 중인 경기 — 「팀원」 판이 훑는 목록(`GET /matches`).
 *
 * 🔴 **내 팀 것(`DEMO_MATCHES`)과 갈라 둔다.** 그쪽은 "내 팀의 다가오는 경기"
 * 이고 이쪽은 "남의 팀이 사람을 못 채워 올린 모집 글"이다. 한 배열로 뭉치면
 * 내 팀이 내 팀에 지원하는 목록이 된다.
 *
 * 종목 · 지역이 갈리는 줄을 일부러 섞어 두었다 — 거르기가 실제로 도는지
 * 화면에서 보려면 걸러질 것이 있어야 한다.
 */
const OPEN_MATCHES: OpenMatch[] = [
  {
    id: 'om1',
    team_id: '9a2e0000-0000-4000-8000-000000000101',
    team_name: '번개FC',
    region: '서울 강남구',
    sport_code: 'football',
    played_at: '2026-09-12T10:00:00Z',
    place: '강남 풋살장 1구장',
    needs: [
      { position_code: 'GK', position_label: '골키퍼', head_count: 1 },
      { position_code: 'DF', position_label: '수비수', head_count: 2 },
    ],
  },
  {
    id: 'om2',
    team_id: '9a2e0000-0000-4000-8000-000000000102',
    team_name: '망원 유나이티드',
    region: '서울 마포구',
    sport_code: 'football',
    played_at: '2026-09-13T02:00:00Z',
    place: '망원 축구장',
    needs: [{ position_code: 'MF', position_label: '미드필더', head_count: 3 }],
  },
  {
    id: 'om3',
    team_id: '9a2e0000-0000-4000-8000-000000000103',
    team_name: '수원 슈터스',
    region: '경기 수원시',
    sport_code: 'football',
    played_at: '2026-09-14T09:00:00Z',
    place: '수원 월드컵보조구장',
    needs: [
      { position_code: 'FW', position_label: '공격수', head_count: 1 },
      { position_code: 'GK', position_label: '골키퍼', head_count: 1 },
    ],
  },
  {
    id: 'om4',
    team_id: '9a2e0000-0000-4000-8000-000000000104',
    team_name: '잠실 베어스',
    region: '서울 송파구',
    sport_code: 'baseball',
    played_at: '2026-09-15T01:00:00Z',
    place: '잠실 야구장 보조구장',
    needs: [{ position_code: 'P', position_label: '투수', head_count: 1 }],
  },
]

/**
 * 데모 팀의 스쿼드. 처음에는 **한 자리만 차 있다** — 내 카드가 FW 에 있고
 * 나머지는 빈 자리다. 화면이 "채워진 자리"와 "빈 자리"를 둘 다 그려야 하기
 * 때문이다.
 *
 * 🔴 mock 은 이걸 **바꿔 가며 들고 있는다.** 등재 · 제외가 서버 없이도
 * 돌아야 화면을 확인할 수 있고, 그래야 실물에 붙였을 때 달라지는 것이
 * 화면이 아니라 데이터뿐이다.
 */
let demoSquad: Squad | null = {
  id: 'sq1',
  team_id: DEMO_TEAM_ID,
  public_slug: 'aB3xK9mQ2pL7vN4t',
  /* 아직 안 정한 상태로 둔다 — 화면이 「서버에 없으면 기본 판」 갈래를
     실제로 밟아 봐야 한다(계약 3-7절, 처음엔 null 이다). */
  formation: null,
  members: [
    {
      id: 'sm1',
      player_card_id: '5e7a0000-0000-4000-8000-000000000001',
      card_public_slug: 'hong-gildong-4f2a',
      nickname: '홍길동',
      position_code: 'FW',
      position_label: '공격수',
      grid_col: 1,
      grid_row: 0,
    },
    {
      id: 'sm2',
      player_card_id: '5e7a0000-0000-4000-8000-000000000002',
      card_public_slug: 'kim-chulsoo-1a2b',
      nickname: '김철수',
      position_code: 'MF',
      position_label: '미드필더',
      grid_col: 0,
      grid_row: 1,
    },
    {
      /* 🔴 **판에 안 올린 등재**를 하나 남겨 둔다 — 둘 다 null 인 줄이
         화면에서 어떻게 그려지는지(등재는 됐지만 판에는 없음) 확인할 수
         있어야 한다. */
      id: 'sm3',
      player_card_id: '5e7a0000-0000-4000-8000-000000000003',
      card_public_slug: 'lee-younghee-9c8d',
      nickname: '이영희',
      position_code: 'GK',
      position_label: '골키퍼',
      grid_col: null,
      grid_row: null,
    },
  ],
}

/**
 * **나를 부른 다른 팀** — 받은 초대를 로컬에서 보려면 있어야 한다
 * (미결 `paik` 37번).
 *
 * 🔴 **데모 계정은 번개FC 의 주장이다.** 그래서 mock 이 스스로 만들 수 있는
 * 초대는 전부 *내가 남에게* 보내는 것뿐이고, **받은 초대는 영영 0건**이었다 —
 * `USE_MOCK=1` 로 띄워도 초대 줄을 못 봤다. 초대는 **밖에서** 와야 말이 된다.
 */
const INVITER_TEAM = {
  id: '9a2e0000-0000-4000-8000-000000000077',
  name: '망원 유나이티드',
  region: '서울 마포구',
  sport_code: 'football',
}

/**
 * 그 팀의 판 — 「판 보기」가 이걸 그린다.
 *
 * 🔴 **자리를 비워 둔다.** 나를 GK 로 부르고 있으므로 GK 줄(행 3)이 비어야
 * "저 자리에 나를 부르는구나"가 판에서 읽힌다 — 다 차 있으면 초대가 뜻을
 * 잃는다.
 */
const inviterSquad: Squad = {
  id: 'sq2',
  team_id: INVITER_TEAM.id,
  public_slug: 'mW7pQ2xR9kT4bV6n',
  formation: '5:5',
  /* 🔴 **5:5 는 1-2-1 이다** — 칸을 아무 데나 두지 않는다(`lib/pitchGrid.ts`
     의 `FORMATION_SLOTS`). FW(1,0) · MF(0,1) · MF(2,1) · DF(1,2) · GK(1,3).
     처음엔 DF 를 (2,2) 에 뒀는데 그건 **7:7 의 자리**라 판에 없는 칸에 카드가
     떠 있었다(2026-09-17, 사용자가 화면으로 잡았다).

     🔴 **GK 를 비워 둔다** — 나를 GK 로 부르고 있으므로 그 자리가 비어야
     「저기로 부르는구나」가 판에서 읽힌다. */
  members: [
    {
      id: 'sm-i1',
      player_card_id: '5e7a0000-0000-4000-8000-000000000011',
      card_public_slug: 'park-jisung-7c1d',
      nickname: '박지성',
      position_code: 'FW',
      position_label: '공격수',
      grid_col: 1,
      grid_row: 0,
    },
    {
      id: 'sm-i2',
      player_card_id: '5e7a0000-0000-4000-8000-000000000012',
      card_public_slug: 'son-heungmin-3b9f',
      nickname: '손흥민',
      position_code: 'MF',
      position_label: '미드필더',
      grid_col: 0,
      grid_row: 1,
    },
    {
      id: 'sm-i3',
      player_card_id: '5e7a0000-0000-4000-8000-000000000013',
      card_public_slug: 'ki-sungyueng-5f3a',
      nickname: '기성용',
      position_code: 'MF',
      position_label: '미드필더',
      grid_col: 2,
      grid_row: 1,
    },
    {
      id: 'sm-i4',
      player_card_id: '5e7a0000-0000-4000-8000-000000000014',
      card_public_slug: 'kim-minjae-8a2c',
      nickname: '김민재',
      position_code: 'DF',
      position_label: '수비수',
      grid_col: 1,
      grid_row: 2,
    },
  ],
}

/**
 * **지역 목록** (계약 3-13절). 실서버는 `region` 참조 테이블을 `lib/regions.ts`
 * 의 60곳으로 시드했다 — 여기서도 **같은 목록**을 쓴다(두 벌로 두면 화면에서
 * 고른 지역이 mock 에 없어 422 가 난다).
 *
 * ⚠️ id 는 실서버에서 UUID 다. mock 은 이름에서 만든 고정 문자열을 쓴다 —
 * 값의 모양이 아니라 **「이름이 아니라 id 로 보낸다」는 규칙**이 여기서
 * 확인해야 할 것이다.
 */
const DEMO_REGIONS: Region[] = REGIONS.map((label, i) => {
  const [city, ...rest] = label.split(' ')
  return { id: `rg-${String(i + 1).padStart(3, '0')}`, city, district: rest.join(' '), label }
})

/** 팀별 경기 조건 — `PUT` 이 통째로 갈아 끼운다. */
const teamPrefs = new Map<string, TeamMatchPreference>()

/**
 * 사람별 경기 조건 — 팀 조건과 **다른 저장소**다(계약이 절대 안 섞는다).
 * 같은 사람이 팀장이면서 팀원일 수 있어서, 한 곳에 두면 「우리 팀이 찾는
 * 경기」와 「내가 뛸 수 있는 때」가 섞인다.
 */
const memberPrefs = new Map<string, MemberMatchPreference>()

/**
 * 「맞는 상대」 후보 (계약 3-13절).
 *
 * 🔴 **점수가 없다.** 순서는 서버가 정렬한 것이고 `reasons` 는 **사실값
 * 문장**이다 — 화면이 겹침을 다시 계산하지 않는다(계약의 「하지 말 것」).
 * ⚠️ `reasons` 가 빈 배열인 줄을 하나 남겨 둔다 — 소프트 근거가 0개여도
 * 하드 필터는 통과했다는 뜻이고, 화면이 그 갈래를 실제로 밟아 봐야 한다.
 */
const DEMO_MATCH_CANDIDATES: MatchCandidate[] = [
  {
    team_id: '9a2e0000-0000-4000-8000-000000000201',
    team_name: '망원 유나이티드',
    region_label: '서울 마포구',
    formation: '5:5',
    reasons: [
      { kind: 'time', detail: '토요일 11:00~12:00 겹침' },
      { kind: 'region', detail: '같은 시(서울)' },
    ],
  },
  {
    team_id: '9a2e0000-0000-4000-8000-000000000202',
    team_name: '합정 프렌즈',
    region_label: '서울 마포구',
    formation: '5:5',
    reasons: [{ kind: 'time', detail: '일요일 09:00~10:30 겹침' }],
  },
  {
    team_id: '9a2e0000-0000-4000-8000-000000000203',
    team_name: '성수 웨이브',
    region_label: '서울 성동구',
    formation: '5:5',
    reasons: [],
  },
]

/**
 * **경기를 걸어 온 팀** — 초대한 팀과 **일부러 다른 팀**이다
 * (2026-09-17, 사용자 지적: 「3:3 5:5 7:7 걸어뒀는데 이게 말이 되냐」).
 *
 * 🔴 **경기는 인원이 맞아야 성립한다.** 초대용 팀(`INVITER_TEAM`)은 나를
 * GK 로 부르느라 **그 자리가 비어 있어서** 5:5 경기를 할 수 없다 — 그 팀을
 * 경기 신청에도 쓰니 대기 화면에 **네 명짜리 상대**가 떴다. 계약도 후보를
 * 「상대 로스터가 그 인원만큼 찼고」로 거른다(3-13절).
 */
const RIVAL_TEAM = {
  id: '9a2e0000-0000-4000-8000-000000000088',
  name: '합정 프렌즈',
  region: '서울 마포구',
}

/** 그 팀의 판 — **5:5 를 꽉 채운다**(1-2-1, `FORMATION_SLOTS` 의 자리). */
const rivalSquad: Squad = {
  id: 'sq3',
  team_id: RIVAL_TEAM.id,
  public_slug: 'zY4nR8wK1sD6hG2m',
  formation: '5:5',
  members: (
    [
      ['정우영', 'FW', '공격수', 1, 0],
      ['이강인', 'MF', '미드필더', 0, 1],
      ['황희찬', 'MF', '미드필더', 2, 1],
      ['김영권', 'DF', '수비수', 1, 2],
      ['조현우', 'GK', '골키퍼', 1, 3],
    ] as const
  ).map(([nickname, code, label, col, row], i) => ({
    id: `sm-r${i + 1}`,
    player_card_id: `5e7a0000-0000-4000-8000-0000000000${21 + i}`,
    card_public_slug: `rival-${i + 1}`,
    nickname,
    position_code: code,
    position_label: label,
    grid_col: col,
    grid_row: row,
  })),
}

/** `POST /me/card` 로 생긴 카드들. 데모 계정은 위 `card` 를 그대로 쓴다. */
const made = shared('made', () => new Map<string, PlayerCard>())
/** 카드를 지운 사람들(`DELETE /me/card`). 데모 카드는 상수라 「지웠다」를 따로 적는다. */
const deletedCards = shared('deletedCards', () => new Set<string>())

/**
 * 닉네임으로 찾을 수 있는 사람들 — `GET /users/search` 가 뒤지는 명단이다.
 *
 * 🔴 **전에는 이 사람들이 `SquadFriends.tsx` 안에 박혀 있었다**(2026-09-16에
 * 옮김). 화면이 명단을 들고 있으면 `USE_MOCK=0` 으로 바꿔도 가짜가 그대로
 * 나온다 — 여기로 내려야 스위치 하나로 진짜 사용자로 갈린다.
 *
 * 데모 계정(홍길동)도 넣어 둔다 — **본인이 결과에서 빠지는지**를 실제로
 * 밟아 보려면 명단에 있어야 한다.
 */
const DEMO_DIRECTORY: UserSearchResult[] = [
  { id: '3f1c0000-0000-4000-8000-000000000001', nickname: '홍길동' },
  { id: '3f1c0000-0000-4000-8000-000000000002', nickname: '김철수' },
  { id: '3f1c0000-0000-4000-8000-000000000003', nickname: '이영희' },
  { id: '3f1c0000-0000-4000-8000-000000000004', nickname: '박준호' },
  { id: '3f1c0000-0000-4000-8000-000000000005', nickname: '최민서' },
  { id: '3f1c0000-0000-4000-8000-000000000006', nickname: '정하늘' },
  { id: '3f1c0000-0000-4000-8000-000000000007', nickname: '강도윤' },
  { id: '3f1c0000-0000-4000-8000-000000000008', nickname: '윤가온' },
]

/**
 * 분석이 낸 불릿 — **루브릭이 말할 수 있는 것만** 적는다(CCC 56 · `ho` 50번).
 *
 * 🔴 「반대편 빈 공간을 자주 찾습니다」류의 **경기 행동은 없다** — 한 편의
 * 자세 분석으로는 못 잰다(정상호 확인). 여기 문장은 전부 **인스텝 슛·인사이드
 * 패스 루브릭의 항목**에서 나올 법한 것이다.
 *
 * 🔴 **셋을 다 낸다** — 두 줄 · 한 줄 · 없음(`null`). 화면이 「늘 두 줄」로
 * 짜이면 한 줄짜리에서 빈 칸이 남는다.
 */
const NOTES_POOL: Record<string, string[]> = {
  김선우: ['차는 다리를 끝까지 뻗습니다', '디딤발을 공 옆에 붙입니다'],
  오재현: ['상체를 공 위로 덮습니다'],
  박도현: ['디딤발 무릎을 깊게 굽힙니다', '차고 난 뒤 몸이 앞으로 따라갑니다'],
  이건우: ['골반을 목표 쪽으로 돌립니다'],
  최유진: ['발목을 고정해 공을 정확히 맞춥니다', '상체가 덜 젖혀집니다'],
  강태원: ['디딤발을 공 옆에 붙입니다'],
  조현우: ['차는 다리를 끝까지 뻗습니다'],
  임재민: ['골반을 목표 쪽으로 돌립니다', '차고 난 뒤 몸이 앞으로 따라갑니다'],
}

/**
 * 추천 후보 명단 — `GET /teams/{id}/squad/candidates` 와 `GET /cards/{slug}/grade`
 * 가 같이 읽는다 (계약 3-16·3-6절).
 *
 * 🔴 **전에는 이 사람들이 `SquadSuggest.tsx` 안에 있었다**(2026-09-16에 옮김).
 * 화면이 명단과 **등급**을 들고 있으면 `USE_MOCK=0` 으로 바꿔도 지어낸 등급이
 * 그대로 나온다 — 25·26번이 막으려던 것이 정확히 그것이다.
 *
 * 🔴 **`provisional: true` 를 섞어 둔다.** 지금 루브릭은 검수 전이라 진짜
 * 서버도 대부분 `true` 를 낸다 — 그 갈래(「검수 전」 배지)를 개발 중에 한 번도
 * 안 밟으면 진짜 서버에 붙는 날 그 표시가 없다는 것을 알게 된다.
 *
 * ⚠️ 말로 적은 특징(`title`·`notes`)과 대표 장면(`clip`)은 **여기 없다** —
 * 계약 44번이 「지금은 mock 클립·문구를 그대로 쓰고 이름·등급만 이 응답으로」
 * 라고 범위를 그었다. 그 셋은 아직 화면에 남아 있다.
 */
const DEMO_CANDIDATES_BY_POSITION: Record<string, SquadCandidate[]> = {
  GK: [
    candidate('김선우', 'A', true),
    candidate('오재현', 'C', true),
  ],
  DF: [
    candidate('박도현', 'S', false),
    candidate('이건우', 'B', true),
    candidate('정민석', 'C', true),
    // 🔴 카드를 아직 안 만든 사람 — `card_public_slug` 가 `null` 이라 대표
    //    영상도 못 읽는다. 링크를 안 그리는 것으로 충분하다(계약 44번).
    { user_id: 'u-seo', nickname: '서준혁', card_public_slug: null, grade: 'D', provisional: true, notes: null },
  ],
  MF: [
    candidate('최유진', 'A', true),
    candidate('강태원', 'B', true),
    candidate('윤서준', 'C', true),
  ],
  FW: [
    candidate('조현우', 'F', false),
    candidate('임재민', 'A', true),
    candidate('신동현', 'B', true),
    candidate('문태호', 'C', true),
    // 🔴 **등급을 모르는 사람**(대표 영상이 없거나 분석 전) — 뒤로 가되
    //    사라지지 않는다. `F` 로 치지 않는 것이 26번의 「하지 말 것」이다.
    { user_id: 'u-bae', nickname: '배준영', card_public_slug: 'bae-junyoung', grade: null, provisional: null, notes: null },
  ],
}

/** 한 줄 짓기 — 슬러그는 닉네임에서 만든다(mock 안에서만 통하는 규칙이다). */
function candidate(
  nickname: string,
  grade: string,
  provisional: boolean,
): SquadCandidate {
  return {
    user_id: `u-${nickname}`,
    nickname,
    /* 🔴 **분석이 낸 불릿**(CCC 56). 한 줄·두 줄·`null` 셋 다 정상값이라
       mock 도 셋을 다 낸다 — 화면이 「두 줄이겠지」로 짜이지 않게 한다. */
    notes: NOTES_POOL[nickname] ?? null,
    card_public_slug: `${nickname}-card`,
    grade,
    provisional,
  }
}

/** 슬러그 → 등급을 찾을 때 쓰는 평평한 목록. */
const DEMO_CANDIDATE_POOL: SquadCandidate[] = Object.values(
  DEMO_CANDIDATES_BY_POSITION,
).flat()

/** 신청·수락된 지인. 프로세스가 사는 동안만 남는다. */
const contacts = new Map<string, ContactRequest>()

/**
 * 알림 통. `_to`(받는 사람)는 **mock 에만 있는 칸**이다 — 진짜 서버는 내
 * 알림만 주므로 계약 응답에 그런 필드가 없다. 읽어 낼 때 떼고 준다.
 */
const notifications: (AppNotification & { _to: string })[] = []

/**
 * 팀 대 팀 경기 신청 (계약 3-15절).
 *
 * 🔴 **`tmr0` 을 하나 심어 둔다** — 받은 신청이 하나는 있어야 알림의 빨간
 * 점 · 수락 흐름을 실제로 밟아 볼 수 있다. mock 에는 상대 팀 주장으로
 * 로그인할 길이 없어서, 아무도 안 걸어 주면 그 화면을 영영 못 본다.
 * 진짜 백엔드에서는 상대가 진짜로 걸어야 생긴다.
 *
 * id 는 `lib/teamMatch.ts` 의 `TEAMS` 와 맞춘다 — 그래야 화면이 상대 팀
 * 이름을 찾을 수 있다(계약 응답에는 팀 id 만 오고 이름이 없다).
 */
/**
 * 받은 경기 신청 씨앗 한 건.
 *
 * 🔴 **여러 건을 둔다**(2026-09-17). 하나뿐이면 **한 번 수락하면 없어져서**
 * 대기 화면을 다시 볼 수가 없다 — 개발 서버를 통째로 죽여야 돌아오는데,
 * Next 는 HMR 로 모듈 상태를 들고 있어 그것도 잘 안 된다(사용자가 실제로
 * 막혔다). 로컬에서 몇 번이고 눌러 볼 수 있어야 한다.
 */
function seedRequest(
  id: string,
  playedAt: string,
  place: string,
): [string, TeamMatchRequest] {
  return [
    id,
    {
      id,
      /* 🔴 **인원이 꽉 찬 팀에서 온다**(`RIVAL_TEAM`) — 초대용 팀은 GK 가
         비어 있어 5:5 경기를 할 수 없다(위 주석). */
      requester_team_id: RIVAL_TEAM.id,
      target_team_id: DEMO_TEAM_ID,
      proposed_played_at: playedAt,
      proposed_place: place,
      status: 'pending',
      created_at: '2026-09-16T00:30:00Z',
      responded_at: null,
      match_id: null,
      /* 🔴 **이름·지역은 서버가 준다**(CCC 55) — 전에는 화면이 붙박이 목록에서
         찾았다. mock 도 같이 실어야 화면이 그 갈래를 밟는다. */
      requester_team_name: RIVAL_TEAM.name,
      requester_team_region: RIVAL_TEAM.region,
      target_team_name: '번개FC',
      target_team_region: '서울 강남구',
      /* 🔴 **두 팀 판의 공개 슬러그**(2026-09-17) — 대기 화면이 상대 판을
         이걸로 읽는다. mock 이 안 실으면 판이 빈 채로 뜬다. */
      requester_squad_public_slug: rivalSquad.public_slug,
      target_squad_public_slug: demoSquad?.public_slug ?? null,
    },
  ]
}

const teamMatchRequests = new Map<string, TeamMatchRequest>([
  seedRequest('tmr0', '2026-09-19T09:00:00+09:00', '망원 실내구장 A'),
  seedRequest('tmr-b', '2026-09-20T14:00:00+09:00', '합정 풋살파크'),
  seedRequest('tmr-c', '2026-09-26T19:30:00+09:00', '상암 월드컵 보조구장'),
  /* 🔴 **1분 뒤 경기**(사용자 요청, 2026-09-17) — 수락해 두면 곧 「경기 취소」가
     「경기 끝내기」로 바뀌고, 눌러서 리뷰 판을 볼 수 있다. 서버가 뜰 때마다
     다시 계산하므로 언제 켜도 늘 「곧」이다. */
  seedRequest('tmr-soon', new Date(Date.now() + 60_000).toISOString(), '1분 뒤 — 리뷰 보기용 (카드 붙임)'),
  /* 하나는 실수로 써 버려도 되게 **둘을 둔다.** 서버를 다시 띄우지 않고도
     한 번 더 볼 수 있다. */
  seedRequest('tmr-soon2', new Date(Date.now() + 180_000).toISOString(), '3분 뒤 — 리뷰 보기용 (여유분)'),
])


/**
 * **「곧 시작」 씨앗을 다시 놓는다** — mock 전용 (2026-09-17, 사용자 요청).
 *
 * 🔴 **리뷰 판을 보려면 「곧 끝나는 경기」가 있어야 한다.** 그런데 한 번
 * 수락하면 그 신청은 `pending` 이 아니게 되어 사라지고, 다시 보려면 개발
 * 서버를 통째로 죽여야 했다(Next 가 HMR 로 모듈 상태를 들고 있어 그것도 잘
 * 안 된다). **없으면 알아서 다시 놓는다.**
 *
 * ⚠️ **mock 에만 있는 편의다.** 진짜 서버는 경기를 스스로 만들지 않는다 —
 * 이 함수는 `mock.ts` 밖으로 나가지 않는다.
 */
function refreshSoonSeed(): void {
  const alive = [...teamMatchRequests.values()].some(
    (r) => r.id.startsWith('tmr-soon') && r.status === 'pending',
  )
  if (alive) return
  // 번호를 올려 새 id 로 놓는다 — 옛 것(수락·거절된 것)은 기록으로 남긴다.
  const n = [...teamMatchRequests.keys()].filter((k) => k.startsWith('tmr-soon')).length + 1
  const [id, made] = seedRequest(
    `tmr-soon${n}`,
    new Date(Date.now() + 60_000).toISOString(),
    '1분 뒤 — 리뷰 보기용',
  )
  teamMatchRequests.set(id, made)
}

/** 그 팀의 주장인가 — 계약이 주장만 허용하는 경로들이 쓴다. */
function requireCaptain(u: User, teamId: string): void {
  const team = u.teams.find((t) => t.team_id === teamId)
  if (!team) throw new BackendError(404, 'TEAM_NOT_FOUND', '팀을 찾을 수 없습니다.')
  if (team.role !== 'owner') {
    throw new BackendError(403, 'FORBIDDEN', '팀 주장만 할 수 있습니다.')
  }
}

/**
 * 보낸 초대들 (계약 3-3절 「팀 초대」).
 *
 * 🔴 **판에 앉힌 사람이 여기 남는다.** 그래서 새로고침해도 자리가 살아 있고,
 * 사라지는 것은 **상대가 거절하거나 주장이 무를 때뿐**이다(사용자 설계,
 * 2026-09-17).
 */
const invitations = new Map<string, TeamInvitation>([
  /* 🔴 **씨앗 하나.** 위 `INVITER_TEAM` 주석 참고 — 이게 없으면 로컬에서
     받은 초대 화면을 볼 방법이 없다. 자리를 정한 초대(GK)로 둔다. */
  [
    'inv-seed-1',
    {
      id: 'inv-seed-1',
      team_id: INVITER_TEAM.id,
      invited_user_id: DEMO_USER_ID,
      status: 'pending',
      created_at: '2026-09-17T18:20:00Z',
      responded_at: null,
      position_code: 'GK',
      position_label: '골키퍼',
      invited_user_nickname: '홍길동',
      invited_user_card_slug: 'hong-gildong-4f2a',
    },
  ],
])

/** 수락·거절은 **받은 본인만**, 그리고 **대기 중일 때만** 된다(계약). */
function respondToInvitation(
  token: string,
  invitationId: string,
  status: 'accepted' | 'rejected',
): TeamInvitation {
  const u = requireUser(token)
  const iv = invitations.get(invitationId)
  if (!iv || iv.invited_user_id !== u.id) {
    throw new BackendError(404, 'INVITATION_NOT_FOUND', '초대를 찾을 수 없습니다.')
  }
  if (iv.status !== 'pending') {
    throw new BackendError(
      409,
      'TEAM_INVITATION_ALREADY_RESPONDED',
      '이미 답이 난 초대입니다.',
    )
  }
  const next: TeamInvitation = {
    ...iv,
    status,
    responded_at: new Date().toISOString(),
  }
  invitations.set(invitationId, next)
  /* 🔴 **수락·거절 둘 다 그 팀 주장에게 알림이 간다**(계약) — 무르기만
     알림이 없다(보낸 쪽이 스스로 하는 것이라 알릴 상대가 없다). */
  pushNotification(
    iv.team_id,
    status === 'accepted' ? 'team_invitation_accepted' : 'team_invitation_rejected',
    iv.id,
  )
  return next
}

/** 알림 한 통을 쌓는다. `_to` 는 mock 에만 있는 칸이다(`stripTo` 참고). */
function pushNotification(to: string, type: AppNotification['type'], subjectId: string): void {
  notifications.push({
    id: `nt${notifications.length + 1}`,
    type,
    actor_user_id: to,
    subject_type: type.startsWith('team_match') ? 'team_match_request' : 'user_contact',
    subject_id: subjectId,
    read_at: null,
    created_at: new Date().toISOString(),
    _to: to,
  })
}

/**
 * `_to` 를 떼고 계약 그대로의 알림만 남긴다.
 *
 * 🔴 **칸을 하나씩 적는다.** `const { _to, ...rest }` 로 벗기면 응답 모양이
 * 「남은 것 전부」가 되어, mock 에 칸을 하나 더 두는 순간 계약에 없는 필드가
 * 조용히 따라 나간다. 화면이 그걸 읽기 시작하면 진짜 서버에서 없어진다.
 */
function stripTo(n: AppNotification & { _to: string }): AppNotification {
  return {
    id: n.id,
    type: n.type,
    actor_user_id: n.actor_user_id,
    subject_type: n.subject_type,
    subject_id: n.subject_id,
    read_at: n.read_at,
    created_at: n.created_at,
  }
}

export const mockBackend: Backend = {
  async signup({ email, password, nickname }) {
    if ([...users.values()].some((u) => u.email === email)) {
      throw new BackendError(409, 'EMAIL_ALREADY_EXISTS', '이미 가입된 이메일입니다.')
    }
    if (password.length < 8) {
      throw new BackendError(422, 'WEAK_PASSWORD', '비밀번호는 8자 이상이어야 합니다.')
    }
    const result: SignupResult = {
      id: `mock-${users.size + 1}`,
      email,
      nickname,
      created_at: '2026-08-28T00:00:00Z',
    }
    // 가입한 계정은 빈 상태로 온다 — 계약서가 강조하는 지점이다.
    users.set(`mock-access-token-${result.id}`, { ...result, teams: [] })
    passwords.set(email, password) // 로그인 때 비교할 수 있도록 기억해 둔다
    return result
  },

  async login({ email, password }) {
    // 🔴 **심사위원 계정은 데모 계정으로 들인다** — 아래 `JUDGE_*` 주석.
    if (JUDGE_EMAIL.test(email) && password === JUDGE_PASSWORD) {
      return { access_token: DEMO_TOKEN, token_type: 'bearer', expires_in: EXPIRES_IN } as AuthToken
    }
    // 이메일이 없는 경우와 비밀번호가 틀린 경우를 구분하지 않는다.
    const entry = [...users.entries()].find(([, u]) => u.email === email)
    const ok = entry && password === passwords.get(email)
    if (!entry || !ok || password.length < 8) {
      throw new BackendError(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다.')
    }
    return { access_token: entry[0], token_type: 'bearer', expires_in: EXPIRES_IN } as AuthToken
  },

  async loginWithGoogle() {
    return { access_token: DEMO_TOKEN, token_type: 'bearer', expires_in: EXPIRES_IN }
  },

  async getMe(token) {
    return requireUser(token)
  },

  async updateMe(token, { nickname, is_nickname_searchable }) {
    const u = requireUser(token)
    const next = { ...u }
    /* 🔴 **`nickname` 은 필수다**(2026-09-16 정정). 앞서 여기를 「보낸 칸만
       바꾼다」로 고쳤던 것은 **틀렸다** — 실서버 `UpdateMeSchema` 는
       `nickname: str = Field(min_length=1, …)` 로 **늘 받는다.** 선택인 것은
       아래 `is_nickname_searchable` 쪽뿐이다.

       🔴 그 사이 **개발에서만 돌고 배포에서 422 가 났다**(사용자가 겪음).
       mock 이 계약보다 너그러우면 그 차이는 **배포에서만** 드러난다 — 이
       파일 머리말이 「화면 쪽에 자리를 만들지 말 것」이라고 적어 둔 것과
       같은 종류의 함정이다. */
    if (nickname === undefined) {
      throw new BackendError(422, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다: nickname')
    }
    const trimmed = nickname.trim() // 서버가 정규화한다
    if (trimmed.length < 1 || trimmed.length > 20) {
      throw new BackendError(422, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다: nickname')
    }
    next.nickname = trimmed
    if (is_nickname_searchable !== undefined) {
      next.is_nickname_searchable = is_nickname_searchable
    }
    users.set(token, next)
    return next
  },

  async changePassword(token, { current_password, new_password }) {
    const u = requireUser(token)
    if (passwords.get(u.email) !== current_password) {
      throw new BackendError(401, 'INVALID_CREDENTIALS', '현재 비밀번호가 올바르지 않습니다.')
    }
    if (new_password.length < 8) {
      throw new BackendError(422, 'VALIDATION_ERROR', '비밀번호는 8자 이상이어야 합니다.')
    }
    passwords.set(u.email, new_password)
    // 🔴 계약대로 **기존 토큰을 전부 무효로** 만든다(SEC-004). 이걸 빼면
    // 화면이 "다시 로그인" 을 건너뛰어도 잘 도는 것처럼 보여, 실물에서만
    // 터지는 차이가 생긴다.
    for (const [t, user] of [...users.entries()]) {
      if (user.email === u.email) users.delete(t)
    }
  },

  async deleteMe(token, { password }) {
    const u = requireUser(token)
    const known = passwords.get(u.email)
    if (known !== undefined) {
      if (password === undefined) {
        throw new BackendError(422, 'PASSWORD_REQUIRED', '비밀번호가 필요합니다.')
      }
      if (known !== password) {
        throw new BackendError(401, 'INVALID_CREDENTIALS', '비밀번호가 올바르지 않습니다.')
      }
    }
    for (const [t, user] of [...users.entries()]) {
      if (user.email === u.email) users.delete(t)
    }
    passwords.delete(u.email)
  },

  async getMyCard(token) {
    const u = requireUser(token)
    // 🔴 **`made` 를 먼저 본다** — 데모 카드도 `updateMyCard` 로 고칠 수
    // 있는데, 여길 뒤에 두면 고친 값이 안 보인다(`CardStubRepository` 의
    // `_CREATED` 와 같은 판단).
    const mine = made.get(u.id)
    if (mine) return mine
    if (u.email === DEMO_EMAIL && !deletedCards.has(u.id)) return card
    // 가입만으로는 카드가 생기지 않는다 — **부탁해야** 생긴다(계약 3장).
    throw new BackendError(404, 'CARD_NOT_FOUND', '아직 선수 카드가 없습니다.')
  },

  async deleteMyCard(token) {
    const u = requireUser(token)
    // 멱등 — 원래 없었어도 조용히 끝난다(계약 CCC 63).
    made.delete(u.id)
    deletedCards.add(u.id)
  },

  async createMyCard(token) {
    const u = requireUser(token)
    // 🔴 **멱등이다.** 이미 있으면 그대로 돌려준다 — 슬러그가 바뀌면 이미
    // 공유한 주소가 죽는다(계약 3장).
    const has = made.get(u.id)
    if (has) return has
    deletedCards.delete(u.id)
    if (u.email === DEMO_EMAIL) return card
    const fresh: PlayerCard = {
      id: `card-${u.id}`,
      public_slug: `${u.nickname}-${u.id.slice(0, 4)}`,
      og_image_key: `cards/card-${u.id}.png`,
      user: { id: u.id, nickname: u.nickname },
      // 🔴 호칭은 **빈 배열**이다 — 분석 결과로 붙으므로 만드는 시점에 있을 수 없다.
      titles: [],
      tagline: null,
      style: null,
    }
    made.set(u.id, fresh)
    return fresh
  },

  async updateMyCard(token, input) {
    const u = requireUser(token)
    const current = made.get(u.id) ?? (u.email === DEMO_EMAIL ? card : undefined)
    if (!current) throw new BackendError(404, 'CARD_NOT_FOUND', '아직 선수 카드가 없습니다.')
    const updated: PlayerCard = { ...current }
    // 🔴 **키가 있는지로 "보냈는지"를 가른다** — `tagline: undefined` 도
    // 유효한 JS 값이라 `input.tagline !== undefined` 로는 못 가른다
    // (`PATCH /videos/{id}` route handler 와 같은 판단).
    if ('tagline' in input) {
      const cleaned = input.tagline?.trim()
      updated.tagline = cleaned ? cleaned : null
    }
    if ('style' in input) updated.style = input.style ?? null
    /* 🔴 **사람이 직접 적는 호칭**(2026-09-16, 미결 `paik` 36번). 읽는 모양은
       그대로 `Title[]` 이라 카드 · 추천 판이 손댈 것이 없다 — 사람이 적은
       글은 `label` 에 담고 `code` 는 서버가 짓는다(여기서는 차례로).

       🔴 `category` 를 안 받는다(사용자 결정) — 자유 입력이라 분류를 매길
       사람이 없다. 읽는 쪽도 안 쓴다. */
    if ('titles' in input) {
      const now = new Date().toISOString()
      /* 🔴 **계약(51번)과 같은 모양이어야 한다.** 앞뒤 공백을 털고, 빈 글은
         버리고, **같은 글은 하나만** 남긴다. `code` 는 `custom:` 으로 시작하고
         `category` 는 **`null`** 이다 — 여기가 계약보다 너그러우면 그 차이는
         배포에서만 드러난다(오늘 `nickname`·`futsal` 로 두 번 겪었다). */
      updated.titles = [
        ...new Set(
          (input.titles ?? []).map((t) => t.trim()).filter(Boolean),
        ),
      ]
        .slice(0, 3)
        .map((label, i) => ({
          code: `custom:${i + 1}`,
          label,
          category: null,
          granted_at: now,
        }))
    }
    made.set(u.id, updated)
    return updated
  },

  async getPublicCard(slug) {
    const owner = [...made.values()].find((c) => c.public_slug === slug)
    const found = owner ?? (slug === card.public_slug ? card : undefined)
    if (!found) throw new BackendError(404, 'CARD_NOT_FOUND', '카드를 찾을 수 없습니다.')
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 의도적으로 버리는 필드
    const { id: _id, ...rest } = found
    return rest as PublicPlayerCard
  },

  async listMyVideos(token) {
    requireUser(token)
    return DEMO_VIDEOS
  },

  /** 올릴 저장소가 없다 — `mock:` 주소를 주면 `lib/uploadClip.ts` 가 PUT 을 건너뛴다. */
  async createVideoUploadUrl(token, input) {
    requireUser(token)
    if (!['video/mp4', 'video/quicktime'].includes(input.content_type)) {
      throw new BackendError(422, 'UNSUPPORTED_MEDIA_TYPE', '받지 않는 형식입니다. mp4 또는 mov 로 올려 주세요.')
    }
    const key = `mock/uploads/${Date.now().toString(36)}`
    return { storage_key: key, upload_url: `mock:${key}`, expires_in: 900 }
  },

  /** 늘 통과시키고 분석을 건다 — 리포트는 `MOCK_ANALYSIS_MS` 뒤에 나온다. */
  async registerVideo(token, input) {
    requireUser(token)
    const duration = typeof input.duration_ms === 'number' ? input.duration_ms : 0
    const v = uploadedVideo(makeUploadId(duration))!
    return {
      ...v,
      duplicate_of_video_id: null,
      duplicate_status: null,
      duplicate_failure_reason: null,
    }
  },

  /**
   * 리포트 — 계약 3-1 `GET /videos/{id}/report` (CCC 31).
   *
   * 🔴 **분석이 끝난 클립에만 있다.** `running` · `null` 인 클립에 빈 리포트를
   * 주면 「분석 중」과 「결과가 없다」가 같아 보인다(미결 `paik` 7번의 「하지
   * 말 것」) — 실물과 같이 404 `REPORT_NOT_READY` 로 답해서, 화면의 대기
   * 갈래를 mock 에서도 실제로 밟아 볼 수 있게 한다.
   *
   * ⚠️ 아래 값은 **꾸며 낸 예시**다. 실물은 워커가 만든 `report.json` 이
   * DB 에 적재된 것이고, 모양(허용목록)만 같다.
   */
  async getVideoReport(token, videoId) {
    requireUser(token)
    const uploaded = uploadedVideo(videoId)
    const v = uploaded ?? DEMO_VIDEOS.find((x) => x.id === videoId)
    if (!v) throw new BackendError(404, 'VIDEO_NOT_FOUND', '그 영상을 찾을 수 없습니다.')
    // 🔴 `failed` 는 `REPORT_NOT_READY` 와 다른 코드다 — 다시 물어봐도 안
    // 바뀐다는 걸 화면이 구분해야 한다(2026-09-11, 실물에서 겪은 버그).
    if (v.analysis_status === 'failed') {
      throw new BackendError(
        404,
        'ANALYSIS_FAILED',
        '품질 게이트 미달: 유효 프레임 비율이 기준보다 낮습니다. 재촬영이 필요합니다.',
      )
    }
    if (v.analysis_status !== 'succeeded') {
      throw new BackendError(404, 'REPORT_NOT_READY', '아직 분석 결과가 없습니다.')
    }
    return {
      video_id: v.id,
      analyzed_at: v.created_at,
      summary:
        '디딤발이 공보다 앞서 있습니다. 임팩트에서 무릎을 조금 더 덮어 주시면 방향이 안정됩니다.',
      provisional: true,
      // 오버롤(CCC 32) — 영상 하나의 값. 등급의 가중합이라 stat 평균이 아니다.
      total_score: 68,
      overall_grade: 'C',
      breakdown: [
        {
          criterion_id: 'plant_foot_position',
          name: '디딤발 위치',
          grade: 2,
          title: '흔들리지 않는 축',
          title_earned: true,
          evidence: '측면으로 벌리는 움직임이 많습니다',
          metric_ref: 'plant_foot_offset',
          skipped: false,
          stat: 91.2,
        },
        /* 🔴 **문구는 있는데 못 받은 항목**(CCC 47) — 서버는 `title` 을 **모든
           등급에** 싣는다. 화면이 `title_earned` 로 가르는지 보려고 둔다.
           유무로 가르던 때는 이 자리가 「받은 호칭」으로 잘못 그려졌다. */
        {
          criterion_id: 'shoulder_lead',
          name: '어깨 선행',
          grade: 1,
          title: '앞서 도는 어깨',
          title_earned: false,
          evidence: '공을 받기 전에 어깨를 먼저 돌립니다',
          metric_ref: 'shoulder_rotation_lead',
          skipped: false,
          stat: 62.0,
        },
        {
          criterion_id: 'follow_through',
          name: '팔로스루',
          grade: 2,
          title: '첫 리포트',
          title_earned: true,
          evidence: '두 번째 동작으로 이어지는 속도가 빠릅니다',
          metric_ref: 'follow_through_speed',
          skipped: false,
          stat: 95.5,
        },
        /* 🔴 **평가 대상이 아니었던 항목** — `grade: null` 이고 `skipped: true` 다.
           0 으로 그리면 못한 것으로 읽힌다. 화면이 이걸 빼는지 보려고 둔다.
           `stat` 도 마찬가지로 `null` — 축에서 빼야 한다(CCC 32). */
        {
          criterion_id: 'jump_height',
          name: '점프 높이',
          grade: null,
          title: null,
          title_earned: null,
          evidence: null,
          metric_ref: null,
          skipped: true,
          stat: null,
        },
      ],
      // 예시 시각은 13초짜리 `v1` 기준이다 — 새로 올린 클립은 그 길이에 맞춰 늘이거나 줄인다.
      scenes: [
        { metric_code: 'plant_frame', label: '디딤발 착지', at_seconds: 4 },
        { metric_code: 'impact_frame', label: '임팩트', at_seconds: 7.5 },
        { metric_code: 'follow_frame', label: '팔로스루', at_seconds: 11.2 },
      ].map((s) =>
        uploaded && uploaded.duration_ms > 0
          ? { ...s, at_seconds: Math.round(((s.at_seconds / 13) * uploaded.duration_ms) / 100) / 10 }
          : s,
      ),
      previews: null,
      keypoint_quality: null,
      // 🔴 mock 리포트는 **전부 꾸며 낸 예시**다 — 화면이 「데모 결과」를 붙인다.
      demo: true,
    }
  },

  async getPlaybackUrl(token, videoId) {
    requireUser(token)
    const v = DEMO_VIDEOS.find((x) => x.id === videoId)
    if (!v) throw new BackendError(404, 'VIDEO_NOT_FOUND', '그 영상을 찾을 수 없습니다.')
    // mock 의 저장 키는 `public/` 안의 진짜 파일이라 그대로가 곧 재생 주소다.
    // 만료도 없지만 **화면이 그걸 알면 안 된다** — 실물과 같은 모양으로 답한다.
    return { url: v.storage_key, expires_in: 900 }
  },

  async deleteMyVideo(token, videoId) {
    requireUser(token)
    // 시연 업로드는 어디에도 남아 있지 않다 — 지울 것이 없으니 그대로 성공이다.
    if (uploadedVideo(videoId)) return
    const before = DEMO_VIDEOS.length
    DEMO_VIDEOS = DEMO_VIDEOS.filter((v) => v.id !== videoId)
    // 🔴 없는 것을 지웠다고 하지 않는다 — 화면이 "지워졌다"로 읽고 목록에서
    // 빼 버리면, 실제로는 남아 있는 영상이 사라진 것처럼 보인다.
    if (DEMO_VIDEOS.length === before) {
      throw new BackendError(404, 'VIDEO_NOT_FOUND', '그 영상을 찾을 수 없습니다.')
    }
  },

  async keepVideo(token, videoId) {
    requireUser(token)
    // 🔴 이 mock 은 임시(`kept=false`) 개념을 안 둔다 — `DEMO_VIDEOS` 는 늘
    // "이미 저장된" 상태다. 그래도 계약대로 **남의/없는 클립은 404**로 답한다.
    const v = uploadedVideo(videoId) ?? DEMO_VIDEOS.find((x) => x.id === videoId)
    if (!v) throw new BackendError(404, 'VIDEO_NOT_FOUND', '그 영상을 찾을 수 없습니다.')
    return v
  },

  async updateVideo(token, videoId, input) {
    requireUser(token)
    const at = DEMO_VIDEOS.findIndex((v) => v.id === videoId)
    // 🔴 남의 클립도 "없음"이다 — 갈라 주면 id 를 훑어 존재를 알아낼 수 있다.
    if (at < 0) throw new BackendError(404, 'VIDEO_NOT_FOUND', '그 영상을 찾을 수 없습니다.')
    const target = DEMO_VIDEOS[at]

    // `is_featured` 는 불리언이라 `null`·생략은 **무시한다**(계약 3-6절 —
    // 보낸 것만 바뀐다). `undefined` 를 false 로 읽으면 제목만 고쳐도 대표가 풀린다.
    if (typeof input.is_featured === 'boolean') {
      if (input.is_featured && !target.passed) {
        throw new BackendError(422, 'CANNOT_FEATURE', '반려된 클립은 대표로 세울 수 없습니다.')
      }
      /* 🔴 **사람당 하나** — 세우면 옛 대표가 여기서 내려간다(진짜 백엔드는
         DB 부분 유일 인덱스가 한다). 화면이 두 번 부르지 않아도 되는 것이
         이 성질 때문이라, mock 도 같은 성질을 지켜야 화면을 확인할 수 있다. */
      DEMO_VIDEOS = DEMO_VIDEOS.map((v) =>
        v.id === videoId
          ? { ...v, is_featured: input.is_featured as boolean }
          : input.is_featured
            ? { ...v, is_featured: false }
            : v,
      )
    }
    /* 🔴 **보낸 것만 바꾼다.** `undefined` 를 값으로 읽으면 공개만 토글해도
       제목이 지워진다 — 계약이 부분 수정으로 정한 이유가 그것이다. */
    if (typeof input.is_public === 'boolean') {
      DEMO_VIDEOS = DEMO_VIDEOS.map((v) =>
        v.id === videoId ? { ...v, is_public: input.is_public as boolean } : v,
      )
    }
    for (const key of ['title', 'description'] as const) {
      if (!(key in input)) continue
      const raw = input[key]
      // `null`·공백은 **지운다**(`tagline` 과 같은 규칙).
      const next = typeof raw === 'string' && raw.trim() ? raw.trim() : null
      const cap = key === 'title' ? 100 : 280
      if (next && next.length > cap) {
        throw new BackendError(422, 'VALIDATION_ERROR', `${key} 가 상한을 넘습니다.`)
      }
      DEMO_VIDEOS = DEMO_VIDEOS.map((v) => (v.id === videoId ? { ...v, [key]: next } : v))
    }
    return DEMO_VIDEOS.find((v) => v.id === videoId) as MyVideo
  },

  async listPublicVideos(token) {
    const u = requireUser(token)
    /* 🔴 **저장 키는 안 싣는다** — 거기에 업로더의 `user_id` 가 들어 있어
       계약이 일부러 뺐다. 재생은 `playback-url` 로 따로 받는다.

       ⚠️ **업로더 닉네임·카드 슬러그는 이제 싣는다**(CCC 39, 2026-09-15) —
       그게 없어서 남의 공개 영상이 보는 사람 이름으로 그려졌다(`paik` 16번). */
    const mine = DEMO_VIDEOS.filter((v) => v.is_public).map((v) => ({
      id: v.id,
      sport_code: v.sport_code,
      duration_ms: v.duration_ms,
      created_at: v.created_at,
      title: v.title,
      description: v.description,
      uploader_nickname: u.nickname,
      uploader_card_slug: card.public_slug,
      /* 🔴 **재서 넣은 실제 값이다**(CCC 46) — `ffprobe` 로 `public/` 의 파일을
         읽었다. 지어낸 값을 두면 세로 파일이 가로 칸에서 letterbox 되어, 화면이
         고쳐졌는지 mock 으로는 알 수 없게 된다. 실서버의 옛 등록분은 둘 다
         `null` 로 오고 그것은 **에러가 아니다**(화면이 16:9 로 가정한다). */
      ...(DEMO_SIZES[v.storage_key] ?? { width: null, height: null }),
    }))

    /* 🔴 **남의 공개 영상도 섞어 준다**(2026-09-17). 실서버의 이 목록은 온
       사람들의 공개 클립이다 — mock 이 내 것만 주면 화면은 **「남의 것」이라는
       경우를 영영 못 만나고**, 바로 그래서 `paik` 16번(남의 영상이 내 이름으로
       그려짐)이 개발에서 안 보였다. 🔴 **카드가 없는 사람도 한 명 둔다** —
       슬러그가 `null` 인 갈래(링크를 안 그린다)를 밟아 볼 수 있어야 한다. */
    const others: PublicVideo[] = [
      {
        id: 'pubv-남-1',
        sport_code: 'football',
        duration_ms: 12_000,
        created_at: '2026-09-12T09:00:00Z',
        title: '골대 앞 마무리',
        description: '디딤발이 공보다 앞서지 않게',
        width: 1080,
        height: 1920,
        uploader_nickname: '김철수',
        uploader_card_slug: 'kim-chulsoo-1a2b',
      },
      {
        id: 'pubv-남-2',
        sport_code: 'football',
        duration_ms: 9_000,
        created_at: '2026-09-13T10:30:00Z',
        title: '인사이드 패스 연습',
        description: null,
        width: 1920,
        height: 1080,
        uploader_nickname: '최카드없음',
        // 🔴 카드를 안 만든 사람 — 링크를 안 그리는 갈래다.
        uploader_card_slug: null,
      },
    ]
    return [...mine, ...others]
  },

  async getFeaturedVideo(token, cardSlug): Promise<FeaturedVideo> {
    requireUser(token)
    /* mock 은 카드가 한 벌뿐이라 데모 카드의 슬러그만 답한다. 🔴 슬러그가
       다르든 대표가 없든 **밖에서는 다 같은 404** 다(계약 3-6절). */
    const v = cardSlug === card.public_slug ? DEMO_VIDEOS.find((x) => x.is_featured) : undefined
    if (!v) throw new BackendError(404, 'NO_FEATURED_VIDEO', '대표 영상이 없습니다.')
    return {
      video_id: v.id,
      // mock 의 저장 키는 `public/` 안의 진짜 파일이라 그대로가 곧 재생 주소다.
      url: v.storage_key,
      expires_in: 900,
      sport_code: v.sport_code,
      duration_ms: v.duration_ms,
    }
  },

  async listPositions(token, params) {
    requireUser(token)
    const sport = params?.sport_code
    if (sport === undefined) return POSITIONS
    // 🔴 없는 종목은 **빈 배열이 아니라 422** 다 — 오타와 "그 종목 포지션이
    // 아직 없다"가 같아 보이면 사용자가 없는 것을 계속 기다린다.
    const hit = POSITIONS.filter((p) => p.sport_code === sport)
    if (!hit.length) throw new BackendError(422, 'UNKNOWN_SPORT', '그런 종목이 없습니다.')
    return hit
  },

  async searchMatches(token, params) {
    requireUser(token)
    // 🔴 오타를 조용히 넘기지 않는다 — 계약이 정한 그대로다. 빈 목록으로
    // 답하면 "그런 종목이 없다"와 "그 종목 경기가 없다"가 같아 보인다.
    const sport = params?.sport_code
    if (sport && !['football', 'baseball', 'basketball'].includes(sport)) {
      throw new BackendError(422, 'UNKNOWN_SPORT', '지원하지 않는 종목입니다.')
    }
    const region = params?.region?.trim().toLowerCase()
    const items = OPEN_MATCHES.filter(
      (m) =>
        (!sport || m.sport_code === sport) &&
        (!region || m.region.toLowerCase().includes(region)),
    )
    const size = params?.size ?? 20
    const page = params?.page ?? 1
    return { items: items.slice((page - 1) * size, page * size), total: items.length, page, size }
  },

  async listTeamMatches(token, teamId) {
    requireUser(token)
    return DEMO_MATCHES.filter((m) => m.team_id === teamId)
  },

  /* ── 팀 초대 (계약 3-3절, CCC 49·53번) ───────────────────────────── */

  async inviteToTeam(token, teamId, { invited_user_id, position_code }) {
    const u = requireUser(token)
    requireCaptain(u, teamId)
    /* 🔴 **대기 중 초대가 이미 있으면 409** — 같은 사람에게 두 번 보내면
       받는 쪽에 같은 줄이 둘 뜬다(계약 `ALREADY_INVITED`). */
    const already = [...invitations.values()].some(
      (iv) =>
        iv.team_id === teamId &&
        iv.invited_user_id === invited_user_id &&
        iv.status === 'pending',
    )
    if (already) {
      throw new BackendError(409, 'ALREADY_INVITED', '이미 보낸 초대가 있습니다.')
    }
    const team = u.teams.find((t) => t.team_id === teamId)!
    /* 🔴 **이 팀 종목에 없는 자리는 422** — 약칭은 종목 안에서만 유일하다
       (축구 `FW` ≠ 농구 `FW`). 자리를 안 정한 초대는 정상이라 안 본다. */
    if (position_code && !positionLabel(team.sport_code, position_code)) {
      throw new BackendError(422, 'UNKNOWN_POSITION', '이 팀 종목에 없는 자리입니다.')
    }
    const made: TeamInvitation = {
      id: `inv${invitations.size + 1}`,
      team_id: teamId,
      invited_user_id,
      status: 'pending',
      created_at: new Date().toISOString(),
      responded_at: null,
      position_code: position_code ?? null,
      position_label: position_code
        ? (positionLabel(team.sport_code, position_code) ?? null)
        : null,
      /* 초대받은 사람 — mock 은 후보 표에서 닉네임·슬러그를 찾는다. 못 찾으면
         `null` 이고 그것도 정상이다(카드를 안 만든 사람과 같은 모양). */
      invited_user_nickname:
        DEMO_CANDIDATE_POOL.find((c) => c.user_id === invited_user_id)?.nickname ?? null,
      invited_user_card_slug:
        DEMO_CANDIDATE_POOL.find((c) => c.user_id === invited_user_id)?.card_public_slug ??
        null,
    }
    invitations.set(made.id, made)
    return made
  },

  async listTeamInvitations(token, teamId) {
    const u = requireUser(token)
    requireCaptain(u, teamId)
    // 🔴 **상태 무관 전부**, 최신순(계약) — 판을 되살리는 값이라 거른 것을
    //    주면 화면이 무엇을 지웠는지 모른다.
    return [...invitations.values()]
      .filter((iv) => iv.team_id === teamId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },

  async cancelTeamInvitation(token, teamId, invitationId) {
    const u = requireUser(token)
    requireCaptain(u, teamId)
    const iv = invitations.get(invitationId)
    if (!iv || iv.team_id !== teamId) {
      throw new BackendError(404, 'INVITATION_NOT_FOUND', '초대를 찾을 수 없습니다.')
    }
    if (iv.status !== 'pending') {
      throw new BackendError(
        409,
        'TEAM_INVITATION_ALREADY_RESPONDED',
        '이미 답이 난 초대입니다.',
      )
    }
    /* 🔴 **204 가 아니라 무른 초대를 돌려준다**(계약) — 삭제라기보다 상태
       전이라, 화면이 같은 파서로 읽는다. */
    const next: TeamInvitation = {
      ...iv,
      status: 'cancelled',
      responded_at: new Date().toISOString(),
    }
    invitations.set(invitationId, next)
    return next
  },

  async listMyInvitations(token) {
    const u = requireUser(token)
    /* 🔴 **아직 답 안 한 것만**(계약). 받는 사람은 그 팀 소속이 아니라 팀
       이름을 따로 읽을 길이 없어서 넉 칸이 함께 온다(CCC 53). */
    return [...invitations.values()]
      .filter((iv) => iv.invited_user_id === u.id && iv.status === 'pending')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((iv): ReceivedInvitation => {
        /* 🔴 **부른 팀에서 읽는다.** 전에는 넷을 전부 번개FC 로 박아 뒀는데,
           그러면 어느 팀이 불렀든 내 팀 이름이 찍혀 **자기가 자기를 부른 것**
           처럼 보인다. id 로 갈라야 화면이 실서버와 같은 것을 그린다. */
        const inviter = iv.team_id === INVITER_TEAM.id ? INVITER_TEAM : null
        const squad = iv.team_id === INVITER_TEAM.id ? inviterSquad : demoSquad
        return {
          ...iv,
          team_name: inviter?.name ?? '번개FC',
          team_region: inviter?.region ?? '서울 강남구',
          team_sport_code: inviter?.sport_code ?? 'football',
          // 스쿼드를 아직 안 만든 팀이면 `null` 이다 — 정상값이다.
          squad_public_slug: squad?.public_slug ?? null,
        }
      })
  },

  async acceptInvitation(token, invitationId) {
    return respondToInvitation(token, invitationId, 'accepted')
  },

  async rejectInvitation(token, invitationId) {
    /* 🔴 **거절은 실패가 아니다** — 200 이고 아무것도 안 바뀐 것이 맞는
       결과다(계약의 「하지 말 것」). */
    return respondToInvitation(token, invitationId, 'rejected')
  },

  async cancelMatch(token, matchId) {
    const u = requireUser(token)
    const at = DEMO_MATCHES.findIndex((m) => m.id === matchId)
    if (at === -1) throw new BackendError(404, 'MATCH_NOT_FOUND', '경기를 찾을 수 없습니다.')
    const match = DEMO_MATCHES[at]

    /* 🔴 **주최·상대 어느 쪽 주장이든**(계약, 2026-09-16에 넓어졌다). mock 은
       상대 팀 소속을 안 들고 있어서 주최 쪽만 실제로 밟아 볼 수 있다 — 그래도
       **주장이 아닌 경우는 막아야** 화면이 403 안내를 만들게 된다. */
    const mine = u.teams.find((t) => t.team_id === match.team_id)
    if (!mine || mine.role !== 'owner') {
      throw new BackendError(403, 'FORBIDDEN', '팀 주장만 경기를 취소할 수 있습니다.')
    }
    /* 🔴 **지난 경기는 못 무른다**(계약) — 이미 열린 경기를 「취소」하는 것은
       뜻이 없다. */
    if (new Date(match.played_at).getTime() <= Date.now()) {
      throw new BackendError(422, 'PAST_MATCH', '이미 지난 경기입니다.')
    }
    /* ⚠️ **`409 MATCH_HAS_APPLICATIONS` 는 여기서 못 낸다** — mock 에 지원
       (`match_application`) 이라는 개념 자체가 없다. 실서버에서는 DB 의
       RESTRICT 가 막아서 **지원이 하나라도 붙은 경기는 안 지워진다.**
       그래서 화면은 그 갈래를 mock 으로는 못 밟아 본다 — 대신 **서버가 준
       문구를 그대로 보여 주게** 해 두었고, 그쪽을 시험이 붙든다
       (`MatchWaiting.test.tsx` 의 409 시험). 화면에서 미리 막지 않는다:
       지원이 몇인지는 서버만 안다. */
    DEMO_MATCHES.splice(at, 1)
  },

  async createTeamMatch(token, teamId, { played_at, place, needs }) {
    const u = requireUser(token)
    const team = u.teams.find((t) => t.team_id === teamId)
    if (!team) throw new BackendError(404, 'TEAM_NOT_FOUND', '그 팀을 찾을 수 없습니다.')
    if (team.role !== 'owner') {
      throw new BackendError(403, 'FORBIDDEN', '주장만 경기를 등록할 수 있습니다.')
    }
    if (new Date(played_at).getTime() <= Date.now()) {
      throw new BackendError(422, 'PAST_MATCH', '지난 시각입니다.')
    }
    if (needs.length === 0) {
      throw new BackendError(422, 'VALIDATION_ERROR', '필요 포지션이 비어 있습니다.')
    }
    const seen = new Set<string>()
    for (const n of needs) {
      if (n.head_count < 1) {
        throw new BackendError(422, 'VALIDATION_ERROR', '인원은 1명 이상이어야 합니다.')
      }
      if (seen.has(n.position_code)) {
        throw new BackendError(422, 'DUPLICATE_POSITION', '같은 포지션을 두 번 적었습니다.')
      }
      seen.add(n.position_code)
      // 🔴 **그 팀 종목 안에서** 찾는다 — 야구 `C`(포수)와 농구 `C`(센터)가
      // 다른 것이라 코드만으로 찾으면 남의 종목 포지션이 통과한다.
      if (!positionLabel(team.sport_code, n.position_code)) {
        throw new BackendError(422, 'UNKNOWN_POSITION', '이 팀 종목에 없는 포지션입니다.')
      }
    }
    const match: Match = {
      id: `m${DEMO_MATCHES.length + 1}`,
      team_id: teamId,
      played_at,
      place,
      needs: needs.map((n) => ({
        ...n,
        position_label: positionLabel(team.sport_code, n.position_code) ?? n.position_code,
      })),
    }
    DEMO_MATCHES.push(match)
    return match
  },

  async searchMercenaryCandidates(token, { position_code, limit }) {
    requireUser(token)
    const candidates = DEMO_CANDIDATES[position_code] ?? []
    return candidates.slice(0, limit ?? 10)
  },

  async getSquad(token, teamId) {
    requireUser(token)
    // 🔴 아직 안 만들었으면 404 다 — 빈 스쿼드를 돌려주면 "만들지 않은 것"과
    // "비어 있는 것"이 화면에서 같아 보인다(계약 3-7절).
    if (!demoSquad || demoSquad.team_id !== teamId) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '스쿼드를 아직 만들지 않았습니다.')
    }
    return demoSquad
  },

  /* ── 경기 조건·지역·후보 (계약 3-13절, CCC 40번) ─────────────────── */

  async listRegions(token) {
    requireUser(token)
    return DEMO_REGIONS
  },

  async getTeamMatchPrefs(token, teamId) {
    requireUser(token)
    return teamPrefs.get(teamId) ?? { team_id: teamId, region_ids: [], slots: [] }
  },

  async putTeamMatchPrefs(token, teamId, { region_ids, slots }) {
    requireCaptain(requireUser(token), teamId)
    /* 🔴 **실서버처럼 막는다.** mock 이 너그러우면 배포에서만 터진다 —
       1.12 회차에 같은 원인으로 세 번 겪었다. */
    for (const id of region_ids) {
      if (!DEMO_REGIONS.some((r) => r.id === id)) {
        throw new BackendError(422, 'UNKNOWN_REGION', '그런 지역이 없습니다.')
      }
    }
    for (const s of slots) {
      if (s.weekday < 0 || s.weekday > 6 || s.start_time >= s.end_time) {
        throw new BackendError(422, 'INVALID_TIME_SLOT', '시간대가 올바르지 않습니다.')
      }
    }
    // 🔴 **통째로 교체**다(계약) — 부분 병합을 하지 않는다.
    const next = { team_id: teamId, region_ids: [...region_ids], slots: [...slots] }
    teamPrefs.set(teamId, next)
    return next
  },

  async getMyMatchPrefs(token) {
    const me = requireUser(token)
    return (
      memberPrefs.get(me.id) ?? {
        user_id: me.id,
        region_ids: [],
        slots: [],
        position_ids: [],
      }
    )
  },

  async putMyMatchPrefs(token, { region_ids, slots, position_ids }) {
    const me = requireUser(token)
    /* 🔴 **실서버처럼 막는다.** mock 이 너그러우면 배포에서만 터진다 —
       1.12 회차에 같은 원인으로 세 번 겪었다. */
    for (const id of region_ids) {
      if (!DEMO_REGIONS.some((r) => r.id === id)) {
        throw new BackendError(422, 'UNKNOWN_REGION', '그런 지역이 없습니다.')
      }
    }
    for (const id of position_ids) {
      if (!POSITIONS.some((p) => p.id === id)) {
        throw new BackendError(422, 'UNKNOWN_POSITION', '그런 포지션이 없습니다.')
      }
    }
    for (const s of slots) {
      if (s.weekday < 0 || s.weekday > 6 || s.start_time >= s.end_time) {
        throw new BackendError(422, 'INVALID_TIME_SLOT', '시간대가 올바르지 않습니다.')
      }
    }
    // 🔴 **통째로 교체**다(계약) — 부분 병합을 하지 않는다.
    const next = {
      user_id: me.id,
      region_ids: [...region_ids],
      slots: [...slots],
      position_ids: [...position_ids],
    }
    memberPrefs.set(me.id, next)
    return next
  },

  async listMatchCandidates(token, teamId) {
    requireUser(token)
    /* 🔴 **조건을 등록한 팀만** 후보가 된다(계약의 하드 필터) — 우리 팀이
       조건을 안 올리면 남의 목록에도 안 뜬다는 것이 그 규칙의 짝이다.
       여기서는 그 규칙을 흉내만 낸다: 우리가 등록하기 전엔 빈 목록이다. */
    const mine = teamPrefs.get(teamId)
    if (!mine || (mine.region_ids.length === 0 && mine.slots.length === 0)) return []
    return DEMO_MATCH_CANDIDATES
  },

  async getSquadBySlug(publicSlug) {
    // 🔴 `requireUser` 를 안 부른다 — 계약이 인증 없이 여는 경로다(SEC-005).
    // 🔴 **남의 팀 판도 찾는다** — 이 경로가 있는 이유가 그것이다(초대받은
    //    사람은 부른 팀 소속이 아니다).
    const found = [demoSquad, inviterSquad, rivalSquad].find((s) => s?.public_slug === publicSlug)
    if (!found) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '그런 스쿼드가 없습니다.')
    }
    return found
  },

  async createSquad(token, teamId) {
    requireUser(token)
    // 멱등이다 — 두 번 불러도 슬러그가 바뀌지 않는다.
    if (demoSquad && demoSquad.team_id === teamId) return demoSquad
    demoSquad = {
      id: 'sq1',
      team_id: teamId,
      public_slug: 'aB3xK9mQ2pL7vN4t',
      formation: null,
      members: [],
    }
    return demoSquad
  },

  async addSquadMember(token, teamId, { player_card_id, position_code, grid_col, grid_row }) {
    const u = requireUser(token)
    if (!demoSquad || demoSquad.team_id !== teamId) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '스쿼드를 아직 만들지 않았습니다.')
    }
    if (demoSquad.members.some((m) => m.player_card_id === player_card_id)) {
      throw new BackendError(409, 'ALREADY_ENLISTED', '이미 등재된 카드입니다.')
    }
    const label = positionLabel(teamSport(u, teamId) ?? '', position_code)
    if (!label) {
      throw new BackendError(422, 'UNKNOWN_POSITION', '이 종목에 없는 포지션입니다.')
    }
    const cell = checkCell(grid_col, grid_row)
    demoSquad = {
      ...demoSquad,
      members: [
        ...demoSquad.members,
        {
          id: `sm${demoSquad.members.length + 1}`,
          player_card_id,
          card_public_slug: 'hong-gildong-4f2a',
          nickname: '홍길동',
          position_code,
          position_label: label,
          ...cell,
        },
      ],
    }
    return demoSquad
  },

  async removeSquadMember(token, teamId, memberId) {
    requireUser(token)
    if (!demoSquad || demoSquad.team_id !== teamId) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '스쿼드를 아직 만들지 않았습니다.')
    }
    if (!demoSquad.members.some((m) => m.id === memberId)) {
      throw new BackendError(404, 'MEMBER_NOT_FOUND', '그 등재를 찾을 수 없습니다.')
    }
    demoSquad = { ...demoSquad, members: demoSquad.members.filter((m) => m.id !== memberId) }
    return demoSquad
  },

  async setSquadFormation(token, teamId, formation) {
    requireUser(token)
    if (!demoSquad || demoSquad.team_id !== teamId) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '스쿼드를 아직 만들지 않았습니다.')
    }
    /* 🔴 값 집합(`3:3`·`5:5`·`7:7`)을 **강제하지 않는다** — 계약이 길이만
       본다(판 크기가 늘 때 마이그레이션이 없도록). mock 이 더 좁게 굴면
       화면이 실물에서만 되는 값을 여기서 못 밟아 본다. */
    if (!formation || formation.length > 8) {
      throw new BackendError(422, 'VALIDATION_ERROR', 'formation 은 1~8자입니다.')
    }
    demoSquad = { ...demoSquad, formation }
    return demoSquad
  },

  async updateSquadMember(token, teamId, memberId, { position_code, grid_col, grid_row }) {
    const u = requireUser(token)
    if (!demoSquad || demoSquad.team_id !== teamId) {
      throw new BackendError(404, 'SQUAD_NOT_FOUND', '스쿼드를 아직 만들지 않았습니다.')
    }
    if (!demoSquad.members.some((m) => m.id === memberId)) {
      throw new BackendError(404, 'MEMBER_NOT_FOUND', '그 등재를 찾을 수 없습니다.')
    }
    const label = positionLabel(teamSport(u, teamId) ?? '', position_code)
    if (!label) {
      throw new BackendError(422, 'UNKNOWN_POSITION', '이 종목에 없는 포지션입니다.')
    }
    const cell = checkCell(grid_col, grid_row)
    demoSquad = {
      ...demoSquad,
      members: demoSquad.members.map((m) =>
        m.id === memberId ? { ...m, position_code, position_label: label, ...cell } : m,
      ),
    }
    return demoSquad
  },

  async listUsers(token, { q, page = 1, size = 20 }) {
    requireAdmin(token)
    let all = [...users.values()]
    if (q) {
      const needle = q.toLowerCase()
      all = all.filter(
        (u) => u.email.toLowerCase().includes(needle) || u.nickname.toLowerCase().includes(needle),
      )
    }
    const total = all.length
    const start = (page - 1) * size
    const items: AdminUser[] = all
      .slice(start, start + size)
      .map(({ id, email, nickname, created_at }) => ({ id, email, nickname, created_at }))
    return { items, total, page, size }
  },

  async getUserDetail(token, userId) {
    requireAdmin(token)
    const u = [...users.values()].find((u) => u.id === userId)
    if (!u) throw new BackendError(404, 'USER_NOT_FOUND', '회원을 찾을 수 없습니다.')
    const detail: AdminUserDetail = {
      id: u.id,
      email: u.email,
      nickname: u.nickname,
      created_at: u.created_at,
      // mock 은 나간 소속을 따로 기억하지 않는다 — 지금 소속만 left_at: null 로 보여준다.
      teams: u.teams.map((t) => ({ ...t, left_at: null })),
      has_card: u.email === DEMO_EMAIL,
    }
    return detail
  },

  async forceDeleteUser(token, userId) {
    requireAdmin(token)
    const entry = [...users.entries()].find(([, u]) => u.id === userId)
    if (!entry) throw new BackendError(404, 'USER_NOT_FOUND', '회원을 찾을 수 없습니다.')
    users.delete(entry[0])
  },

  async listAdminVideos(token, user) {
    requireAdmin(token)
    const needle = user.trim().toLowerCase()
    const found = [...users.values()].find(
      (u) => u.id === user.trim() || u.email.toLowerCase() === needle,
    )
    if (!found) throw new BackendError(404, 'USER_NOT_FOUND', '해당 사용자를 찾을 수 없습니다.')
    // mock 은 단일 세입자다 — DEMO_VIDEOS 가 곧 그 사람의 영상 전부다.
    const items: AdminVideoRow[] = DEMO_VIDEOS.map((v) => ({
      id: v.id,
      sport_code: v.sport_code,
      original_filename: null,
      storage_key: v.storage_key,
      created_at: v.created_at,
      kept: true,
      is_public: v.is_public,
      passed: v.passed,
      reject_reason: v.reject_reason,
      analysis_status: v.analysis_status,
      // mock 에는 실패 사유를 안 담아 뒀다 — 실물처럼 하나 꾸며서 화면 갈래를 밟아 본다.
      analysis_failure_reason:
        v.analysis_status === 'failed'
          ? '품질 게이트 미달: 유효 프레임 비율이 기준보다 낮습니다.'
          : null,
      report_prefix: `reports/${found.id}/${v.id}/`,
    }))
    return { user_id: found.id, nickname: found.nickname, email: found.email, items }
  },

  /* ── 지인 · 알림 (계약 3-12절, CCC 37번) ──────────────────────────────
   *
   * 🔴 **이 명단은 mock 에만 있다.** 전에는 같은 사람들이 `SquadFriends.tsx`
   * 안에 박혀 있었다 — 화면이 목록을 들고 있으면 `USE_MOCK=0` 으로 바꿔도
   * 가짜가 그대로 나온다. 여기로 내리면 스위치 하나로 진짜 사용자가 나온다.
   */

  async searchUsers(token, q) {
    const me = requireUser(token)
    const needle = q.trim().toLowerCase()
    // 🔴 빈 질의는 **빈 결과**다 — 계약의 `q` 는 필수고, 서버는 전체 명단을
    // 주는 경로가 아니다. 여기서 전부 돌려주면 화면이 "목록을 받는다"고
    // 잘못 배우고, 진짜 백엔드에 붙는 날 빈 화면이 된다.
    if (!needle) return []
    /* 🔴 **검색을 끈 사람은 빠진다**(계약 3-12절). mock 에서 남의 스위치는
       모르지만 **내 것은 안다** — 내가 껐는데 내가 검색되면 스위치가 도는지
       확인할 길이 없다(본인 제외 규칙에 이미 걸리지만, 둘은 다른 이유다). */
    return DEMO_DIRECTORY.filter(
      (p) => p.id !== me.id && p.nickname.toLowerCase().includes(needle),
    ).slice(0, 20)
  },

  async listContacts(token) {
    const me = requireUser(token)
    const items: Contact[] = []
    for (const c of contacts.values()) {
      if (!c.accepted_at) continue
      const iAmRequester = c.requester_user_id === me.id
      if (!iAmRequester && c.target_user_id !== me.id) continue
      const otherId = iAmRequester ? c.target_user_id : c.requester_user_id
      items.push({
        contact_id: c.id,
        user_id: otherId,
        nickname: DEMO_DIRECTORY.find((p) => p.id === otherId)?.nickname ?? '알 수 없음',
        // 🔴 **내가 신청자일 때만** 준다(계약) — 상대 시점에서는 늘 null 이다.
        note: iAmRequester ? c.note : null,
        accepted_at: c.accepted_at,
      })
    }
    return { items }
  },

  async listContactRequests(token) {
    const me = requireUser(token)
    return [...contacts.values()].filter((c) => !c.accepted_at && c.target_user_id === me.id)
  },

  async requestContact(token, { target_user_id, note }) {
    const me = requireUser(token)
    if (target_user_id === me.id) {
      throw new BackendError(422, 'CANNOT_REQUEST_SELF', '자기 자신에게는 신청할 수 없습니다.')
    }
    if (!DEMO_DIRECTORY.some((p) => p.id === target_user_id)) {
      throw new BackendError(404, 'USER_NOT_FOUND', '사용자를 찾을 수 없습니다.')
    }
    // 🔴 **방향을 안 본다** — 상대가 먼저 보낸 신청이 있어도 중복이다(계약).
    const dup = [...contacts.values()].some(
      (c) =>
        (c.requester_user_id === me.id && c.target_user_id === target_user_id) ||
        (c.requester_user_id === target_user_id && c.target_user_id === me.id),
    )
    if (dup) {
      throw new BackendError(409, 'ALREADY_REQUESTED', '이미 신청했거나 이미 지인입니다.')
    }
    const made: ContactRequest = {
      id: `ct${contacts.size + 1}`,
      requester_user_id: me.id,
      target_user_id,
      note: note ?? null,
      accepted_at: null,
      created_at: new Date().toISOString(),
    }
    contacts.set(made.id, made)
    notifications.push({
      id: `nt${notifications.length + 1}`,
      type: 'contact_request',
      actor_user_id: me.id,
      subject_type: 'user_contact',
      subject_id: made.id,
      read_at: null,
      created_at: made.created_at,
      // 받는 사람 — 계약 응답에는 없다(내 알림만 오므로). mock 은 한 통에
      // 다 담아 두고 읽을 때 걸러야 해서 따로 든다.
      _to: target_user_id,
    })
    return made
  },

  async acceptContact(token, contactId) {
    const me = requireUser(token)
    const found = contacts.get(contactId)
    if (!found) throw new BackendError(404, 'CONTACT_NOT_FOUND', '신청을 찾을 수 없습니다.')
    if (found.target_user_id !== me.id) {
      throw new BackendError(403, 'FORBIDDEN', '내가 대상인 신청만 수락할 수 있습니다.')
    }
    if (found.accepted_at) {
      throw new BackendError(409, 'ALREADY_ACCEPTED', '이미 수락한 신청입니다.')
    }
    const next = { ...found, accepted_at: new Date().toISOString() }
    contacts.set(contactId, next)
    notifications.push({
      id: `nt${notifications.length + 1}`,
      type: 'contact_accepted',
      actor_user_id: me.id,
      subject_type: 'user_contact',
      subject_id: contactId,
      read_at: null,
      created_at: next.accepted_at!,
      _to: found.requester_user_id,
    })
    return next
  },

  async listNotifications(token, unreadOnly) {
    const me = requireUser(token)
    return notifications
      .filter((n) => n._to === me.id && (!unreadOnly || !n.read_at))
      .map(stripTo)
      .reverse() // 최신순
      .slice(0, 50)
  },

  async readNotification(token, notificationId) {
    const me = requireUser(token)
    const found = notifications.find((n) => n.id === notificationId && n._to === me.id)
    if (!found) {
      throw new BackendError(404, 'NOTIFICATION_NOT_FOUND', '알림을 찾을 수 없습니다.')
    }
    // 멱등이다 — 이미 읽었어도 200 이고 시각을 덮지 않는다.
    found.read_at ??= new Date().toISOString()
    return stripTo(found)
  },

  /* ── 팀 대 팀 경기 신청 (계약 3-15절, CCC 42번) ─────────────────────── */

  /* ── 표시 등급 · 추천 후보 (계약 3-6·3-16절, CCC 43·44번) ──────────────
   *
   * 🔴 **경계를 여기서 긋는다** — 진짜 서버가 Wilson 신뢰구간으로 계산하는
   * 자리다. mock 은 그 결과만 흉내 내고, **화면은 어느 쪽이든 받아 쓰기만
   * 한다**(그것이 25·26번의 「하지 말 것」이다).
   *
   * 🔴 `provisional: true` 를 **일부러 섞어 둔다** — 「검수 전」 배지가 개발
   * 중에 한 번도 안 뜨면, 정상호가 조건으로 단 그 표시가 진짜 서버에 붙는 날
   * 없다는 것을 알게 된다(팀 매칭 mock 이 5:5 만 채웠던 것과 같은 함정).
   */

  /* ── 팀 만들기 · 나가기 (계약 3-3절) ──────────────────────────────── */

  async createTeam(token, { name, region, sport_code }) {
    const u = requireUser(token)
    if (!name.trim() || !region.trim()) {
      throw new BackendError(422, 'VALIDATION_ERROR', '이름과 지역이 필요합니다.')
    }
    /* 🔴 **모르는 종목은 서버처럼 거절한다**(2026-09-16). 전에는 무엇이든
       받아서, `futsal` 을 보내던 팀 만들기가 **개발에서만 돌고 배포에서
       `422 UNKNOWN_SPORT` 로 죽었다**(사용자가 겪음). mock 이 계약보다
       너그러우면 그 차이는 배포에서만 드러난다 — `PATCH /me` 의 `nickname`
       과 같은 함정이라 같은 방식으로 막는다. */
    if (!SPORT_CODES.includes(sport_code)) {
      throw new BackendError(422, 'UNKNOWN_SPORT', '등록되지 않은 종목 코드입니다.')
    }
    const id = `team-${users.size}-${u.teams.length + 1}`
    // 🔴 **만든 사람이 주장으로 함께 들어간다**(계약) — 그래야 `GET /me` 의
    //    `teams` 에 바로 잡히고 홈 스쿼드 판이 그 팀을 읽는다.
    const next: User = {
      ...u,
      teams: [
        ...u.teams,
        {
          team_id: id,
          name: name.trim(),
          region: region.trim(),
          sport_code,
          role: 'owner',
          joined_at: new Date().toISOString(),
        },
      ],
    }
    users.set(token, next)
    return {
      id,
      name: name.trim(),
      region: region.trim(),
      sport_code,
      members: [
        {
          user_id: u.id,
          nickname: u.nickname,
          role: 'owner',
          joined_at: new Date().toISOString(),
          player_card_id: null,
          card_public_slug: null,
        },
      ],
    } satisfies TeamDetail
  },

  async updateTeam(token, teamId, input) {
    const u = requireUser(token)
    /* 🔴 **주장만**(계약) — `requireCaptain` 이 없는 팀은 404, 구성원은 403 을
       낸다. 화면은 애초에 주장에게만 단추를 내지만, 여기서도 막아야 mock 이
       계약과 같은 것을 거절한다. */
    requireCaptain(u, teamId)

    /* 🔴 **`null` 은 422 다 — 조용히 무시하지 않는다**(계약의 「하지 말 것」).
       둘 다 NOT NULL 이라 「지우기」가 없다. 여기서 그냥 건너뛰면 화면은
       200 을 받고 **아무것도 안 바뀐 것을 성공으로** 읽는다 — 호칭 저장이
       실서버에서 정확히 그렇게 실패했다(2026-09-16, `extra='ignore'`).
       타입에는 `null` 이 없지만 BFF 를 거치지 않고 들어올 수 있어 실제로 본다. */
    for (const key of ['name', 'region'] as const) {
      if ((input as Record<string, unknown>)[key] === null) {
        throw new BackendError(422, 'VALIDATION_ERROR', `${key} 는 비울 수 없습니다.`)
      }
    }

    const team = u.teams.find((t) => t.team_id === teamId)!
    const name = input.name === undefined ? team.name : input.name.trim()
    const region = input.region === undefined ? team.region : input.region.trim()
    if (!name || !region) {
      throw new BackendError(422, 'VALIDATION_ERROR', '이름과 지역이 필요합니다.')
    }

    /* 🔴 **`sport_code` 는 안 받는다** — 본문에 자리가 없어 서버가 무시한다.
       받는 시늉을 하면 개발에서만 종목이 바뀌어 보인다. */
    users.set(token, {
      ...u,
      teams: u.teams.map((t) => (t.team_id === teamId ? { ...t, name, region } : t)),
    })
    return {
      id: teamId,
      name,
      region,
      sport_code: team.sport_code,
      members: [
        {
          user_id: u.id,
          nickname: u.nickname,
          role: 'owner',
          joined_at: team.joined_at,
          player_card_id: null,
          card_public_slug: null,
        },
      ],
    } satisfies TeamDetail
  },

  /**
   * **카드 사진 올릴 자리** — mock 은 S3 가 없으니 흉내만 낸다.
   *
   * 🔴 **계약보다 너그럽게 두지 않는다**(1.12 의 「mock 이 실서버보다
   * 너그러우면 배포에서만 터진다」). 서버가 받는 타입 셋만 받고, 나머지는
   * 실서버와 같은 `422 UNSUPPORTED_PHOTO_TYPE` 로 막는다.
   *
   * ⚠️ 여기서 주는 `upload_url` 은 **가짜다.** 화면은 올리기 실패를 견뎌야
   * 하고(사진 없는 카드로 떨어진다), 그 갈래를 로컬에서 밟게 하려는 것이다.
   */
  async createCardPhotoUploadUrl(token, contentType) {
    const u = requireUser(token)
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[
      contentType
    ]
    if (!ext) {
      throw new BackendError(
        422,
        'UNSUPPORTED_PHOTO_TYPE',
        '사진으로 올릴 수 없는 형식입니다.',
      )
    }
    const key = `cards/photos/${u.id}/${Math.random().toString(16).slice(2, 10)}.${ext}`
    return { upload_url: `https://mock.invalid/put/${key}`, storage_key: key, expires_in: 900 }
  },

  async leaveTeam(token, teamId, memberId) {
    const u = requireUser(token)
    const mine = u.teams.find((t) => t.team_id === teamId)
    if (!mine) throw new BackendError(404, 'NOT_A_MEMBER', '그 팀의 구성원이 아닙니다.')
    /* 🔴 **마지막 주장은 못 나간다**(계약). mock 에는 나 혼자뿐이라 주장이면
       늘 마지막이다 — 그 갈래를 실제로 밟아 볼 수 있어야 화면이 409 안내를
       만들게 된다. */
    if (mine.role === 'owner' && memberId === u.id) {
      throw new BackendError(409, 'LAST_OWNER', '마지막 주장은 팀을 나갈 수 없습니다.')
    }
    users.set(token, { ...u, teams: u.teams.filter((t) => t.team_id !== teamId) })
  },

  /**
   * **팀 해체** — 계약 3-3절. 주장만, `204`.
   *
   * 🔴 **계약보다 너그럽게 두지 않는다**(1.12의 「mock 이 실서버보다 너그러우면
   * 배포에서만 터진다」). 주장이 아니면 `403`, 이미 없는 팀이면 `404` 다.
   *
   * ⚠️ 해체된 팀을 **읽는** 갈래(`disbanded_at` 이 찬 200)는 흉내 내지 않는다 —
   * mock 은 소속 목록에서 빼기만 한다. 화면이 밟는 길은 「해체하면 목록에서
   * 사라진다」까지이고, 남은 기록을 읽는 자리는 아직 없다.
   */
  async disbandTeam(token, teamId) {
    const u = requireUser(token)
    const mine = u.teams.find((t) => t.team_id === teamId)
    if (!mine) throw new BackendError(404, 'TEAM_NOT_FOUND', '그런 팀이 없습니다.')
    if (mine.role !== 'owner') {
      throw new BackendError(403, 'FORBIDDEN', '주장만 팀을 해체할 수 있습니다.')
    }
    users.set(token, { ...u, teams: u.teams.filter((t) => t.team_id !== teamId) })
  },

  async getCardGrade(token, cardPublicSlug) {
    requireUser(token)
    const found = DEMO_CANDIDATE_POOL.find((c) => c.card_public_slug === cardPublicSlug)
    // 모르는 슬러그는 **404 가 아니라 빈 등급**이다 — 계약이 「대표 영상이
    // 없거나 분석 전」을 `null` 로 내기로 했고, 슬러그가 없는 것도 화면에서는
    // 같은 뜻이다(보여 줄 등급이 없다).
    // 불릿도 **후보 목록과 같은 값**이다(CCC 56) — 두 자리가 갈리면 안 된다.
    return {
      grade: found?.grade ?? null,
      provisional: found?.provisional ?? null,
      notes: found?.notes ?? null,
    }
  },

  async listSquadCandidates(token, teamId, { position_code, grade }) {
    const u = requireUser(token)
    if (!u.teams.some((t) => t.team_id === teamId)) {
      throw new BackendError(403, 'FORBIDDEN', '그 팀 소속이 아닙니다.')
    }
    const pool = DEMO_CANDIDATES_BY_POSITION[position_code] ?? []
    if (!grade || grade === 'any') return pool
    return pool.filter((c) => c.grade === grade)
  },

  async requestTeamMatch(token, teamId, { target_team_id, played_at, place }) {
    const me = requireUser(token)
    requireCaptain(me, teamId)
    if (target_team_id === teamId) {
      throw new BackendError(422, 'CANNOT_REQUEST_SELF', '같은 팀에는 걸 수 없습니다.')
    }
    if (new Date(played_at).getTime() < Date.now()) {
      throw new BackendError(422, 'PAST_MATCH', '지난 시각으로는 걸 수 없습니다.')
    }
    const made: TeamMatchRequest = {
      id: `tmr${teamMatchRequests.size + 1}`,
      requester_team_id: teamId,
      target_team_id,
      proposed_played_at: played_at,
      proposed_place: place,
      status: 'pending',
      created_at: new Date().toISOString(),
      responded_at: null,
      match_id: null,
      /* 건 쪽은 나다 — 내 팀 이름을 싣는다. 받는 쪽은 mock 이 그 팀을 안
         들고 있어 `null` 이고, 그것도 **정상값**이다(옛 응답과 같은 모양). */
      requester_team_name: me.teams.find((t) => t.team_id === teamId)?.name ?? null,
      requester_team_region: me.teams.find((t) => t.team_id === teamId)?.region ?? null,
      target_team_name: null,
      target_team_region: null,
      /* 건 쪽(나)의 판은 안다. 받는 쪽은 mock 이 그 팀을 안 들고 있어
         `null` 이고 그것도 정상이다 — 스쿼드를 안 만든 팀과 같은 갈래다. */
      requester_squad_public_slug: demoSquad?.public_slug ?? null,
      target_squad_public_slug:
        target_team_id === INVITER_TEAM.id ? inviterSquad.public_slug : null,
    }
    teamMatchRequests.set(made.id, made)
    /* 🔴 **알림은 상대 팀 주장에게 간다** — mock 에는 그 사람이 없으므로 아무
       데도 안 쌓인다. 내 화면의 빨간 점은 **받은 신청**(아래 seed)이 켠다.
       여기서 나에게 알림을 만들면 내가 건 신청을 내가 받은 것처럼 보인다. */
    return made
  },

  async listTeamMatchRequests(token, teamId) {
    const me = requireUser(token)
    requireCaptain(me, teamId)
    refreshSoonSeed()
    return [...teamMatchRequests.values()]
      .filter((r) => r.requester_team_id === teamId || r.target_team_id === teamId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },

  async acceptTeamMatch(token, teamId, requestId) {
    const me = requireUser(token)
    requireCaptain(me, teamId)
    const found = teamMatchRequests.get(requestId)
    if (!found || found.target_team_id !== teamId) {
      throw new BackendError(404, 'TEAM_MATCH_REQUEST_NOT_FOUND', '신청을 찾을 수 없습니다.')
    }
    if (found.status !== 'pending') {
      throw new BackendError(
        409,
        'TEAM_MATCH_REQUEST_ALREADY_RESPONDED',
        '이미 응답한 신청입니다.',
      )
    }
    const now = new Date().toISOString()
    const next: TeamMatchRequest = {
      ...found,
      status: 'accepted',
      responded_at: now,
      match_id: `m-tmr-${requestId}`,
    }
    teamMatchRequests.set(requestId, next)
    /* 🔴 **이중 예약을 막는다**(계약) — 수락되는 순간 두 팀 각각의 다른
       `pending` 을 전부 `cancelled` 로 정리한다. 화면이 막을 일이 아니다. */
    for (const [id, r] of teamMatchRequests) {
      if (id === requestId || r.status !== 'pending') continue
      const touches = [r.requester_team_id, r.target_team_id]
      if (touches.includes(found.requester_team_id) || touches.includes(found.target_team_id)) {
        teamMatchRequests.set(id, { ...r, status: 'cancelled', responded_at: now })
      }
    }
    // 신청 팀 주장에게 알림 — mock 에서는 내가 양쪽을 다 볼 수 없으므로,
    // **내가 건 신청이 수락된 경우에만** 내 알림 통에 쌓인다.
    if (found.requester_team_id === teamId) {
      pushNotification(me.id, 'team_match_accepted', requestId)
    }
    return next
  },

  async rejectTeamMatch(token, teamId, requestId) {
    const me = requireUser(token)
    requireCaptain(me, teamId)
    const found = teamMatchRequests.get(requestId)
    if (!found || found.target_team_id !== teamId) {
      throw new BackendError(404, 'TEAM_MATCH_REQUEST_NOT_FOUND', '신청을 찾을 수 없습니다.')
    }
    if (found.status !== 'pending') {
      throw new BackendError(
        409,
        'TEAM_MATCH_REQUEST_ALREADY_RESPONDED',
        '이미 응답한 신청입니다.',
      )
    }
    const next: TeamMatchRequest = {
      ...found,
      status: 'rejected',
      responded_at: new Date().toISOString(),
    }
    teamMatchRequests.set(requestId, next)
    return next
  },

  async cancelTeamMatch(token, teamId, requestId) {
    const me = requireUser(token)
    requireCaptain(me, teamId)
    const found = teamMatchRequests.get(requestId)
    if (!found || found.requester_team_id !== teamId) {
      throw new BackendError(404, 'TEAM_MATCH_REQUEST_NOT_FOUND', '신청을 찾을 수 없습니다.')
    }
    if (found.status !== 'pending') {
      throw new BackendError(
        409,
        'TEAM_MATCH_REQUEST_ALREADY_RESPONDED',
        '이미 응답한 신청입니다.',
      )
    }
    const next: TeamMatchRequest = {
      ...found,
      status: 'cancelled',
      responded_at: new Date().toISOString(),
    }
    teamMatchRequests.set(requestId, next)
    return next
  },
}
