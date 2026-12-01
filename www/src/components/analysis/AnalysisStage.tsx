'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiErrorMessage, apiPost } from '@/lib/api/client'
import AnalysisChat from '@/components/analysis/AnalysisChat'
import FigureBackground from '@/components/FigureBackground'
import { useHideChrome, useLeaving } from '@/lib/pageTransition'
import type { Box } from '@/lib/box'
import { smoothStep } from '@/lib/smoothBox'
import { DEFAULT_SPORT, SPORT_CODE, type SportKey } from '@/lib/sports'
import { FOCUS } from '@/lib/rubricFocus'
import { uploadClip, type ClipSubject } from '@/lib/uploadClip'
import { duplicateNotice } from '@/lib/duplicateNotice'
import { fetchReport, type ReportResult } from '@/lib/savedReports'
import { ANALYSIS_STEPS as STEPS, FINISH_STEP_MS } from '@/lib/analysisSteps'
import ReportView from '@/components/analysis/ReportView'
import { isSamePerson, smoothPose, type Point } from '@/lib/pose'
import { posePaths, toViewBox } from '@/lib/poseDraw'
import ComparePlayer from '@/components/analysis/ComparePlayer'
import CompareMoments from '@/components/analysis/CompareMoments'
import CompareSummary from '@/components/analysis/CompareSummary'
import { shouldMirror } from '@/lib/motion/align'
import { detectMoments } from '@/lib/motion/moments'
import { getMotion } from '@/lib/motion/source'
import { buildSummaryRequest } from '@/lib/motion/summaryContract'
import type { Leg, MomentKey, Moments, Motion } from '@/lib/motion/types'
import {
  detectPeople,
  refinePose,
  warmUpDetector,
  warmUpRefine,
} from '@/lib/personDetector'
import {
  createPersonTracker,
  othersOf,
  snapToDetection,
  type PersonTracker,
} from '@/lib/personTrack'

/**
 * 영상 분석 화면 — **화면 한 장을 통째로 쓴다.**
 *
 * 연출 순서(사용자가 고른 흐름):
 *
 * ```
 *  들어오면       왼쪽에서 검은 판이 밀려 들어온다(헤더의 카드와 같이).
 *                 배경 사진은 **그만큼 오른쪽으로** 비켜 준다(레퍼런스: Grenada).
 *  영상을 놓으면   **그 판 안에서 먼저 재생된다.** 아래에 '분석 시작하기'.
 *  시작을 누르면   **먼저 나갈 것들이 나간다.** 제목 · 설명은 왼쪽으로, 시작
 *                 버튼은 아래로, 헤더는 들어온 방향 그대로, 배경 사진 · 큰
 *                 글자는 오른쪽으로.
 *  그 다음         **판이 화면 폭까지 자란다**(창 틀도 같이). 살짝 넘겼다
 *                 돌아오는 곡선이라 쫀득하게 늘어난다.
 *  다 자라면      오른쪽에서 리포트 · 대화 판이 떠오른다.
 *
 * 🔴 두 단계를 CSS 지연으로만 나누지 않고 상태(`grown`)로 나눈 이유: 자라는
 * 순간 제목 · 설명이 **흐름에서 빠져야** 창 틀이 그 키를 가져가는데, `position`
 * 은 전이가 안 되어 지연을 못 준다. 상태로 끊어야 그 순간을 정할 수 있다.
 *
 * 🔴 판의 폭(`--ss-shot-panel-w`)이 이 연출의 **하나뿐인 손잡이**다. 판은 그
 * 값으로 넓어지고, 배경 사진 · 흐림 막 · 오려 낸 그림자는 그 값만큼 오른쪽으로
 * 비켜선다. 시작하면 그 값이 화면 폭이 되므로 **한 번에 다 맞아 떨어진다** —
 * 자라는 것과 밀려나는 것을 따로 맞출 필요가 없다.
 *
 * 🔴 고르자마자 시작하지 않는다(사용자 요청) — 잘못 고른 영상을 되돌릴 자리가
 * 없어진다. 판 안에서 확인하고 **직접 시작을 눌러야** 넘어간다.
 * ```
 *
 * 🔴 **자리를 바꾸는 것은 전부 `transform` 이다**(`left`·`width` 가 아니라).
 * 화면 절반을 옮기는 움직임이라 레이아웃을 다시 계산하게 두면 프레임이 떨어진다.
 * 그래서 판들은 늘 DOM 에 있고 밖으로 밀어 둔 것뿐이다 — 상태에 따라 붙였다
 * 뗐다 하면 나타날 때마다 애니메이션의 시작 프레임이 튄다.
 *
 * ⚠️ **파이프라인이 아직 없다.** 계약(api-contract.md 3-1)에 영상 등록과 결과
 * **적재**만 있고, 선수가 자기 리포트를 보는 경로는 "화면이 정해진 뒤에 낸다"고
 * 미뤄져 있다. 업로드 전송 경로도 객체 저장소가 정해지지 않아 없다(5장 ASM-003).
 * 그래서 **서버로 나가는 것이 하나도 없다** — 고른 영상은 브라우저 안에서만
 * 재생하고(`URL.createObjectURL`), 진행과 리포트는 자리 표시다.
 */

/**
 * 들어오고 이만큼 뒤에 왼쪽 판이 밀려 들어온다.
 *
 * 🔴 **내 프로필 카드가 나오기 시작하는 순간**이다(사용자 요청) —
 * `globals.css` 의 `[data-enter='true'] .ss-home-profile` 이 갖는 지연과 **같은
 * 값**이라야 둘이 한 몸으로 움직인다. 그 값을 고치면 여기도 같이 고칠 것.
 *
 * 한때 카드가 **다 도착한** 뒤(120 + 1150 = 1270ms)로 뒀는데, 헤더가 멎고 나서
 * 판이 따로 들어와 두 동작으로 읽혔다.
 */
const PANEL_IN_MS = 120

/**
 * 큰 글자(VIDEO / ANALYSIS / AGENT)가 나타나기 시작하는 시각 — 판이 들어오고
 * **사진이 다 비켜선 뒤**다.
 *
 * 🔴 이 기다림을 CSS 지연이 아니라 상태로 둔 이유: 같은 규칙이 **되돌아올 때도**
 * 쓰이는데, 그때는 사진을 기다릴 필요가 없다. 지연에 넣어 두면 닫고 나서
 * 글자만 1초 뒤에 나타난다. `globals.css` 의 `--ss-shot-dur` 와 같은 값이다.
 */
const MARK_IN_MS = PANEL_IN_MS + 900

/** 나갈 것들이 다 빠지고 판이 자라기 시작하기까지. */
const GROW_MS = 420

/** 판이 다 자란 뒤 오른쪽 판이 떠오르기까지(시작을 누른 시점 기준). */
const SIDE_IN_MS = 1320

/**
 * 닫을 때 판이 줄고 사진이 돌아오는 데 걸리는 시간. 그 뒤에야 나머지가
 * 다시 나타난다 — 들어갈 때의 순서를 그대로 되감는다(사용자 요청).
 * `--ss-shot-dur`(900ms)보다 조금 짧게 잡아 두 단계가 살짝 겹치게 한다.
 */
const SHRINK_MS = 820

/**
 * 종목.
 *
 * 🔴 **에이전트가 종목을 알아야 세세하게 본다**(정상호 · 사용자 전달). 루브릭이
 * 종목마다 다르므로 영상만 받아서는 "무엇에 비추어 볼지"가 정해지지 않는다.
 * 지금은 **축구 하나라 묻지 않는다**(`DEFAULT_SPORT`, 미결 ho 39번) — 종목을
 * 되살리면 고르는 자리도 같이 되살려야 다른 종목 영상이 축구 루브릭으로
 * 조용히 채점되지 않는다.
 *
 * ⚠️ 계약(api-contract.md 3-1)의 영상 등록에 **종목 필드가 아직 없다.** 지금은
 * 화면 안에만 있고 서버로 나가지 않는다 — 리포트 조회 규격을 낼 때 같이 낸다.
 */
/* 정의는 `lib/sports.ts` 에 있다 — 내 프로필의 업로드와 **같은 목록**을 쓴다. */

/**
 * 분석 대상(선수)을 묶은 네모. 0~1 정규화 좌표다.
 *
 * 🔴 **누구를 볼지 사람이 정한다.** 검출기는 사람을 여럿 찾아내고(`pose.py` 의
 * RT-DETR), 지금은 그중 **가장 큰 박스**를 자동으로 고른다(`_largest_person_box`)
 * — 카메라에 가까운 사람일 뿐 분석하고 싶은 사람이라는 보장이 없다.
 *
 * 🔴 이건 미결 8번("분석 대상 selector 미확정")을 **우회가 아니라 해소**한다.
 * 그 항목의 결론이 "continuity 는 처음 잡은 대상이 맞으면 이기고 틀리면 진다"
 * 인데, 사람이 첫 프레임에서 찍어 주면 그 전제가 늘 참이 된다.
 *
 * ⚠️ 계약(`POST /api/v1/videos`)에 아직 이 필드가 없다. 붙일 자리는 정해져
 * 있다 — `side`(던지는 팔 · 차는 발)가 "자동 판별이 신뢰할 수 없어 사람이
 * 지정할 수 있게 열어 둔" 필드이고, 없으면 자동 판별로 떨어진다. 대상자도
 * 같은 규칙으로 그 옆에 붙이면 된다.
 */
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/**
 * 오버레이 기준 좌표를 **영상 그림 안** 좌표로 옮긴다.
 *
 * 🔴 둘은 같지 않다. `<video>` 는 `object-fit: contain` 이라 상자 비율과 영상
 * 비율이 다르면 위아래(또는 좌우)에 **레터박스 여백**이 생긴다. 그 여백까지
 * 포함한 좌표를 그대로 보내면 에이전트가 원본 프레임에서 엉뚱한 자리를 본다 —
 * 세로 영상일수록 크게 어긋난다.
 */
function toVideoBox(box: Box, el: HTMLElement, video: HTMLVideoElement | null): Box {
  const r = el.getBoundingClientRect()
  const vw = video?.videoWidth ?? 0
  const vh = video?.videoHeight ?? 0
  if (!vw || !vh || !r.width || !r.height) return box
  // 상자 안에서 영상 그림이 차지하는 비율과, 한쪽에 남는 여백.
  const scale = Math.min(r.width / vw, r.height / vh)
  const cw = (vw * scale) / r.width
  const ch = (vh * scale) / r.height
  const ox = (1 - cw) / 2
  const oy = (1 - ch) / 2
  const x1 = clamp01((box.x - ox) / cw)
  const y1 = clamp01((box.y - oy) / ch)
  const x2 = clamp01((box.x + box.w - ox) / cw)
  const y2 = clamp01((box.y + box.h - oy) / ch)
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/* `toVideoBox` 의 짝(영상 안 → 오버레이 좌표)과 뼈대 그리기는 `lib/poseDraw.ts` 에
   있다 — 비교 칸의 선수 영상(`ComparePlayer`)과 같은 셈을 나눠 쓴다. */

/** 0:07 꼴로. 리포트의 '이렇게 본 장면' 과 같은 표기다. */
function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const r = Math.floor(sec % 60)
  return `${m}:${String(r).padStart(2, '0')}`
}


/** 이보다 작게 그은 것은 실수로 본다(오버레이 폭 · 키 대비). */
const MIN_BOX = 0.04

/**
 * 축소본의 가로 픽셀.
 *
 * 🔴 160 에서 **256 으로 올렸다.** 160 이면 멀리 있는 사람이 20px 남짓이라
 * 무늬라고 할 것이 남지 않는다 — 네모가 사람을 놓치던 원인 중 하나였다.
 * 훑는 비용은 후보 수(≈1500)에만 걸리고 이 값에는 거의 안 걸린다.
 */
const TRACK_W = 256

/**
 * 따라가기를 다시 재는 **최소** 간격.
 *
 * 검출 한 장이 이보다 오래 걸리면 그 시간이 곧 간격이 된다 — 겹쳐 돌리지
 * 않는다(`busy`). 사람이 잠깐 안 잡혀도 검출은 화면 전체를 보므로 다음 장에서
 * 다시 잡힌다. 무늬 따라가기 때처럼 간격이 곧 실패로 이어지지 않는다.
 */
const TRACK_MS = 70

/**
 * 진행 단계는 `lib/analysisSteps.ts` 에 있다 — **실제 분석 순서**이고, 칸마다
 * **평소 걸리는 시간**으로 넘어간다(2026-09-15, 사용자 요청). 전에는 제안서의
 * 단계 이름(「전처리」·「근거 검증」 — 따로 있지 않은 단계)을 1.1초씩 넘겼다.
 *
 * 🔴 칸이 넘어가는 것은 여전히 **추정**이다. 실제로 끝났는지는 아래 `POLL_MS`
 * 로 서버에 물어서만 알고, 타이머는 마지막 칸에서 멈춘다(2026-09-11, 사용자
 * 지적) — 다 채우는 것 자체가 「끝났다」는 뜻이 되면 서버는 아직 도는데 화면만
 * 리포트 판으로 넘어간다.
 */

/**
 * 리포트가 됐는지 서버에 다시 물어보는 간격 — **진행 체크리스트가 실제로
 * 진행되는 근거**다(2026-09-11, 사용자 요청). 올리자마자 100% 헛걸음일
 * 것이 뻔하니 첫 확인도 이 간격만큼 늦춘다.
 *
 * 🔴 워커가 단계별(받기 · 측정 · 판정 · 저장)로 무엇을 하고 있는지 중간
 * 보고하는 경로는 아직 없다(`agent/scripts/worker.py` 는 자식 프로세스의
 * 종료 코드와 `result.json` 만 본다 — 정상호 담당, `agent/CLAUDE.md`). 그래서
 * 이 화면은 그 칸 중 **어디**를 도는지는 모른다 — 아는 것은 "아직 안
 * 끝났다" 뿐이라, 칸은 추정 시간으로 넘기고 실제 끝(성공·실패)만 서버가
 * 결정한다. 세분화된 단계별 보고가 필요해지면 `agent/`·`fastapi/` 쪽 변경이
 * 먼저다.
 *
 * ⚠️ **대기(`queued`)와 분석 중(`running`)도 못 가른다.** 리포트 경로는 둘을
 * 같은 `REPORT_NOT_READY` 로 주고, `GET /videos` 는 저장 안 한(`kept:false`)
 * 클립을 안 준다 — 이 화면의 클립이 딱 그 상태다. 그래서 GPU 서버가 꺼져
 * 오래 대기하는 동안에도 칸은 넘어가 마지막에서 기다린다.
 */
const POLL_MS = 4000

/**
 * 관절이 **연속 이만큼** 잡혀야 「이 사람이 맞습니까?」를 묻는다.
 *
 * 🔴 한 번 잡히자마자 물으면 사람이 뼈대를 보기도 전에 질문이 뜬다. 검출은
 * {@link TRACK_MS}(70ms) 간격이라 8이면 **0.6초쯤** 붙어 있는 것을 본 뒤다.
 * 놓치면(`lost`) 0 으로 돌아가므로, 잠깐 스친 것은 통과하지 못한다.
 */
const STEADY_HITS = 8

export default function AnalysisStage() {
  /**
   * 이 화면을 떠나는 중인가 — 그러면 **들어온 것을 그대로 되감는다**
   * (사용자 요청): 왼쪽 판은 왼쪽으로 물러나고, 비켜 서 있던 배경 사진은
   * 원래 자리(왼쪽 끝)로 돌아간다. 판을 도로 내리는 상태가 곧 그 그림이라
   * 따로 만들 것이 없다 — 아래 data-* 에서 `leaving` 을 빼기만 하면 된다.
   */
  const leaving = useLeaving()

  /** 왼쪽 검은 판이 들어와 있는가. */
  const [panelIn, setPanelIn] = useState(false)
  /** 오른쪽 리포트 · 대화 판이 떠 있는가. */
  const [sideIn, setSideIn] = useState(false)
  /** '분석 시작하기' 를 눌렀는가 — 그 전까지 영상은 판 안에서만 재생된다. */
  const [started, setStarted] = useState(false)
  /** 나갈 것들이 다 빠져서 이제 판이 자라도 되는가. */
  const [grown, setGrown] = useState(false)
  /** 큰 글자가 나타나도 되는가(사진이 다 비켜섰는가). */
  const [markIn, setMarkIn] = useState(false)
  /**
   * 닫는 중인가 — 판이 줄어드는 1단계 동안 켜져 있다.
   *
   * 🔴 이게 없으면 2단계에서 `file` 이 null 이 되는 순간 `<video>` 가 통째로
   * 사라져 **뚝 끊긴다.** 줄어드는 내내 미리 흐려 두면, 정작 없어질 때는 이미
   * 안 보이는 상태다.
   */
  const [closing, setClosing] = useState(false)
  const [file, setFile] = useState<{ name: string; url: string } | null>(null)
  /**
   * `file` 은 미리보기용 object URL 만 쥔다 — 저장(서버 업로드)에는 원본 바이트가
   * 필요해서 고른 `File` 을 따로 ref 로 둔다. state 로 두지 않는 이유: 리렌더를
   * 일으킬 값이 아니고, `pick()` 과 `저장` 클릭 사이에서만 읽힌다.
   */
  const pickedFileRef = useRef<File | null>(null)
  /**
   * 🔴 **관절이 그 사람에게 안정적으로 붙었는가**(사용자 요청, 2026-09-08).
   *
   * 관절은 매 프레임 다시 그려지므로 "다 그려졌다"는 끝점이 없다. 그래서
   * **연속 {@link STEADY_HITS} 번** 잡히면 다 그려진 것으로 본다 — 한 번
   * 잡히자마자 물으면 사람이 뼈대를 보기도 전에 질문이 뜬다.
   *
   * 이게 켜져야 「이 사람이 맞습니까?」가 나오고, 그 「예」가 곧 S3 업로드
   * 트리거다. 즉 **관절이 안 붙으면 영상이 올라가지도 않는다** — 누구를 보고
   * 리포트를 쓸지 모르는 영상이 올라가는 것을 이 관문이 막는다.
   */
  /**
   * **무엇을 집중해서 볼지** — 에이전트가 채점하는 항목 중 고른 것들
   * (사용자 요청, 2026-09-08). 목록은 `lib/rubricFocus.ts` 에 있고 정본은
   * `agent/rubrics/*.yaml` 이다.
   *
   * 🔴 **비어 있는 것이 「전체적으로」다.** 따로 상태를 두지 않는다 — 두면
   * "전체이면서 팔로스루도 고른" 앞뒤 안 맞는 상태가 생긴다.
   *
   * ⚠️ 고른 값을 **아직 아무 데도 못 보낸다**(계약에도 에이전트 CLI 에도
   * 자리가 없다 — 미결 paik 8번). 화면에만 남는다.
   */
  const [focus, setFocus] = useState<string[]>([])
  const [poseSteady, setPoseSteady] = useState(false)
  /** 연속으로 몇 번 잡혔나. 놓치면 0 으로 돌아간다. */
  const steadyRef = useRef(0)
  /**
   * 「예」를 눌렀는가 — **여기서부터** 진행 단계가 돌고 영상이 올라간다.
   * 누르기 전에는 관절만 그린다.
   */
  const [confirmed, setConfirmed] = useState(false)
  /**
   * 올라간 영상의 id. 리포트를 매달 자리라(`저장`) 이게 없으면 매달 데가 없다.
   */
  const [videoId, setVideoId] = useState<string | null>(null)
  /** 리포트를 내 프로필에 남겼는가 — `저장` 단추의 상태다. */
  /**
   * 「선수와 비교하기」 — 리포트가 다 나온 뒤, 프로 선수의 같은 동작과
   * 나란히 놓고 보는 자리(사용자 요청, 2026-09-11).
   *
   *   idle      아직 안 눌렀다
   *   picking   누구와 비교할지 고르는 중(이름 둘)
   *   searching 고른 선수의 비슷한 장면을 찾는 중(연출)
   *   shown     찾았다 — 영상 칸이 반으로 갈린다
   *
   * 🔴 **찾는 일은 진짜가 아니다.** 계약에도 에이전트에도 「비슷한 선수
   * 영상」이 없다 — 시간도 붙박이(`COMPARE_MS`)고, 왼쪽 영상은 **선수마다
   * 붙박이로 정해 둔 데모 클립**이다(사용자 결정, 2026-09-14 — RAG · LangGraph
   * 검색이 붙기 전까지). 진짜가 붙으면 `startCompare` 안에서 `src` 를 받아 오고
   * 아래 `src` 칸과 `COMPARE_MS` 를 걷는다(미결 paik 28번).
   *
   * 데모 클립은 **Pexels 무료 영상**이다(15436954 · 15436958, 1280px 로 줄였다).
   * 🔴 출처를 모르는 영상 · 실존 선수 경기 영상으로 바꾸지 않는다.
   *
   * 🔴 **이름은 지어낸 것이다**(사용자 결정, 2026-09-14). 처음엔 실제 선수
   * 둘(메시 · 호날두)이었는데, 공개 사이트에 실존 인물의 이름을 허락 없이
   * 걸면 퍼블리시티권에 걸리고 제휴한 것처럼 읽힌다(미결 paik 28번).
   * 🔴 **실존 선수 이름으로 되돌리지 않는다** — 저작권 · 초상 판단(박민호)이
   * 끝나기 전까지는 가상 이름이다.
   */
  const COMPARE = [
    { id: 'rovelli', name: '에스테반 로벨리', src: '/compare/pexels-15436954.mp4' },
    { id: 'castanheira', name: '티아구 카스탄헤이라', src: '/compare/pexels-15436958.mp4' },
  ] as const
  type CompareStage = 'idle' | 'picking' | 'searching' | 'shown'
  const [compare, setCompare] = useState<CompareStage>('idle')
  const [compareWho, setCompareWho] = useState<(typeof COMPARE)[number] | null>(null)

  /**
   * 세 순간 비교의 뽑기 상태(설계 §2 · §3). 🔴 `extracting` 으로 되돌리는 일은 **손짓**
   * (`startCompare`)이 한다 — effect 첫 줄에서 되돌리면 렌더가 한 번 더 돈다.
   */
  type Analyzed = { motion: Motion; moments: Moments }
  type CompareMotion =
    | { status: 'idle' }
    | { status: 'extracting'; progress: number }
    | { status: 'ready'; player: Analyzed; user: Analyzed }
    | { status: 'failed'; reason: string }
  const [compareMotion, setCompareMotion] = useState<CompareMotion>({ status: 'idle' })
  /** 좌우 반전 — `null` 이면 자동 판단(`shouldMirror`), 토글하면 값이 선다. */
  const [mirrorOverride, setMirrorOverride] = useState<boolean | null>(null)
  /** 누른 카드. 두 영상이 이 순간에 멈춘다. */
  const [moment, setMoment] = useState<MomentKey | null>(null)
  /**
   * 내 영상 관절은 같은 파일 · 같은 대상이면 다시 쓴다 — 선수만 바꿀 때 다시 훑지 않는다.
   *
   * 🔴 **자기 컨트롤러를 갖는다**(리뷰 지적, 2026-09-15). 시도(아래 effect 의 `ctrl`)의
   * 신호를 그대로 물려 쓰면, 뽑는 중에 선수를 바꿔 그 시도가 끊길 때 **이 캐시까지
   * 함께 끊긴다** — 다음 시도가 끊긴 약속을 물려받아 「뽑는 중」에 영원히 멈춘다.
   * 그래서 이 컨트롤러는 대상(키)이 바뀌거나 화면을 떠날 때만 끊는다.
   */
  const userMotionRef = useRef<{ key: string; ctrl: AbortController; motion: Promise<Motion> } | null>(null)

  const resetCompareMotion = () => {
    setCompareMotion({ status: 'idle' })
    setMirrorOverride(null)
    setMoment(null)
  }

  /** 찾는 척하는 시간. 🔴 진짜 검색이 붙으면 이 상수째 사라진다. */
  const COMPARE_MS = 1600
  /**
   * `startCompare` 가 예약한 「찾았다」 타이머 — 🔴 **자기 ref 로 취소할 수 있어야 한다**
   * (리뷰 지적, 2026-09-15). `later()`(공용 타이머 함) 는 화면을 떠날 때만 한꺼번에 걷어서,
   * 「닫기」 를 1.6초 안에 누르거나 「선수와 비교하기」 토글을 검색 중에 닫아도 이 타이머는
   * 그대로 남아 있다가 나중에 `setCompare('shown')` 을 던져 — `idle` 로 돌아간 화면에
   * 빈 비교 칸이 다시 갈리거나(닫기), 닫았던 토글이 저절로 다시 열려 뽑기가 새로 시작된다
   * (토글). 닫는 모든 길(`reset`·토글 닫기)과 언마운트에서 이 ref 를 거둔다.
   */
  const compareTimerRef = useRef<number | null>(null)
  const clearCompareTimer = useCallback(() => {
    if (compareTimerRef.current != null) {
      window.clearTimeout(compareTimerRef.current)
      compareTimerRef.current = null
    }
  }, [])
  useEffect(() => clearCompareTimer, [clearCompareTimer])

  /**
   * 비교를 걷는다 — 토글 닫기와 요약 절의 「비교 닫기」가 같이 쓴다. 영상 칸 · 카드 ·
   * 요약이 다 빠지고 내 리포트만 남는다. 🔴 **선수 비교는 저장하지 않는다**(사용자
   * 결정, 2026-09-15). 찾는 척 타이머도 여기서 거둔다(위 `compareTimerRef` 주석).
   */
  const closeCompare = () => {
    clearCompareTimer()
    // 카드로 멈춰 둔 채 닫으면 다시 튼다 — 순간 효과는 비교가 걷히면 안 돌아서
    // 그대로 두면 내 영상이 그 순간에 멈춘 채 남는다.
    if (moment !== null) void previewRef.current?.play()?.catch(() => {})
    resetCompareMotion()
    setCompare('idle')
  }

  const startCompare = (who: (typeof COMPARE)[number]) => {
    clearCompareTimer()
    setCompareWho(who)
    setCompare('searching')
    resetCompareMotion()
    setCompareMotion({ status: 'extracting', progress: 0 })
    compareTimerRef.current = window.setTimeout(() => {
      compareTimerRef.current = null
      // 그사이 닫혔거나(idle) 다른 선수를 다시 골랐을 수 있다(picking) — searching 일 때만 연다.
      setCompare((v) => (v === 'searching' ? 'shown' : v))
    }, COMPARE_MS)
  }

  const [reportSaved, setReportSaved] = useState(false)
  /** `keep` 호출이 오가는 중인가 — 두 번 누르는 것을 막는다. */
  const [keeping, setKeeping] = useState(false)
  /** `keep` 이 실패하면 이유를 담는다. `null` 이면 실패한 적이 없다. */
  const [keepError, setKeepError] = useState<string | null>(null)
  /**
   * 지금 **저장 안 된 채 서버에 올라가 있는** 영상 id.
   *
   * 🔴 **렌더에서 못박는다**(effect 안에서만 갱신하지 않는다). 떠나는 순간의
   * 처리기가 옛 값을 보면 이미 저장한 영상을 지우거나, 방금 올린 것을 못
   * 지운다 — 홈의 휠 처리기에서 똑같이 데인 자리다(`HomeStage` 의 `goOut`).
   */
  const leftoverRef = useRef<string | null>(null)
  /** 저장(서버 업로드) 진행 상태 — 미결 「분석한 영상을 우리 서버에 저장하는 경로」(paik-1). */
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'rejected' | 'error'>(
    'idle',
  )
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  /**
   * 이 영상의 종목. **지금은 축구 고정**이라 고르는 자리가 없다 — 왜 그런지와
   * 늘릴 때 무엇을 같이 되살려야 하는지는 `lib/sports.ts` 의 `DEFAULT_SPORT`
   * 주석에 있다. 상태로 남겨 두는 것은 그때 그 자리를 도로 꽂기 위해서다.
   *
   * 영상을 물러도(reset) 지우지 않는다. 같은 사람이 연달아 올리는 클립은
   * 대개 같은 종목이라, 매번 다시 고르게 하면 손만 는다.
   */
  const [sport] = useState<SportKey | null>(DEFAULT_SPORT)
  /**
   * 지금 끌고 있는(또는 다 그린) 네모 — 오버레이 기준이다.
   * 확정 전이라 다시 끌면 그대로 덮어쓴다.
   */
  const [rect, setRect] = useState<Box | null>(null)
  /**
   * 확정된 분석 대상. **이게 정해져야 단계가 돌기 시작한다** — 누구를 보는지
   * 모르는 채로 "자세 추적"을 켤 수는 없다(사용자 요청).
   *
   * `auto` 는 사람이 안 그리고 에이전트의 자동 판별에 맡긴 경우다. 계약의
   * `side` 와 같은 규칙이라 값이 없는 것과 같은 뜻이고, 끌 수 없는 입력
   * 장치(키보드만 쓰는 경우)의 유일한 길이기도 하다.
   */
  const [subject, setSubject] = useState<{ box: Box | null; at: number } | null>(null)
  /**
   * 🔴 따라가는 네모는 **React 상태가 아니다.**
   *
   * 검출은 초당 15번인데 그리기는 60번이라(그래야 부드럽다) 상태에 두면 초당
   * 60번 다시 그린다. 자리는 ref 에 담고 DOM 에 직접 쓴다 — 화면에 관여하는
   * 상태(`lost`)만 React 가 들고 있으면 된다.
   */
  /** 검출이 준 **목표** 자리(영상 좌표). */
  const targetRef = useRef<Box | null>(null)
  /** 지금 실제로 그리고 있는 자리 — 목표를 부드럽게 좇는다. */
  const shownRef = useRef<Box | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  /** 검출이 준 관절(영상 좌표)과, 지금 그리고 있는 눅인 관절. */
  const poseRef = useRef<Point[] | null>(null)
  const shownPoseRef = useRef<Point[] | null>(null)
  /**
   * 화면의 **나머지 사람들** 관절.
   *
   * 🔴 이 사람들은 따라가지 않는다 — 누가 누구인지 잇지 않으므로 프레임마다
   * 차례가 뒤바뀔 수 있다. 그래서 눅일 때 "같은 사람의 연속된 두 장인가" 를
   * 먼저 묻고(`isSamePerson`), 아니면 그냥 새로 놓는다.
   */
  const othersRef = useRef<Point[][]>([])
  const shownOthersRef = useRef<Point[][]>([])
  /**
   * 뼈대와 관절점을 그리는 path 들. 상자처럼 DOM 에 직접 쓴다. 차는 다리(`kickRef`)는
   * 굵게, 관절은 고리로(`jointCoreRef` 가 가운데를 바탕색으로 판다) — 2026-09-15.
   */
  const boneRef = useRef<SVGPathElement>(null)
  const kickRef = useRef<SVGPathElement>(null)
  const jointRef = useRef<SVGPathElement>(null)
  const jointCoreRef = useRef<SVGPathElement>(null)
  /**
   * 내 차는 다리 — **선수와 비교해 동작을 뽑은 뒤에만** 안다(`detectMoments`). 그 전에는
   * `null` 이라 두 다리를 같게 그린다. 그리기가 60fps 로 읽으므로 ref 다.
   */
  const kickLegRef = useRef<Leg | null>(null)
  const otherBoneRef = useRef<SVGPathElement>(null)
  const otherJointRef = useRef<SVGPathElement>(null)
  /** 놓쳤는가. 놓쳤으면 네모를 세워 두고 다시 묶으라고 말한다. */
  const [lost, setLost] = useState(false)
  /** 검출 모델을 못 올렸는가(오프라인 등) — 그러면 따라가기만 꺼진다. */
  const [trackFailed, setTrackFailed] = useState(false)
  /**
   * 묶는 동안 쓰는 재생 상태.
   *
   * 🔴 **직접 만든다.** 묶는 판이 영상 위를 통째로 덮어서 브라우저 기본
   * 컨트롤에 손이 안 닿는다(사용자 요청: "첫 화면에 원하는 사람이 안 나왔을
   * 수도 있으니까"). 판에 구멍을 내는 대신 판 안에 컨트롤을 둔다 — 컨트롤
   * 높이는 브라우저마다 달라서 구멍 크기를 맞출 방법이 없다.
   */
  const [playing, setPlaying] = useState(false)
  /**
   * 🔴 **사용자가 재생을 원했는가.**
   *
   * 묶는 동안 영상이 저 혼자 돌고 있었다 — 시작을 누른 뒤 `pause()` 를 부르는데도
   * 0초에서 3초로 흘러가 있었다(사용자 지적). 어디서 다시 트는지 한 곳으로
   * 좁히는 대신 **규칙을 코드로 못박는다**: 묶는 동안 재생은 우리 재생 단추와
   * 대상을 확정하는 순간, 그 둘에서만 시작한다. 그 밖에서 재생이 시작되면
   * (`onPlay`) 곧바로 도로 세운다.
   *
   * 상태가 아니라 ref 인 이유 — `onPlay` 는 다시 그리기를 기다리지 않고
   * 그 순간의 값을 봐야 한다.
   */
  const wantPlayRef = useRef(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(false)
  /**
   * 분석 리포트 — 🔴 **서버에서 읽는다**(CCC 31 · 미결 `paik` 7번 · `jin` 27번,
   * 2026-09-10). 전에는 이 파일에 리포트 객체가 **하드코딩**돼 있었다.
   *
   * 🔴 **아직 적재 전이면 「분석 중」이다.** 화면의 단계 표시는 추정 시간으로
   * 넘어가는 것이라(`lib/analysisSteps.ts`) 다 찼다고 서버 쪽이 끝난 것은 아니다 — 빈 리포트를
   * 그리면 「분석 중」과 「결과가 없다」가 같아 보인다.
   */
  const [report, setReport] = useState<ReportResult | null>(null)
  const [dragging, setDragging] = useState(false)

  // 판이 화면을 채우는 동안에는 헤더도 비킨다(사용자 요청) — 목적지 글자와
  // 내 프로필 카드가 영상 위에 떠 있으면 화면이 둘로 읽힌다.
  useHideChrome(started)
  const inputRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  /** 네모를 끄는 판. 좌표를 재는 기준이라 ref 가 필요하다. */
  const pickRef = useRef<HTMLDivElement>(null)
  /** 끌기 시작한 자리(오버레이 기준 0~1). 끄는 동안에만 값이 있다. */
  const dragFrom = useRef<{ x: number; y: number } | null>(null)
  /** 따라가는 네모를 그리는 판. 화면 좌표를 재는 기준이다. */
  const trackRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])

  // 화면을 떠날 때 예약해 둔 것을 전부 거둔다.
  useEffect(() => {
    const list = timers.current
    return () => list.forEach(clearTimeout)
  }, [])

  // 들어오면 왼쪽 판이 밀려 들어오고, 사진이 다 비켜선 뒤 큰 글자가 뜬다.
  useEffect(() => {
    later(() => setPanelIn(true), PANEL_IN_MS)
    later(() => setMarkIn(true), MARK_IN_MS)
  }, [later])

  // 🔴 영상을 고르는 **순간** 검출 모델을 올리기 시작한다. 시작을 누른 뒤에
  // 올리면 첫 몇백 ms 동안 네모가 안 나와서 "안 따라간다" 로 보인다.
  useEffect(() => {
    if (!file) return
    void warmUpDetector()
      // 사람을 찾는 모델이 먼저다 — 그게 없으면 2단계는 쓸 데가 없다.
      // 🔴 2단계가 실패해도 **따라가기를 끄지 않는다.** 그건 관절을 더
      // 정확하게 하는 덤이고, 없으면 1단계 관절로 그리면 된다.
      .then(() => warmUpRefine().catch(() => {}))
      .catch(() => setTrackFailed(true))
  }, [file])

  // 영상의 재생 상태를 따라 읽는다 — 우리 컨트롤과 실제가 갈리면 안 된다
  // (기본 컨트롤 · 키보드 · 자동 재생 어디서 바뀌든 여기로 들어온다).
  useEffect(() => {
    const video = previewRef.current
    if (!file || !video) return
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onTime = () => setTime(video.currentTime)
    const onMeta = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('durationchange', onMeta)
    video.addEventListener('loadedmetadata', onMeta)
    return () => {
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('durationchange', onMeta)
      video.removeEventListener('loadedmetadata', onMeta)
    }
  }, [file])

  // 🔴 objectURL 은 반드시 되돌려준다 — 안 그러면 고를 때마다 브라우저가
  // 파일을 통째로 붙들고 있는다(새로고침 전까지 안 풀린다).
  useEffect(() => {
    if (!file) return
    return () => URL.revokeObjectURL(file.url)
  }, [file])

  /**
   * 서버에 **진짜 끝났는지** 되풀이해 묻는다 — 「끝났다」는 이 응답만이
   * 정한다(2026-09-11, 사용자 요청 「진행 체크리스트도 실제로 진행되게」).
   *
   * 🔴 `ready`·`failed`·`missing` 은 다시 물어도 안 바뀌는 결말이라 거기서
   * 멈춘다. `not-ready`(아직 도는 중)·`error`(네트워크 등 일시적 문제)는
   * 계속 되묻는다 — `error` 를 결말로 다루면 한 번의 요청 실패로 체크리스트가
   * 영영 멈춘 것처럼 보인다.
   *
   * 🔴 늦게 온 응답이 다른 영상 것을 덮지 않게, 그리고 언마운트 뒤에도 다음
   * 타이머가 잡히지 않게 `alive` 로 막는다.
   *
   * 🔴 **의존성에 `step` 을 넣지 않는다.** `videoId` 는 업로드가 성공한
   * 순간 딱 한 번만 채워지지만, 장식용 단계 타이머(아래 효과)가 그 뒤에도
   * 계속 `step` 을 바꾼다 — 넣으면 단계가 넘어갈 때마다 이 효과가 다시
   * 돌아 4초짜리 대기가 매번 처음부터 다시 시작돼(2026-09-11에 실제로
   * 시험이 이렇게 걸렸다), 실제로는 훨씬 늦게야 첫 확인이 나간다.
   */
  useEffect(() => {
    if (!confirmed || done || !videoId) return
    let alive = true
    let timer: number
    const check = () => {
      void fetchReport(videoId).then((r) => {
        if (!alive) return
        if (r.state === 'not-ready' || r.state === 'error') {
          timer = window.setTimeout(check, POLL_MS)
          return
        }
        setReport(r)
        // 🔴 성공은 **남은 칸을 채운 뒤에** 끝낸다(아래 「먼저 끝났을 때」 효과).
        //    실패 · 없음은 곧바로 — 종목 불일치는 측정에서 멈춘 것이라 칸을
        //    끝까지 채우면 거짓이다.
        if (r.state !== 'ready') setDone(true)
      })
    }
    timer = window.setTimeout(check, POLL_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [confirmed, done, videoId])

  /**
   * 단계가 하나씩 넘어간다 — **「예」를 누른 뒤부터**(사용자 요청, 2026-09-08).
   *
   * 🔴 예전에는 대상이 정해지기만 하면 돌았다. 이제는 그 사이에 관문이 있다:
   * 대상이 정해지면 **관절만 그리고**, 사람이 「이 사람이 맞습니다」라고
   * 확인해야 분석이 시작된다.
   *
   * 🔴 **첫 칸('영상 등록')은 여기서 안 넘긴다.** 그 칸이 곧 진짜 S3 업로드라
   * (`saveToServer`), 올라간 뒤에 스스로 넘어간다. 시간으로 넘기면 아직
   * 올라가지도 않았는데 다음 칸이 켜진다.
   *
   * 🔴 **칸마다 머무는 시간이 다르다**(`estimateMs`, 2026-09-15) — 실제
   * 분석에서 잰 단계별 시간이다. 1.1초씩 넘기면 5초 만에 다 차고 나머지
   * 1분을 마지막 칸에서 기다린다.
   *
   * 🔴 **마지막 칸에서 멈춘다** — 다 채우는 것 자체가 「끝났다」는 뜻이던 것을
   * 없앴다. 「끝났다」는 위 폴링 효과가 서버 응답으로만 선언한다.
   */
  useEffect(() => {
    if (!sideIn || !subject || !confirmed || done) return
    // 서버가 이미 끝냈으면 아래 효과가 채운다 — 두 타이머가 같이 넘기면 칸이 뛴다.
    if (report?.state === 'ready') return
    const ms = STEPS[step]?.estimateMs
    if (ms == null) return
    const t = window.setTimeout(() => setStep((s) => s + 1), ms)
    return () => clearTimeout(t)
  }, [sideIn, subject, confirmed, step, done, report])

  /**
   * 서버가 추정보다 **먼저** 끝났을 때 — 남은 칸을 짧게 하나씩 채운 뒤 리포트로
   * 넘어간다(2026-09-15). 추정이 느린 쪽으로 틀리면 중간 칸이 켜진 채
   * 리포트가 뜨고, 그러면 「측정하다 말았다」로 읽힌다.
   *
   * 마지막 칸에 이미 있었으면(보통의 경우) 한 틈만 두고 곧바로 넘어간다.
   */
  useEffect(() => {
    if (done || report?.state !== 'ready') return
    const t = window.setTimeout(
      () => (step < STEPS.length - 1 ? setStep(step + 1) : setDone(true)),
      FINISH_STEP_MS,
    )
    return () => clearTimeout(t)
  }, [report, step, done])

  /**
   * 🔴 **묶은 사람을 정말로 따라간다** — 매 프레임 사람을 검출하고, 그중에서
   * 내 사람을 골라 잇는다(tracking-by-detection).
   *
   * 왜 무늬 따라가기를 버렸는지는 `lib/personTrack.ts` 첫머리에 표로 적어 뒀다.
   * 한 줄로 줄이면 — **박스가 언제나 검출된 사람 위에만 있어서** 배경으로
   * 미끄러질 자리가 없고, 검출이 화면 전체라 **놓쳐도 돌아온다.**
   *
   * ⚠️ 모델을 못 올리면(오프라인 등) 화면은 그대로 돌아가되 따라가기만 꺼진다.
   */
  useEffect(() => {
    const video = previewRef.current
    const first = subject?.box ?? null
    // 🔴 닫기 시작하면 **곧바로** 멎는다. 판이 줄어드는 0.8초 동안 계속 돌면
    // 그 사이 네모가 남의 위에서 움직이는 것이 보인다(사용자 요청).
    // ⚠️ `first` 가 null 이어도 돈다 — '자동으로 고르기' 다(아래 주석).
    if (!started || closing || !video || !subject) return

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    /* 🔴 2D 화판을 못 얻으면 **모델을 못 올린 것과 같은 상황**이다 — 생김새를
       잴 그림을 못 떠서 따라갈 수가 없다. 조용히 돌아가면 관절이 영영 안
       붙어 「이 사람이 맞습니까?」가 뜨지 않고, 그러면 그 사람은 분석을 아예
       못 한다. 같은 자리로 보내 "따라가기만 꺼졌다" 로 다룬다.
       ⚠️ jsdom 이 `getContext` 를 안 깔아 주므로 시험은 늘 이 길로 온다. */
    if (!ctx) {
      setTrackFailed(true)
      return
    }

    let stop = false
    let tracker: PersonTracker | null = null
    /**
     * 마지막으로 **적용한**(따라가기 결과를 그린) `currentTime`. 🔴 **멈춰 있어도
     * 이 값과 다르면 다시 적용한다**(리뷰 지적, 2026-09-15) — 카드를 눌러 그
     * 순간으로 seek 하면 `paused` 는 그대로지만 그림은 바뀐 것이라, "멈춰 있으면
     * 그림이 안 바뀐다" 는 가정이 깨진다. 그러지 않으면 seek 전 자리에 초록
     * 뼈대가 그대로 남는다(사용자 스크린샷으로 확인).
     */
    let lastAppliedAt: number | null = null
    /**
     * 아직 사람에 못 맞춘 채로 몇 바퀴 돌았나.
     *
     * 🔴 **처음 생김새는 반드시 검출된 상자에서 떠야 한다.** 사람을 크게
     * 감싸 그리는 것은 자연스러운 일이라(대부분 그렇게 그린다) 손으로 그린
     * 네모는 절반이 배경일 수 있다 — 세로 영상에서는 하늘이 그랬다. 그걸
     * 기준으로 삼으면 이후의 진짜 검출과 영영 안 닮아 처음부터 끝까지
     * "놓쳤습니다" 가 된다.
     *
     * 그래서 **사람에 맞출 수 있을 때까지 기다린다.** 끝내 못 맞추면 그때
     * 그린 대로 쓴다 — 아무것도 안 하는 것보다는 낫다.
     */
    let waited = 0
    const WAIT_MAX = 20

    /**
     * 생김새를 재는 데 쓰는 축소본 한 장.
     *
     * 🔴 **색을 버리지 않는다.** 회색조로 줄였다가 유니폼 색이 사라져서
     * 박스가 남에게 옮겨 붙었다(`appearance.ts` 첫머리 참고).
     */
    const grab = () => {
      if (!canvas.width) {
        canvas.width = TRACK_W
        canvas.height = Math.max(1, Math.round((TRACK_W * video.videoHeight) / video.videoWidth))
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      return ctx.getImageData(0, 0, canvas.width, canvas.height)
    }

    const loop = async () => {
      while (!stop) {
        await new Promise((r) => setTimeout(r, TRACK_MS))
        if (stop) return
        if (video.readyState < 2 || !video.videoWidth) continue
        // 옮기는 중(카드 seek)에는 그림이 아직 안 바뀌었다 — 다음 바퀴에 잰다.
        if (video.seeking) continue
        /**
         * 🔴 **이 검출이 보는 시각은 검출을 부르기 전에 잡는다**(2026-09-15, 사용자
         * 지적 — 카드를 누르면 오른쪽 뼈대가 그 동작을 못 따라갈 때가 있다). 검출은
         * 비동기라 그 사이에 카드가 seek 할 수 있는데, 끝난 뒤에 `currentTime` 을
         * 읽으면 **옮기기 전 프레임의 관절을 새 시각의 것으로** 적고, 멈춰 있는
         * 동안은 같은 시각이라 다시 재지도 않는다.
         */
        const at = video.currentTime

        let dets
        try {
          dets = await detectPeople(video)
        } catch {
          // 모델을 못 올렸다 — 조용히 멎는다. 화면의 나머지는 그대로 돈다.
          if (!stop) setTrackFailed(true)
          return
        }
        if (stop) return
        // 도는 사이에 옮겨졌으면 이 결과는 옛 프레임이다 — 버리고 새 프레임을 다시 잰다.
        // 🔴 **멈춰 있을 때만** 본다 — 재생 중에는 검출하는 사이 시각이 늘 흘러서,
        //    이 조건을 그대로 걸면 재생 중 검출이 전부 버려진다.
        if (video.seeking || (video.paused && video.currentTime !== at)) continue

        const frame = grab()

        // 첫 바퀴 — 손으로 그린 네모를 **검출된 사람에 맞춰 주고** 시작한다.
        if (!tracker) {
          /* 🔴 **'자동으로 고르기' 도 여기서 따라간다**(사용자 요청,
             2026-09-08). 그린 네모가 없으면(`first === null`) 화면이 스스로
             고르는데, 기준은 **가장 큰 박스**다 — 에이전트가 쓰는 것과 같은
             규칙이다(`_largest_person_box`). 두 규칙이 갈리면 화면에서 확인한
             사람과 서버가 보는 사람이 달라진다.

             이렇게 해야 두 단추가 **같은 관문**을 지난다. 안 그러면
             '자동으로 고르기' 는 관절을 그릴 대상이 없어 물어볼 수가 없고,
             확인 없이 영상이 올라가 버린다 — 이 관문이 막으려는 바로 그것이다. */
          const auto = first
            ? null
            : (dets
                .slice()
                .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0]?.box ?? null)
          const snapped = first ? snapToDetection(first, dets) : auto
          if (!snapped && waited < WAIT_MAX) {
            waited += 1
            continue
          }
          const from = snapped ?? first
          if (!from) continue
          tracker = createPersonTracker(frame, from)
          targetRef.current = from
          shownRef.current = from
          const me = dets.find((d) => d.box === from)
          if (me?.keypoints) {
            poseRef.current = me.keypoints
            shownPoseRef.current = me.keypoints
          }
          const fine = await refinePose(video, from)
          if (stop) return
          if (fine) {
            poseRef.current = fine
            shownPoseRef.current = fine
          }
          continue
        }

        // 멈춰 있고 **아직 이 시각으로는 적용한 적이 없으면** 한 번은 적용한다
        // (seek 직후) — 같은 시각을 두 번째로 도는 바퀴부터는 그림이 안 바뀌니 건너뛴다.
        if (video.paused && lastAppliedAt === at) {
          /* 🔴 다만 **관문의 시계는 돈다.** 세우고 보는 것도 관절이 그 사람에게
             붙어 있는지 확인하는 정당한 방법이다(영상을 돌려 보다 원하는
             자리에서 세우고 묶는 것이 이 화면의 안내다). 여기서 안 세면
             멈춘 채로는 「이 사람이 맞습니까?」가 영영 안 뜬다. */
          if (poseRef.current) {
            steadyRef.current += 1
            if (steadyRef.current >= STEADY_HITS) setPoseSteady(true)
          }
          continue
        }
        lastAppliedAt = at

        const r = tracker.step(dets, frame)
        setLost(r.lost)

        // 화면의 나머지 사람들 — 회색으로 그린다. 🔴 짝지어진 검출만이 아니라
        // 대상 박스와 크게 겹치는 검출도 뺀다(`othersOf` 주석 — 한 사람뿐인데
        // 회색이 초록 위에 겹쳐 그려졌다).
        othersRef.current = othersOf(dets, r)

        /**
         * 🔴 **놓치면 아예 없앤다**(사용자 요청). 예전에는 마지막 자리에
         * 점선으로 세워 뒀는데, 그 사람은 이미 화면에 없으므로 그 네모는
         * 아무것도 안 가리킨다 — 오히려 거기 있는 줄 알게 만든다.
         * 다시 나타나면 그 자리에서 바로 다시 그린다(눅인 값도 같이 지운다).
         */
        if (r.lost) {
          targetRef.current = null
          shownRef.current = null
          poseRef.current = null
          shownPoseRef.current = null
          // 🔴 놓치면 **0 으로 되돌린다.** 잠깐 스친 것을 "붙었다"로 세면
          //    엉뚱한 사람 위에서 관문이 뜬다.
          steadyRef.current = 0
          continue
        }

        // 그리는 것은 아래 rAF 가 한다 — 여기서는 목표만 갈아 끼운다.
        targetRef.current = r.box
        if (r.det?.keypoints) {
          poseRef.current = r.det.keypoints
          // 관절이 실제로 잡힌 바퀴만 센다 — 상자만 따라간 바퀴는 안 센다.
          steadyRef.current += 1
          if (steadyRef.current >= STEADY_HITS) setPoseSteady(true)
        }

        /**
         * 🔴 **2단계 — 그 사람만 잘라 확대해서 관절을 다시 잰다.**
         *
         * 1단계(MultiPose)는 화면 전체를 256px 로 줄여서 보므로, 멀리 있는
         * 선수는 가로 30px 남짓이다 — 그 크기의 손목 · 발목은 믿을 수 없다.
         * 같은 사람을 256×256 에 꽉 채워 다시 재면 픽셀이 여덟 배쯤 간다.
         *
         * 놓친 동안에는 안 한다 — 어디를 잘라야 할지 모르는 상태다.
         * 실패하면 1단계 값을 그대로 쓴다(위에서 이미 넣어 뒀다).
         */
        const fine = await refinePose(video, r.box)
        if (stop) return
        // 🔴 2단계도 비동기다 — 그 사이 옮겨졌으면 옛 프레임의 관절이라 버리고,
        //    이 시각을 「적용 안 함」으로 되돌려 멈춘 채로도 다음 바퀴가 다시 재게 한다.
        if (video.seeking || (video.paused && video.currentTime !== at)) {
          lastAppliedAt = null
          continue
        }
        if (fine) poseRef.current = fine
      }
    }

    void loop()
    return () => {
      stop = true
    }
  }, [started, closing, subject])

  // 선수를 고르면 두 영상의 관절을 뽑는다. 선수를 바꾸거나 닫으면 이 시도만 중단한다
  // (내 영상 캐시는 안 끊는다 — 아래 `userMotionRef` 선언의 주석).
  useEffect(() => {
    if (compare !== 'shown' || !compareWho || !file) return
    const ctrl = new AbortController()
    const progress = [0, 0]
    const report = (i: number) => (r: number) => {
      progress[i] = r
      if (!ctrl.signal.aborted) {
        setCompareMotion({ status: 'extracting', progress: Math.round(((progress[0] + progress[1]) / 2) * 100) })
      }
    }

    const box = subject?.box ?? null
    const pickMe = box ? { box, atMs: subject?.at ?? 0 } : ('largest' as const)
    const userKey = `${file.url}|${JSON.stringify(pickMe)}`
    if (userMotionRef.current?.key !== userKey) {
      // 대상이 바뀌었다 — 옛 캐시는 이제 쓸 데가 없으니 그때 가서 끊는다.
      userMotionRef.current?.ctrl.abort()
      const userCtrl = new AbortController()
      userMotionRef.current = {
        key: userKey,
        ctrl: userCtrl,
        motion: getMotion({ src: file.url, pick: pickMe }, { signal: userCtrl.signal, onProgress: report(1) }),
      }
    } else {
      // 이미 도는(또는 끝난) 캐시를 그대로 쓴다 — 진행률은 여기서 다시 걸지 않고
      // **끝나야 100 으로 뛴다**(선수만 바꾼 시도라 내 영상 몫을 따로 잴 수 없다).
      void userMotionRef.current.motion.then(() => report(1)(1)).catch(() => {})
    }
    const userMotion = userMotionRef.current.motion

    Promise.all([
      getMotion({ src: compareWho.src, pick: 'largest' }, { signal: ctrl.signal, onProgress: report(0) }),
      userMotion,
    ])
      .then(([pm, um]) => {
        if (ctrl.signal.aborted) return
        const p = detectMoments(pm)
        const u = detectMoments(um)
        if (!p.ok || !u.ok) {
          setCompareMotion({ status: 'failed', reason: !p.ok ? p.reason : (u as { reason: string }).reason })
          return
        }
        setCompareMotion({
          status: 'ready',
          player: { motion: pm, moments: p.moments },
          user: { motion: um, moments: u.moments },
        })
      })
      .catch(() => {
        // 🔴 **이 시도 자체가 끊긴 것만 조용히 넘긴다**(`ctrl` — 새 선수의 뽑기가
        // 이미 돌고 있다). 그 밖의 실패는 — 캐시가 다른 이유로 끊긴 것을 포함해 —
        // 화면에 알린다. 안 그러면 "뽑는 중"에 멈춘 채 아무 말도 안 하게 된다
        // (이 캐시가 낸 것이면 다음 시도가 다시 뽑도록 비운다).
        if (ctrl.signal.aborted) return
        if (userMotionRef.current?.key === userKey) userMotionRef.current = null
        setCompareMotion({ status: 'failed', reason: '자세를 뽑지 못했습니다' })
      })

    return () => ctrl.abort()
  }, [compare, compareWho, file, subject])

  // 화면을 떠나면(언마운트) 캐시에 남은 뽑기도 끊는다 — 그 전까지는 살려 둔다.
  useEffect(() => {
    return () => userMotionRef.current?.ctrl.abort()
  }, [])

  // 누른 카드의 순간으로 내 영상을 옮긴다(선수 영상은 `ComparePlayer` 의 `seekTo`).
  useEffect(() => {
    const v = previewRef.current
    if (!v || compareMotion.status !== 'ready') return
    if (moment === null) {
      void v.play()?.catch(() => {})
      return
    }
    const { motion, moments } = compareMotion.user
    v.pause()
    v.currentTime = moments[moment] / motion.fps
  }, [moment, compareMotion])

  // 내 차는 다리를 그리기 루프에 넘긴다 — 비교를 걷으면 다시 모르는 상태다.
  useEffect(() => {
    kickLegRef.current = compareMotion.status === 'ready' ? compareMotion.user.moments.kickingLeg : null
  }, [compareMotion])

  const mirrored =
    compareMotion.status === 'ready'
      ? (mirrorOverride ?? shouldMirror(compareMotion.player.moments, compareMotion.user.moments))
      : false
  /* 🔴 **`useMemo` 로 고정한다.** `CompareSummary` 는 순수하게 `request` 로만 그리는
     상태 없는(stateless) 컴포넌트라 — 예전 주석처럼 「매번 다시 도는 effect」는 없다.
     여기서 고정하는 이유는 그 대신 단순하다: `compareMotion` · `compareWho` ·
     `mirrored` 가 안 바뀌었으면 매 렌더(예: 카드 클릭으로 인한 `moment` 갱신)마다
     같은 각도표를 다시 계산·재할당할 이유가 없다. */
  const summaryRequest = useMemo(
    () =>
      compareMotion.status === 'ready' && compareWho
        ? buildSummaryRequest(compareWho.name, compareMotion.player, compareMotion.user, mirrored)
        : null,
    [compareMotion, compareWho, mirrored],
  )
  const toggleMoment = (key: MomentKey) => setMoment((cur) => (cur === key ? null : key))

  /**
   * 🔴 **그리기는 검출과 따로 돈다.**
   *
   * 검출 결과를 그대로 그리면 초당 15번만 움직여 뚝뚝 끊기고, 크기가 프레임마다
   * 흔들려 네모가 숨쉬듯 벌렁거린다(사용자 지적). 실제 서비스가 하는 대로
   * 목표만 검출에서 받고 **보이는 것은 60fps 로 눅여서** 그린다
   * (`lib/smoothBox.ts` — 자리는 빠르게, 크기는 그 네 배 천천히).
   */
  useEffect(() => {
    if (!started || closing || !subject?.box) return
    let raf = 0
    let prev = performance.now()

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      const dt = t - prev
      prev = t

      const target = targetRef.current
      const el = boxRef.current
      const layer = trackRef.current
      const video = previewRef.current
      if (!el || !layer) return

      // 나머지 사람들은 내 사람을 놓쳤든 말든 늘 그린다.
      drawOthers(dt, layer, video)

      // 🔴 놓쳤으면 네모도 막대기도 **아예 감춘다**(사용자 요청).
      if (!target) {
        el.style.opacity = '0'
        for (const path of [boneRef, kickRef, jointRef, jointCoreRef]) path.current?.setAttribute('d', '')
        return
      }

      const next = shownRef.current ? smoothStep(shownRef.current, target, dt) : target
      shownRef.current = next

      const v = toViewBox(next, layer, video)
      el.style.left = `${v.x * 100}%`
      el.style.top = `${v.y * 100}%`
      el.style.width = `${v.w * 100}%`
      el.style.height = `${v.h * 100}%`
      // 처음 한 장은 자리가 정해지기 전이라 감춰 뒀다(CSS) — 이제 보인다.
      el.style.opacity = '1'

      drawPose(dt, layer, video)
    }

    /**
     * 화면의 나머지 사람들 — 회색. 🔴 **누구인지 잇지 않는다.** 그래서 눅이기
     * 전에 "같은 사람의 연속된 두 장인가" 를 묻고, 아니면 그냥 새로 놓는다
     * (남의 자세에서 미끄러져 오면 팔다리가 화면을 가로지른다).
     */
    const drawOthers = (dt: number, layer: HTMLElement, video: HTMLVideoElement | null) => {
      const bone = otherBoneRef.current
      const joint = otherJointRef.current
      if (!bone || !joint) return

      const raw = othersRef.current
      const prev = shownOthersRef.current
      const smoothed = raw.map((pose, i) =>
        prev[i] && isSamePerson(prev[i], pose) ? smoothPose(prev[i], pose, dt) : pose,
      )
      shownOthersRef.current = smoothed

      const { bones, joints } = posePaths(smoothed, layer, video)
      bone.setAttribute('d', bones)
      joint.setAttribute('d', joints)
    }

    /**
     * 🔴 뼈대는 **한 줄짜리 `d` 몇 개**로 그린다. 관절 17개에 선 12개를
     * 각각의 요소로 두면 프레임마다 DOM 을 수십 번 만지게 된다 — 그럴 이유가
     * 없다. 뼈(선 · 머리 원) · 차는 다리 · 관절(길이 0 인 선 + 둥근 끝 = 점)이고,
     * 관절 고리의 가운데는 같은 `d` 를 바탕색 점으로 한 번 더 찍는다.
     */
    const drawPose = (dt: number, layer: HTMLElement, video: HTMLVideoElement | null) => {
      const bone = boneRef.current
      const kick = kickRef.current
      const joint = jointRef.current
      const core = jointCoreRef.current
      const raw = poseRef.current
      if (!bone || !kick || !joint || !core) return
      if (!raw) {
        for (const path of [bone, kick, joint, core]) path.setAttribute('d', '')
        return
      }

      const pose = smoothPose(shownPoseRef.current, raw, dt)
      shownPoseRef.current = pose
      const { bones, kick: kickD, joints } = posePaths([pose], layer, video, {
        kickingLeg: kickLegRef.current,
      })
      bone.setAttribute('d', bones)
      kick.setAttribute('d', kickD)
      joint.setAttribute('d', joints)
      core.setAttribute('d', joints)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [started, closing, subject])

  /** 영상을 고른다 — 아직 시작은 아니다. 판 안에서 먼저 보여 준다. */
  function pick(picked: File | undefined) {
    if (!picked) return
    pickedFileRef.current = picked
    setSaveState('idle')
    setSaveMessage(null)
    setFile({ name: picked.name, url: URL.createObjectURL(picked) })
  }

  /** 영상도 종목도 갖췄는가 — 둘 다 있어야 시작할 수 있다. */
  const ready = Boolean(file && sport)

  /** 분석 시작 — 판이 물러나고 영상이 화면을 채운다. */
  function start() {
    if (!ready) return
    setClosing(false)
    setStarted(true)
    // 판은 물러나지 않는다 — **화면 폭까지 자란다**(CSS 의 --ss-shot-panel-w).
    // 🔴 **여기서 재생하지 않는다.** 다 자란 화면에서 먼저 분석할 사람을
    // 네모로 묶어야 하는데(사용자 요청), 움직이는 그림 위에 네모를 긋는 것은
    // 아무 의미가 없다. 재생은 대상이 정해지는 순간 시작한다(commit).
    wantPlayRef.current = false
    previewRef.current?.pause()
    setRect(null)
    setStep(0)
    setDone(false)
    // 🔴 앞 영상의 리포트를 비운다 — 남아 있으면 「먼저 끝났을 때」 효과가
    //    새 영상의 칸을 곧바로 채워 버린다.
    setReport(null)
    later(() => setGrown(true), GROW_MS)
    later(() => setSideIn(true), SIDE_IN_MS)
  }

  /** 오버레이 위 한 점을 0~1 로 — 판 밖으로 끌어도 안쪽에 붙잡아 둔다. */
  function pointAt(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect()
    // 상자를 못 재면(레이아웃 전 · jsdom) 0 으로 떨어뜨린다 — 나누면 NaN 이
    // 나오고 그대로 style 에 실려 네모가 통째로 사라진다.
    if (!r.width || !r.height) return { x: 0, y: 0 }
    return {
      x: clamp01((e.clientX - r.left) / r.width),
      y: clamp01((e.clientY - r.top) / r.height),
    }
  }

  function togglePlay() {
    const video = previewRef.current
    if (!video) return
    // ⚠️ `?.catch` 다 — play() 가 프로미스를 안 돌려주는 환경이 있다(jsdom).
    if (video.paused) {
      wantPlayRef.current = true
      video.play()?.catch(() => {})
    } else {
      wantPlayRef.current = false
      video.pause()
    }
  }

  function seek(to: number) {
    const video = previewRef.current
    if (!video) return
    video.currentTime = to
    setTime(to)
  }

  function dragStart(e: React.PointerEvent<HTMLDivElement>) {
    // 🔴 **긋기 시작하면 영상을 세운다.** 움직이는 그림 위에 그은 네모는
    // 확정하는 순간의 프레임과 어긋나 있고, 그 어긋난 자리에서 무늬를 뜨면
    // 추적이 시작부터 엉뚱한 것을 붙든다.
    previewRef.current?.pause()
    // 🔴 포인터를 **붙잡는다**(setPointerCapture). 안 잡으면 판 밖으로 끌고
    // 나갔을 때 pointerup 이 다른 요소로 가서 네모가 끌린 채로 남는다.
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = pointAt(e)
    dragFrom.current = p
    setRect({ x: p.x, y: p.y, w: 0, h: 0 })
  }

  function dragMove(e: React.PointerEvent<HTMLDivElement>) {
    const from = dragFrom.current
    if (!from) return
    const p = pointAt(e)
    // 어느 방향으로 끌든 같은 네모다 — 좌표를 정렬해 음수 폭을 없앤다.
    setRect({
      x: Math.min(from.x, p.x),
      y: Math.min(from.y, p.y),
      w: Math.abs(p.x - from.x),
      h: Math.abs(p.y - from.y),
    })
  }

  function dragEnd() {
    const box = rect
    dragFrom.current = null
    // 톡 누르기만 한 것은 네모가 아니다 — 지워서 '이 사람으로' 가 안 켜지게 한다.
    if (box && (box.w < MIN_BOX || box.h < MIN_BOX)) setRect(null)
  }

  /** 그린 네모로 확정한다 — 여기서부터 단계가 돌고 영상이 재생된다. */
  function commit(box: Box | null) {
    const el = pickRef.current
    const video = previewRef.current
    setSubject({
      // 화면 좌표가 아니라 **영상 그림 안** 좌표로 바꿔 둔다(toVideoBox 주석).
      box: box && el ? toVideoBox(box, el, video) : null,
      // 어느 시점의 프레임에서 골랐는가 — 에이전트가 그 프레임부터 따라간다.
      at: Math.round((video?.currentTime ?? 0) * 1000),
    })
    setRect(null)
    // ⚠️ `?.catch` 다 — `play()` 가 **프로미스를 안 돌려주는 환경**이 있다
    // (jsdom). 그냥 `.catch` 로 쓰면 거기서 TypeError 가 나고 그 아래 줄이
    // 통째로 안 돈다.
    wantPlayRef.current = true
    video?.play()?.catch(() => {})
  }

  /**
   * 놓쳤을 때, 그리고 **「아니요」를 눌렀을 때** — 영상을 세우고 묶는 판으로
   * 돌아간다(사용자 요청, 2026-09-08). 두 경우가 하는 일이 정확히 같아서
   * 함수를 나누지 않았다.
   *
   * 🔴 관문 상태도 같이 되돌린다. 안 되돌리면 새로 묶은 사람 위에서 **묻지도
   * 않고** 관문이 이미 통과된 채로 남는다.
   */
  function repick() {
    wantPlayRef.current = false
    previewRef.current?.pause()
    setSubject(null)
    targetRef.current = null
    shownRef.current = null
    poseRef.current = null
    shownPoseRef.current = null
    setLost(false)
    setRect(null)
    setPoseSteady(false)
    steadyRef.current = 0
  }

  /**
   * 「예」 — **여기가 S3 저장의 방아쇠다**(사용자 요청, 2026-09-08).
   *
   * 관절이 그 사람에게 붙은 것을 눈으로 확인한 뒤라, 이 순간 올라가는 영상은
   * **누구를 봐야 하는지가 정해진 영상**이다. 진행 단계의 첫 칸이 원래
   * '영상 등록' 이므로 그 칸을 진짜 업로드로 채운다 — 숨은 동작이 아니라
   * 눈에 보이는 첫 칸이다.
   */
  function confirmSubject() {
    setConfirmed(true)
    void saveToServer()
  }

  function reset() {
    /* 🔴 **무른 영상도 지운다.** 「닫기」는 이 영상을 안 쓰겠다는 뜻인데, 이미
       S3 에 올라가 있어서(「예」에서 올라간다) 안 지우면 그대로 남는다 —
       떠날 때와 같은 일이라 같은 함수를 쓴다. 저장했으면 ref 가 이미 비어
       있어서 아무 일도 안 한다. */
    dropLeftover()
    // 1단계 — 판이 줄고, 비켜서 있던 배경 사진이 제자리로 돌아온다.
    // 영상은 그동안 미리 흐려진다(아래 closing 주석).
    setSideIn(false)
    setGrown(false)
    setClosing(true)
    // 🔴 따라가는 네모는 **기다리지 않고 바로** 지운다(사용자 요청). 판이
    // 줄어드는 동안 네모만 남아 있으면 무엇을 가리키는지 알 수 없다 — 영상은
    // 이미 흐려지는 중이고 대상도 더는 의미가 없다.
    targetRef.current = null
    shownRef.current = null
    setLost(false)
    /* 🔴 **비교도 바로 걷는다**(사용자 지적, 2026-09-15). 예전에는 여기서 비교 상태를
       안 되돌려서, 영상을 비운 뒤에도 빈 판에 선수 칸이 반쪽을 차지한 채 남았다. 판이
       줄어드는 동안 두 칸이 남아 있을 이유도 없다. 버린 영상의 관절 캐시도 끊는다 —
       같은 파일을 다시 올리면 새 주소라 어차피 못 쓴다. */
    clearCompareTimer()
    setCompare('idle')
    setCompareWho(null)
    resetCompareMotion()
    userMotionRef.current?.ctrl.abort()
    userMotionRef.current = null
    // 2단계 — 다 줄어든 뒤에야 제목 · 설명 · 헤더가 다시 나타난다.
    // 🔴 `started` 를 여기서 끄는 것이 그 신호다. 같이 꺼 버리면 판이 줄기도
    // 전에 글자들이 되돌아와 두 동작이 겹친다.
    later(() => {
      setStarted(false)
      setClosing(false)
      setFile(null)
      pickedFileRef.current = null
      setSaveState('idle')
      setSaveMessage(null)
      // 관문도 처음으로 — 다음 영상에서 묻지도 않고 통과돼 있으면 안 된다.
      setPoseSteady(false)
      steadyRef.current = 0
      setFocus([])
      setConfirmed(false)
      setVideoId(null)
      setReportSaved(false)
      setSubject(null)
      targetRef.current = null
      shownRef.current = null
      poseRef.current = null
      shownPoseRef.current = null
      setLost(false)
      setRect(null)
      setStep(0)
      setDone(false)
      setReport(null)
      if (inputRef.current) inputRef.current.value = ''
    }, SHRINK_MS)
  }

  /**
   * 서버에 실을 **대상 닻**을 만든다 (CCC 26, 계약 3-6절).
   *
   * 🔴 **「예」를 누른 순간 추적기가 잡고 있는 박스**를 쓴다 — 처음 손으로 그린
   * 네모가 아니다. 사용자가 「맞습니다」라고 답한 것은 *그 순간 관절이 붙어
   * 있던 사람*이고, 처음 네모는 그 사람을 찾기 위한 출발점일 뿐이다.
   * 놓친 상태면 그 출발점으로 되돌아간다 — 지정이 있었다는 사실은 그대로다.
   *
   * 🔴 **영상 밖은 잘라 낸다.** 계약이 `x+w ≤ 1` 을 요구하고 서버는 범위 밖을
   * 422 로 튕긴다. 이건 규칙을 피하려는 클램프가 아니라 **좌표계 정의**다 —
   * 추적 상자는 화면 밖으로 걸칠 수 있지만 영상 그림 밖은 영상이 아니다.
   *
   * 🔴 **없으면 통째로 생략한다**(`undefined`) — 그것이 「자동으로 고르기」이고
   * 정식 경로다. 억지로 채우면 없는 지정을 있는 것처럼 만든다.
   */
  function subjectAnchor(): ClipSubject | undefined {
    const box = targetRef.current ?? subject?.box ?? null
    if (!box) return undefined
    const x = clamp01(box.x)
    const y = clamp01(box.y)
    const w = clamp01(box.x + box.w) - x
    const h = clamp01(box.y + box.h) - y
    // 넓이가 0 이면 가리키는 것이 없다 — 422 를 부르느니 자동으로 고르게 둔다.
    if (w <= 0 || h <= 0) return undefined
    /* `at` 은 **지금 보고 있는 프레임**이다. 🔴 `duration_ms` 를 넘으면 422 라
       상한을 씌운다 — 둘 다 우리가 잰 값이고 반올림으로 한 틱 어긋날 수 있다. */
    const durMs = Math.round((duration || 0) * 1000)
    const nowMs = Math.round((previewRef.current?.currentTime ?? 0) * 1000)
    return { box: [x, y, w, h], atMs: durMs > 0 ? Math.min(nowMs, durMs) : nowMs }
  }

  /**
   * 영상을 S3 에 올린다 — 계약 3-6절의 클립 업로드 경로(jin-12)를 그대로 쓴다.
   *
   * 🔴 **부르는 것은 「예」다**(2026-09-08). 예전에는 오른쪽 위 `저장` 이
   * 불렀는데, 그러면 가짜 리포트가 다 나온 **뒤에야** 영상이 올라갔다 —
   * 미결 「누구를 분석 대상으로 고를지」의 현황표가 *"`이 사람으로 분석` →
   * S3 저장은 다른 버튼이다"* 로 지적한 자리다.
   *
   * 🔴 원본은 앱 서버를 지나지 않는다(PER-002) — 두 번째 단계는 브라우저가
   * S3 사전 서명 URL에 직접 PUT 한다.
   *
   * 🔴 **대상 박스와 집중 항목을 함께 싣는다**(CCC 26 · 29, 미결 `paik` 6·8번).
   * 둘 다 `analysis_job` 에 저장돼 워커의 claim 응답으로 흘러가고 **응답에는
   * 안 실린다** — 화면이 더 할 일은 없다.
   */
  async function saveToServer() {
    const picked = pickedFileRef.current
    const video = previewRef.current
    if (!picked || !sport || saveState === 'saving') return

    setSaveState('saving')
    setSaveMessage(null)
    try {
      const saved = await uploadClip({
        file: picked,
        sportCode: SPORT_CODE[sport],
        meta: {
          duration_ms: Math.round((duration || 0) * 1000),
          width: video?.videoWidth ?? 0,
          height: video?.videoHeight ?? 0,
        },
        subject: subjectAnchor(),
        // 빈 목록은 「전체적으로」다 — 생략과 같은 뜻이라 실패가 아니다(CCC 29).
        focus,
      })

      if (saved.passed) {
        setSaveState('saved')
        setVideoId(saved.id)
        /* 🔴 **앞서 올린 것과 같으면 알린다**(CCC 48). 여기서는 대개 「이
           사람으로 분석」·「집중해서 볼 항목」을 실어 보내는데 그런 등록은
           중복 판정에서 빠진다 — 그래서 **안 올 때가 더 많고, 안 와도 버그가
           아니다.** 지정 없이 올린 경우에만 값이 온다. */
        setSaveMessage(duplicateNotice(saved))
        // 🔴 첫 칸('영상 등록')이 여기서 끝난다 — 시간이 아니라 **실제로
        //    올라간 것**이 다음 칸을 켠다.
        setStep((now) => (now === 0 ? 1 : now))
      } else {
        setSaveState('rejected')
        setSaveMessage(saved.reject_reason ?? '규격에 맞지 않아 반려됐습니다.')
      }
    } catch (e) {
      setSaveState('error')
      setSaveMessage(e instanceof Error ? e.message : '저장하지 못했습니다.')
    }
  }

  /**
   * `저장` — **이 영상을 남긴다**(사용자 요청, 2026-09-08).
   *
   * ✅ **서버에 붙었다**(2026-09-11, 미결 `jin` 24번 5조각 해소). 전에는
   * 로컬 상태만 켜서 "떠날 때 안 지우기"로만 남겼는데, 실제로는 `POST
   * /videos/{id}/keep` 을 불러야 서버가 영구로 본다 — 안 부르면 (이 화면을
   * 정상적으로 떠나 `leftoverRef`가 지워도) 24시간 뒤 서버 백스톱이 결국
   * 지운다(사용자가 "분석 실패한 영상이 안 지워진다"고 지적한 그 자리).
   *
   * 🔴 **리포트를 따로 저장하지 않는다**(2026-09-10 에 바뀌었다). 리포트는
   * 분석이 끝나면 서버에 적재되므로(CCC 31) `keep` 호출만으로 충분하다.
   */
  async function saveReportToProfile() {
    if (!videoId) return
    setKeeping(true)
    setKeepError(null)
    try {
      await apiPost(`/api/videos/${encodeURIComponent(videoId)}/keep`, {})
      setReportSaved(true)
      // 저장했으니 더 이상 「미저장분」이 아니다 — 떠날 때 지우면 안 된다.
      leftoverRef.current = null
    } catch (e) {
      setKeepError(apiErrorMessage(e))
    } finally {
      setKeeping(false)
    }
  }

  /**
   * 🔴 **저장 없이 떠나면 그 영상을 지운다**(미결 `jin` 24번, 사용자 결정
   * 2026-09-08). 「예」에서 이미 S3 에 올라가 있어서, 안 지우면 분석만 해 보고
   * 마음에 안 든 영상이 영구히 쌓인다.
   *
   * 🔴 **`sendBeacon` 이 아니라 `fetch(keepalive)`** 다. beacon 은 POST 만
   * 보낼 수 있어 `DELETE` 를 실을 수가 없다. `keepalive` 는 문서가 사라져도
   * 요청을 끝까지 보낸다.
   *
   * ⚠️ **놓쳐도 된다.** 서버가 백스톱 스윕을 돌린다(`kept=false` · TTL 24시간,
   * 계약 3-8절의 `claim` 에 얹혀 있다). 이건 흔한 경우를 초 단위로 처리하는
   * 빠른 길일 뿐이라 실패를 사용자에게 알리지 않는다.
   */
  function dropLeftover() {
    const id = leftoverRef.current
    if (!id) return
    leftoverRef.current = null
    void fetch(`/api/videos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => {})
  }

  // 🔴 매 렌더에서 지금 값으로 맞춘다 — 위 `leftoverRef` 주석 참고.
  leftoverRef.current = reportSaved ? null : videoId

  /**
   * 떠날 때 한 번. 라우팅으로 이 화면을 벗어나는 것(정리 함수)과 창을 닫는
   * 것(`pagehide`)을 **같은 일**로 다룬다.
   *
   * 🔴 `beforeunload` 가 아니라 `pagehide` 다 — 뒤로 가기 캐시(bfcache)로
   * 들어갈 때도 불리고, 모바일에서 탭이 버려질 때 `beforeunload` 는 자주
   * 건너뛴다.
   */
  useEffect(() => {
    window.addEventListener('pagehide', dropLeftover)
    return () => {
      window.removeEventListener('pagehide', dropLeftover)
      dropLeftover()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 한 번만 건다. 지울 대상은 ref 가 늘 최신이다.
  }, [])

  /**
   * 관문을 물어도 되는가 — 관절이 안정적으로 붙었거나, **검출 자체가 꺼진**
   * 경우다.
   *
   * 🔴 검출 모델을 못 올렸으면(`trackFailed`) 관절이 영영 안 잡힌다. 그때까지
   * 막으면 그 사람은 분석을 아예 못 한다 — "따라가기만 꺼지고 분석은 그대로
   * 진행한다"는 이 화면의 기존 규칙과 같은 결로, 바로 묻는다.
   */
  const askable = poseSteady || trackFailed

  return (
    <div
      className="ss-shot"
      data-panel={panelIn && !leaving ? 'true' : undefined}
      data-video={started && !leaving ? 'true' : undefined}
      data-side={sideIn && !leaving ? 'true' : undefined}
      data-grown={grown && !leaving ? 'true' : undefined}
      data-mark={markIn && !leaving ? 'true' : undefined}
      data-closing={closing ? 'true' : undefined}
      data-picked={file ? 'true' : undefined}
      // 종목을 골랐는가 — 안 골랐으면 안내 줄이 펴진다(globals.css).
      data-sport={sport ?? undefined}
      data-leaving={leaving ? 'true' : undefined}
    >
      {/* 배경 사진 — 판이 들어오면 그만큼 오른쪽으로 비켜 준다. */}
      <FigureBackground className="ss-shot-figure" />

      {/* 사진의 왼쪽 변을 검정으로 잦아들게 하는 막. 사진에 마스크를 씌우지
          않고 **따로 한 겹**으로 둔 이유는 CSS 주석에 있다 — 켜고 끄는 것을
          부드럽게 하려면 불투명도를 전이시킬 수 있어야 한다. */}
      <div className="ss-shot-fade" aria-hidden="true" />

      {/* 🔴 **그림자만 오려 내는 필터.** 사진의 밝기를 알파로 바꾼 뒤
          (luminanceToAlpha) 어두운 곳만 1 로 남기고(feFuncA), 그 알파로 원본
          사진을 잘라 낸다(feComposite in) — 결과는 **인물 실루엣 모양의
          사진 조각**이다. 그걸 글자 위에 다시 덮으면 겹치는 부분만 사라진다.

          자르는 문턱은 밝기 0.08 ~ 0.13 사이다. 그 아래는 실루엣, 그 위는
          연기다. 계단이 아니라 짧은 경사라 실루엣 가장자리가 톱니지지 않는다.
          width/height 0 이라 자리를 차지하지 않는다 — 정의만 두는 자리다. */}
      <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
        <filter id="ss-shadow-cut" colorInterpolationFilters="sRGB">
          <feColorMatrix type="luminanceToAlpha" result="lum" />
          <feComponentTransfer in="lum" result="cut">
            <feFuncA type="linear" slope="-20" intercept="2.6" />
          </feComponentTransfer>
          <feComposite in="SourceGraphic" in2="cut" operator="in" />
        </filter>
      </svg>

      {/* 배경 사진 위의 큰 글자.

          🔴 **인물 그림자 뒤로 들어가야 한다**(사용자 요청). 사진은 한 장이라
          인물만 따로 떼어 위에 얹을 수가 없어서, `mix-blend-mode: overlay` 로
          푼다 — 이 혼합은 **바탕이 검을수록 글자를 어둡게** 만든다(어두운 쪽은
          곱하기, 밝은 쪽은 스크린). 인물 실루엣이 거의 순검정이라 그 위에서는
          글자가 통째로 사라지고, 밝은 연기 위에서만 떠오른다.

          장식이라 스크린리더에서 숨긴다 — 화면 이름은 왼쪽 판의 h1 이 한다. */}
      <p className="ss-shot-mark" aria-hidden="true">
        <span>VIDEO</span>
        <span>ANALYSIS</span>
        <span>AGENT</span>
      </p>

      {/* 오려 낸 그림자를 글자 **위에** 다시 덮는다. 같은 사진 · 같은 상자 ·
          같은 자르기라 자리가 저절로 맞는다 — SVG 좌표를 손으로 맞출 필요가
          없다. 덮인 자리는 원래 사진 그대로라 덮었다는 티도 안 난다. */}
      <div className="ss-shot-cut" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- 배경 사진과 같은 것을 다시 그린다 */}
        <img src="/home_figure.jpg" alt="" decoding="async" />
      </div>

      {/* ── 왼쪽 검은 판 — 영상을 올리는 곳 ─────────────────────────── */}
      <aside className="ss-shot-panel" aria-label="영상 올리기">
        <div className="ss-shot-head">
          <h1>영상 분석</h1>
          <p className="ss-shot-lead">
            경기 영상을 올리면 수준 · 역할 · 성향 세 축으로 정리해 드립니다.
            <br />
            하나의 점수로 매기지 않습니다.
          </p>
        </div>

        {/* 브라우저 창 모양의 틀. 참고한 화면에서 **신호등 점과 주소 알약만**
            남겼다(사용자 요청) — 뒤로/새로고침 같은 것은 여기서 할 일이 없다.
            알약에는 고른 영상의 이름이 뜬다. */}
        <div className="ss-shot-frame">
          <div className="ss-shot-frame-bar">
            <span className="ss-shot-frame-title">
              <span className="material-symbols-outlined" aria-hidden="true">
                movie
              </span>
              {file ? file.name : '고른 영상이 없습니다'}
            </span>

            {/* 머리줄 오른쪽 — 종목 알약 셋과 닫기 점.

                🔴 **장식 점 둘은 없앴다**(사용자 요청). 창 틀 흉내로 세 개를
                뒀었는데 누를 수 있는 것은 빨간 것 하나뿐이라, 나머지 둘은
                자리만 먹으면서 "눌리는 것처럼" 보였다. 종목 알약이 그 자리를
                가져간다. */}
            <span className="ss-shot-bar-right">
              {/* 🔴 **종목 알약 셋은 걷어냈다**(팀 결정, 2026-09-08: 일단 축구
                  영상만 넣는다). 고를 것이 하나뿐인 자리를 남겨 두면 무엇을
                  고르라는 것인지 알 수 없다.

                  🔴 **늘릴 때 여기를 도로 꽂는다.** `lib/sports.ts` 의
                  `DEFAULT_SPORT` 주석이 왜 그래야 하는지를 갖고 있다 —
                  그 상수만 바꾸고 이 자리를 안 되살리면 다른 종목 영상이
                  축구 루브릭으로 조용히 채점된다. */}

              {/* 🔴 **빨간 점이 아니라 「닫기」라고 적힌 알약이다**(사용자 요청,
                  2026-09-08: "다른 사람들이 아예 모르더라"). 창 틀 흉내로 둔
                  신호등 점이라 **누를 수 있다는 것도, 누르면 무엇이 되는지도**
                  모양만으로는 안 읽혔다. 색은 그대로 두고 글자를 얹는다 —
                  빨강은 "되돌린다"는 뜻을 계속 갖고 있다.

                  🔴 창 틀의 닫기 자리이므로 **시작한 뒤에도 그대로 있어야
                  한다** — 한때 시작하면 장식으로 돌려놨더니 "왜 사라지냐"는
                  말을 들었다. 영상이 있는 동안은 늘 누를 수 있고, 누르면
                  고르기 전으로 돌아간다.

                  영상이 없을 때 **같은 알약을 안 보이게** 두는 것은 자리를
                  지키기 위해서다 — 없애면 영상을 고르는 순간 머리줄의 것들이
                  알약 하나만큼 옆으로 튄다. `visibility` 라 자리는 남고
                  접근성 트리에서는 빠진다. */}
              {file ? (
                <button type="button" className="ss-shot-close" onClick={reset}>
                  닫기
                </button>
              ) : (
                <span className="ss-shot-close" data-ghost="true" aria-hidden="true">
                  닫기
                </span>
              )}
            </span>
          </div>

          {/* 🔴 비교가 뜨면 **이 상자가 반으로 갈린다** — 내 영상은 오른쪽으로
              밀리고 왼쪽에 선수 영상이 들어온다(사용자 요청). 자리를 나누는
              일만 여기서 하고, 안의 것들은 제 크기대로 따라간다. */}
          {/* 🔴 **행 비율(55/45)을 인라인 스타일로 직접 건다**(2026-09-19,
              사용자 지적 — "세 순간 카드가 안 뜬다"). `[data-moments='true']`
              CSS 선택자에 맡겼더니, 이 상자에 같은 값을 노리는 규칙이
              여러 벌 걸려 있어(`.ss-shot-frame-body[data-compare='true']` ·
              `.ss-shot[data-grown='true'] .ss-shot-frame-body[data-compare='true']`
              등 — 위 특이도 주석 참고) 실제로는 몇 벌인지 눈으로 다 못 셌다.
              `.ss-shot-moments`가 `min-height: 0` · `overflow: hidden`이라
              그 규칙이 하나라도 어긋나면 카드 줄이 소리 없이 0px 로 접힌다.
              인라인 스타일은 그 어떤 외부 규칙보다 항상 이기므로, 이 값 하나만
              보면 되게 만든다. */}
          <div
            className="ss-shot-frame-body"
            data-compare={compare === 'shown' ? 'true' : undefined}
            data-moments={compare === 'shown' && compareMotion.status === 'ready' ? 'true' : undefined}
            style={
              compare === 'shown' && compareMotion.status === 'ready'
                ? { gridTemplateRows: '55fr 45fr' }
                : undefined
            }
          >
            {/* ⚠️ **데모 클립이다** — 선수 영상을 찾는 경로가 계약에도 에이전트에도
                없다(위 `COMPARE` 주석). 진짜가 붙으면 `src` 만 갈아 끼운다. */}
            {compare === 'shown' && compareWho && (
              <ComparePlayer
                key={compareWho.id}
                src={compareWho.src}
                label={`${compareWho.name} 영상`}
                closing={closing}
                kickingLeg={compareMotion.status === 'ready' ? compareMotion.player.moments.kickingLeg : null}
                seekTo={
                  moment && compareMotion.status === 'ready'
                    ? compareMotion.player.moments[moment] / compareMotion.player.motion.fps
                    : null
                }
              />
            )}
            {compare === 'shown' && compareWho && compareMotion.status === 'ready' && (
              <CompareMoments
                playerName={compareWho.name}
                player={compareMotion.player}
                user={compareMotion.user}
                mirrored={mirrored}
                onToggleMirror={() => setMirrorOverride(!mirrored)}
                selected={moment}
                onSelect={toggleMoment}
              />
            )}
            {file ? (
              <>
                <video
                  ref={previewRef}
                  src={file.url}
                  // 🔴 묶는 동안에는 **기본 컨트롤을 끈다.** 묶는 판이 그 위를
                  // 덮어 어차피 못 누르고, 우리 컨트롤과 둘이 겹쳐 보인다.
                  controls={!(started && !subject)}
                  playsInline
                  // 끝나면 처음부터 다시 — 사용자가 직접 세우기 전에는 멈추지
                  // 않는다(사용자 요청). 분석하는 내내 자리를 지켜야 하는 화면이라
                  // 마지막 프레임에서 굳어 있으면 멈춘 것처럼 보인다.
                  loop
                  /* 🔴 **올리자마자 돈다**(사용자 요청, 2026-09-08). 전에는
                     `loop` 만 있고 첫 프레임에서 멈춰 있어서, 무엇을 올렸는지
                     보려면 재생을 한 번 눌러야 했다(실측: `paused: true`). */
                  autoPlay
                  /* 🔴 **소리를 끈 채로만 자동 재생이 허용된다.** 브라우저 정책이라
                     `muted` 없이 `autoPlay` 만 주면 `play()` 가 거부되고 그대로
                     멈춰 있는다 — 조용히 실패해서 원인을 못 찾는다. 소리는 컨트롤
                     에서 켤 수 있다. */
                  muted
                  /* ⚠️ React 는 `muted` 를 **속성이 아니라 프로퍼티로** 놓는데,
                     src 가 갈릴 때 순서에 따라 늦게 붙는 경우가 있다. 여기서 한 번
                     더 못박고 직접 튼다 — 정책에 막히면 조용히 넘어간다(그때는
                     사용자가 누르면 된다). */
                  onLoadedData={(e) => {
                    const el = e.currentTarget
                    el.muted = true
                    void el.play().catch(() => {})
                  }}
                  aria-label={file.name}
                  /**
                   * 🔴 **문지기.** 묶는 동안 우리가 시키지 않은 재생이 시작되면
                   * 곧바로 도로 세운다(위 `wantPlayRef` 주석). 분석이 시작된
                   * 뒤에는 막지 않는다 — 그때는 그냥 재생 중인 영상이다.
                   */
                  onPlay={() => {
                    if (started && !subject && !wantPlayRef.current) {
                      previewRef.current?.pause()
                    }
                  }}
                />

                {/* 🔴 **분석할 사람을 끌어서 묶는 판.** 판이 다 자란 뒤에만
                    나온다(사용자 요청) — 작은 창 틀에서는 사람이 너무 작아
                    정확히 묶을 수가 없다. 파이프라인 순서와도 맞는다:
                    전처리 다음이 '자세 추적' 이고, 누구를 따라갈지가 그
                    앞에 와야 한다.

                    자리만 덮을 뿐 흐름에 없으므로(absolute) 붙였다 뗐다 해도
                    판의 키가 흔들리지 않는다. */}
                {/* 🔴 묶은 사람을 **정말로 따라가는** 네모. 판 자체는 자리만
                    덮고 클릭을 안 먹는다(pointer-events: none) — 영상의 재생
                    컨트롤이 그 아래 있다. 되살리는 것은 **잎사귀(버튼)에서만**
                    이다(홈 바닥줄 · 추천 판에서 세 번 데인 자리). */}
                {started && subject?.box && !trackFailed && !closing && (
                  <div
                    ref={trackRef}
                    className="ss-shot-track"
                    data-lost={lost ? 'true' : undefined}
                    aria-hidden="true"
                  >
                    {/* 🔴 관절 막대기. `preserveAspectRatio="none"` 로 고정
                        격자(1000×1000)를 상자에 늘려 맞추고, 선 굵기만
                        `vector-effect="non-scaling-stroke"` 로 그 늘림에서
                        빼낸다 — 안 그러면 가로세로 비율만큼 선이 찌그러진다.

                        관절점은 **길이 0 인 선**이다. 둥근 끝이 붙어 점으로
                        보이므로, 원을 17개 만들 것 없이 path 하나면 된다. */}
                    <svg
                      className="ss-shot-pose"
                      viewBox="0 0 1000 1000"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      focusable="false"
                    >
                      {/* 🔴 회색이 **먼저** 온다 — 초록이 그 위에 그려져야
                          겹쳐 선 사람들 사이에서 내 사람이 묻히지 않는다. */}
                      <path
                        ref={otherBoneRef}
                        className="ss-shot-bone ss-shot-bone-other"
                        vectorEffect="non-scaling-stroke"
                      />
                      <path
                        ref={otherJointRef}
                        className="ss-shot-joint ss-shot-joint-other"
                        vectorEffect="non-scaling-stroke"
                      />
                      <path ref={boneRef} className="ss-shot-bone" vectorEffect="non-scaling-stroke" />
                      <path ref={kickRef} className="ss-shot-bone ss-shot-bone-kick" vectorEffect="non-scaling-stroke" />
                      <path ref={jointRef} className="ss-shot-joint" vectorEffect="non-scaling-stroke" />
                      <path ref={jointCoreRef} className="ss-shot-joint-core" vectorEffect="non-scaling-stroke" />
                    </svg>

                    {/* 자리는 위의 rAF 가 직접 쓴다 — 초당 60번 바뀌는 값을
                        React 상태에 두면 그만큼 다시 그린다. */}
                    <div ref={boxRef} className="ss-shot-track-box">
                      {/* 방송 화면의 실시간 표시처럼 읽히게(사용자 요청, 2026-09-14).
                          판 전체가 `aria-hidden` 이라 낭독기에는 안 간다 — 놓친
                          사실은 오른쪽 판의 알림 한 줄(`.ss-shot-lost`)이 한글로 말한다. */}
                      <span className="ss-shot-track-tag">
                        {lost ? (
                          'SIGNAL LOST'
                        ) : (
                          <>
                            <i className="ss-shot-track-dot" />
                            LIVE TRACKING
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                )}

                {started && !subject && (
                  <div
                    ref={pickRef}
                    className="ss-shot-pick"
                    onPointerDown={dragStart}
                    onPointerMove={dragMove}
                    onPointerUp={dragEnd}
                    onPointerCancel={dragEnd}
                  >
                    {rect && (
                      <div
                        className="ss-shot-pick-box"
                        style={{
                          left: `${rect.x * 100}%`,
                          top: `${rect.y * 100}%`,
                          width: `${rect.w * 100}%`,
                          height: `${rect.h * 100}%`,
                        }}
                      />
                    )}
                    {/* 무엇을 하라는 것인지 영상 위에도 적는다 — 오른쪽 판은
                        1.3초 뒤에야 떠오르고, 그 전에 사람은 이미 화면을 보고
                        있다. 네모를 긋기 시작하면 비켜 준다. */}
                    <p className="ss-shot-pick-lead" data-drawn={rect ? 'true' : undefined}>
                      분석할 사람을 끌어서 네모로 묶어 주세요
                    </p>

                    {/* 🔴 첫 프레임에 그 사람이 없을 수 있다(사용자 요청) —
                        돌려 보고 원하는 자리에서 세운 뒤 묶는다.

                        🔴 `stopPropagation` 이 **꼭 있어야 한다.** 이 줄은 묶는
                        판의 자식이라, 막대를 끄는 pointerdown 이 위로 올라가면
                        그 순간 네모가 그려지기 시작한다. */}
                    <div
                      className="ss-shot-scrub"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="ss-shot-scrub-play"
                        aria-label={playing ? '멈춤' : '재생'}
                        onClick={togglePlay}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {playing ? 'pause' : 'play_arrow'}
                        </span>
                      </button>

                      {/* range 인 이유는 키보드다 — 화살표로 프레임을 옮길 수
                          있어야 끌 수 없는 사람도 자리를 고를 수 있다. */}
                      <input
                        className="ss-shot-scrub-bar"
                        type="range"
                        min={0}
                        max={duration || 0}
                        step={0.05}
                        value={Math.min(time, duration || 0)}
                        aria-label="영상 위치"
                        onChange={(e) => seek(Number(e.target.value))}
                      />

                      <span className="ss-shot-scrub-time">
                        {fmtTime(time)} / {fmtTime(duration)}
                      </span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <label
                className="ss-shot-drop"
                data-dragging={dragging ? 'true' : undefined}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  pick(e.dataTransfer.files[0])
                }}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  upload
                </span>
                <strong>영상을 여기에 놓으세요</strong>
                <span className="ss-shot-drop-note">
                  눌러서 고를 수도 있습니다 · 한 번에 한 클립
                </span>

                {/* 🔴 **찍는 법을 여기서 말한다.** 세 가지 다 실제로 겪은 것이다 —
                    카메라가 따라 움직이면 화면이 통으로 흘러 그 사람을 놓치고,
                    몸이 잘리면 볼 관절이 없고, 비슷한 옷을 입은 사람이 옆에
                    있으면 헷갈린다. 올리기 전에 알아야 다시 안 찍는다.

                    떨구는 자리 안에 두는 이유: 영상을 고르면 같이 사라져야 하고,
                    위쪽 설명(`ss-shot-lead`)에 붙이면 그 상자의 상한(320px)을
                    넘겨 아랫줄이 조용히 잘린다. */}
                <ul className="ss-shot-tips">
                  {/* 🔴 줄표 앞이 **권하는 말**, 뒤가 그 까닭이다. 앞을 통째로
                      온전한 흰색으로 두어 눈이 권하는 말만 훑고 지나갈 수 있게
                      한다(사용자 요청) — 까닭은 궁금할 때만 읽으면 된다.

                      🔴 셋 다 "…면 좋습니다" 로 맞춘다(사용자 요청). "해
                      주세요 · 들어와야 합니다" 는 **안 지키면 못 올린다**는
                      말로 읽히는데, 실제로는 그런 영상도 받아서 분석한다 —
                      잘 나오는 조건을 알려 주는 것이지 조건을 거는 게 아니다.
                      고르는 것은 올리는 사람 몫으로 남긴다. */}
                  <li>
                    <b>카메라는 고정하면 좋습니다</b> — 따라 움직이면 놓치기 쉽습니다
                  </li>
                  {/* 🔴 **무슨 일이 생기는지까지 말한다**(사용자 요청, 2026-12-01).
                      「자세는 발끝까지 봅니다」만으로는 넘겨 읽혔다 — 실제로
                      허리 아래만 크게 찍힌 영상을 올렸더니 브라우저 검출기
                      (MoveNet, 전신으로 학습)가 그 사람을 못 찾아 **뒤에 선
                      골키퍼가 대신 잡혔다.** */}
                  <li>
                    <b>옆에서, 온몸이 화면 안에 들어오면 좋습니다</b> — 허리 아래만 크게
                    찍히면 사람을 못 찾아 다른 사람이 잡힐 수 있습니다
                  </li>
                  <li>
                    <b>혼자 나올수록 좋습니다</b> — 여럿이면 비슷한 옷과 헷갈립니다
                  </li>
                </ul>
                {/* 파일 입력은 라벨 안에 두되 눈에서만 숨긴다 — display:none 은
                    일부 브라우저에서 키보드로 못 닿는다. */}
                <input
                  ref={inputRef}
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  aria-label="분석할 영상"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </label>
            )}
          </div>
        </div>

        {/* 시작한 뒤에는 지운다 — 판이 물러나는 동안 화면 밖에 남아 있으면
            키보드로는 여전히 닿아서 두 번 시작할 수 있다. */}
        {/* 🔴 **늘 DOM 에 있다.** 붙였다 뗐다 하면 그 순간 판의 키가 확 바뀌어
            안쪽 것들이 툭 떨어진다 — 영상을 고를 때(버튼이 생김)도, 닫을 때
            (버튼이 사라짐)도 그랬다. 접히고 펴지는 것은 CSS 가 하고
            (`data-picked`), 여기서는 못 누르게 잠그기만 한다. */}
        {
          <button
            type="button"
            className="ss-shot-start"
            disabled={!ready || grown}
            onClick={start}
            // 🔴 backdrop-filter 는 **인라인으로만** 준다 — globals.css 에 두면
            // Lightning CSS 를 지나며 떨어져 나간 전례가 있다(추천 판).
            style={{
              backdropFilter: 'blur(var(--ss-glass-blur)) saturate(var(--ss-glass-saturate))',
              WebkitBackdropFilter: 'blur(var(--ss-glass-blur)) saturate(var(--ss-glass-saturate))',
            }}
          >
            분석 시작하기
          </button>
        }

        {/* 🔴 **「종목을 먼저 골라 주세요」한 줄은 걷어냈다**(2026-09-08).
            고를 자리가 없어졌으니 영영 안 펴지는 안내였다 — 남겨 두면 다음
            사람이 "왜 안 뜨나"를 쫓는다. 종목을 다시 늘릴 때 이 안내도 같이
            돌아온다(`lib/sports.ts` 의 `DEFAULT_SPORT` 주석). */}
      </aside>

      {/* ── 오른쪽 떠 있는 판 — 진행 · 리포트 · 대화 ────────────────── */}
      <aside className="ss-shot-side" aria-label="리포트와 대화">
        <header className="ss-shot-side-head">
          <h2>{done ? '리포트' : subject ? '보고 있습니다' : '분석할 사람'}</h2>
          {/* 🔴 **이 단추는 리포트를 내 프로필에 남긴다**(사용자 요청,
              2026-09-08). 영상을 올리는 일은 **「예」로 옮겼다** — 미결
              「누구를 분석 대상으로 고를지」의 현황표가 *"`이 사람으로 분석`
              → S3 저장은 다른 버튼이다"* 로 지적한 자리다. 지금은 관절이
              그 사람에게 붙은 것을 확인한 순간 올라간다.

              🔴 **리포트가 다 나온 뒤에만 눌린다** — 남기는 것이 그 결과다.
              그리고 **올라간 영상이 있어야** 눌린다(`videoId`) — 매달 데가
              없으면 남길 수가 없다.

              ⚠️ 이 자리에 있던 **'다른 영상'** 은 없앴다(사용자 요청). 고르기 전으로
              되돌리는 길은 창 틀의 **「닫기」 알약**에 그대로 있다 —
              길이 하나 없어진 것이 아니라 자리를 옮긴 것이다.

              🔴 **`report.state === 'ready'` 가 아니면 눌러도 안 된다**
              (2026-09-11) — 분석이 실패·반려로 끝났으면 남길 리포트가 없다.
              눌리게 두면 서버가 그대로 임시로 두고 결국 지워지는데, 사용자는
              "저장했는데 왜 사라지나"로 오해한다. 단추 자체는 그대로
              둔다 — 기다리는 동안 무엇이 나올지 미리 보여주는 자리였다
              (`test_리포트가_끝나기_전에는_저장이_잠겨_있다`). */}
          {/* 🔴 **「저장」 왼쪽**이다(사용자 요청). 리포트가 다 나온 뒤에만
              나온다 — 비교할 것이 아직 없으면 누를 데가 있으면 안 된다. */}
          {/* 🔴 두 단추는 **한 묶음**이다(`.ss-shot-side-actions`, 2026-09-15) — 머리줄이
              `space-between` 이라 따로 두면 비교 단추가 가운데에 떴다(사용자 지적). */}
          <div className="ss-shot-side-actions">
            {done && (
              <button
                type="button"
                className="ss-shot-compare-open"
                aria-expanded={compare !== 'idle'}
                onClick={() => (compare === 'idle' ? setCompare('picking') : closeCompare())}
              >
                선수와 비교하기
              </button>
            )}
            <button
              type="button"
              className="ss-shot-again"
              disabled={!videoId || !done || report?.state !== 'ready' || reportSaved || keeping}
              onClick={() => void saveReportToProfile()}
            >
              {reportSaved ? '내 프로필에 저장됨' : keeping ? '저장하는 중…' : '내 프로필에 리포트 저장'}
            </button>
          </div>
        </header>

        {keepError && (
          <p className="ss-shot-save-msg" data-tone="error">
            {keepError}
          </p>
        )}

        {/* 🔴 **머리줄 바로 아래에서 펴진다** — 리포트는 그만큼 아래로 밀린다
            (사용자 요청). 접기는 `grid-template-rows`(0fr → 1fr) 다: 상한과
            실제 높이가 다르면 전환이 안 보이는 구간에서 소모돼 속도가 튄다.

            🔴 고르는 줄과 「찾는 중」이 **같은 자리**를 쓴다 — 이름 둘이
            사라지고 그 자리에 문장이 들어오므로 판이 안 들썩인다. */}
        <div className="ss-shot-compare" data-open={compare !== 'idle' ? 'true' : 'false'}>
          <div>
            {compare === 'picking' ? (
              <div className="ss-shot-compare-picks">
                {COMPARE.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ss-shot-compare-pick"
                    onClick={() => startCompare(p)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="ss-shot-compare-msg" role="status">
                {compare === 'searching' ? (
                  <>
                    영상과 비슷한 {compareWho?.name}의 영상을 찾고 있는 중입니다
                    {/* 🔴 점을 **글자로 찍지 않는다.** `...` 을 문자열로 돌리면
                        글자 폭이 바뀌어 문장이 좌우로 뜬다 — 셋을 각각 요소로
                        두고 불투명도만 차례로 켠다. */}
                    <span className="ss-shot-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </>
                ) : compare === 'shown' ? (
                  compareMotion.status === 'extracting' ? (
                    <>두 영상에서 자세를 뽑는 중 · {compareMotion.progress}%</>
                  ) : compareMotion.status === 'failed' ? (
                    <>이 영상에서 슈팅 순간을 찾지 못했습니다 — {compareMotion.reason}</>
                  ) : (
                    <>{compareWho?.name}와 세 순간을 아래에 겹쳐 놓았습니다.</>
                  )
                ) : null}
              </p>
            )}
          </div>
        </div>

        {/* 반려·오류 사유 — 성공(saved)은 진행 단계가 넘어가는 것으로 보인다.
            🔴 **다만 「앞서 올린 것과 같다」는 성공했을 때도 적는다**(CCC 48) —
            그 사실은 등록 응답에만 실려 와서, 여기서 안 보여 주면 다시 볼
            방법이 없다. 단계는 그대로 넘어간다(막는 것이 아니라 안내다). */}
        {saveMessage &&
          (saveState === 'rejected' || saveState === 'error' || saveState === 'saved') && (
          <p className="ss-shot-save-msg" data-tone={saveState}>
            {saveMessage}
            {/* 🔴 올리다 실패한 것은 **다시 해 볼 수 있어야 한다.** 첫 칸에서
                멈춘 채 길이 없으면 영상을 다시 고르는 수밖에 없다. */}
            {saveState === 'error' && (
              <button type="button" className="ss-shot-pick-auto" onClick={() => void saveToServer()}>
                다시 시도
              </button>
            )}
          </p>
        )}

        {/* 어디에서 다시 볼 수 있는지 밝힌다. 🔴 **「이 브라우저에만」이 아니다**
            — 2026-09-10 부터 리포트는 서버에 있다(CCC 31). 그전 문구를 그대로
            두면 다른 기기에서 보이는데도 안 보인다고 말하게 된다. */}
        {reportSaved && (
          <p className="ss-shot-save-msg" role="status">
            내 프로필의 「분석 영상」 아래에서 다시 볼 수 있습니다.
          </p>
        )}

        {/* 시작을 누르기 전에는 단계도 리포트도 그리지 않는다 — 판이 화면
            밖에 있더라도 아무 일도 없는 진행 표시가 DOM 에 남으면 안 된다.
            고르기만 한 단계에서는 아직 아무것도 안 하고 있다. */}
        {/* 놓쳤으면 말한다. 🔴 **분석을 멈추지는 않는다** — 에이전트도
            "검출 실패 프레임은 지표 계산에서 배제한다"(agent/README)로
            같은 자리를 다룬다. 멈추는 게 아니라 그 구간을 빼는 것이 맞다.

            🔴 **`!confirmed` 를 넣었다**(2026-09-11, 사용자 지적) — 이 배너는
            **관문**(「이 사람이 맞습니까?」 전) 용이다. 「예」를 누른 뒤에는
            대상이 이미 `subjectAnchor()` 로 잘려 서버에 올라간 뒤라, 그 뒤에
            도는 이 화면의 라이브 따라가기(재생 루프가 사람 없는 프레임을
            지날 때도 도는 장식일 뿐이다)가 "놓쳤다"고 말해도 **실제 분석과
            무관하다** — 사용자에게는 "분석 중인데 프레임을 놓쳤다"는, 진행
            중인 진짜 작업이 잘못된 것처럼 읽힌다.

            🔴 더 나쁘게는 `다시 묶기`(`repick`)가 `setSubject(null)` 을
            불러 화면을 "사람을 골라 주세요" 단계로 되돌린다 — 이미 업로드·
            분석이 시작된 뒤에 눌리면 `confirmed`는 `true`인 채 `subject`만
            비어 뒤죽박죽인 화면이 되고, 다시 확인해 「예」를 또 누르면
            `saveToServer()` 가 다시 불려 **같은 클립이 두 번 업로드**된다. */}
        {started && subject && !confirmed && (trackFailed || lost) && (
          <div className="ss-shot-lost" role="status">
            <span>
              {trackFailed
                ? '검출 모델을 불러오지 못해 따라가기만 꺼졌습니다. 분석은 그대로 진행됩니다.'
                : '잠깐 놓쳤습니다. 다시 잡히면 이어서 따라갑니다 — 그동안의 프레임은 빼고 봅니다.'}
            </span>
            {!trackFailed && (
              <button type="button" className="ss-shot-pick-auto" onClick={repick}>
                다시 묶기
              </button>
            )}
          </div>
        )}

        {started && (!subject ? (
          /* 🔴 **아직 아무것도 보지 않는다.** 누구를 볼지 정해지기 전에
             진행 단계를 그리면, 대상과 무관하게 분석이 이미 돌고 있는 것처럼
             읽힌다 — 그러면 네모를 왜 그려야 하는지가 사라진다. */
          <div className="ss-shot-pickside">
            <p>
              영상에서 <b>분석할 사람</b>을 끌어서 네모로 묶어 주세요. 그 사람만
              끝까지 따라가며 봅니다.
            </p>
            <p className="ss-shot-pickside-note">
              첫 화면에 안 보이면 <b>돌려 보다가</b> 원하는 자리에서 세우고 묶으면
              됩니다. 다시 끌면 새로 그려집니다.
            </p>

            <div className="ss-shot-pick-acts">
              <button
                type="button"
                className="ss-shot-pick-go"
                disabled={!rect}
                onClick={() => commit(rect)}
              >
                이 사람으로 분석
              </button>
              {/* 🔴 끌 수 없는 입력 장치(키보드만 쓰는 경우)의 **유일한 길**이다.
                  동시에 계약의 `side` 와 같은 규칙이기도 하다 — 지정을 생략하면
                  에이전트의 자동 판별을 쓴다. */}
              <button type="button" className="ss-shot-pick-auto" onClick={() => commit(null)}>
                자동으로 고르기
              </button>
            </div>

            {/* 🔴 **무엇을 볼지 고르는 자리**(사용자 요청, 2026-09-08).
                올린 사람이 자기가 뭘 보고 싶은지 모를 수 있어서, **에이전트가
                실제로 채점하는 항목**을 그대로 내놓는다 — 지어낸 목록이
                아니라 `agent/rubrics/<종목>.yaml` 의 `criteria[].name` 이다
                (`lib/rubricFocus.ts` 가 그 사본을 들고 있다).

                🔴 **종목당 열린 루브릭(status: active) 하나만** 낸다. 루브릭
                파일이 그 규칙을 스스로 적어 두었다 — draft 인 인사이드 패스 ·
                타격 · 레이업은 목록에 없다.

                🔴 **아무것도 안 고른 것이 「전체적으로」다.** 상태를 따로 두면
                "전체인데 팔로스루도 고른" 앞뒤 안 맞는 경우가 생긴다. */}
            {sport && (
              <div className="ss-shot-focus">
                <p className="ss-shot-focus-head">
                  <b>{FOCUS[sport].motion}</b>에서 어디를 집중해서 볼까요?
                </p>

                <ul className="ss-shot-focus-list">
                  <li>
                    <button
                      type="button"
                      className="ss-shot-focus-chip"
                      data-on={focus.length === 0 ? 'true' : undefined}
                      aria-pressed={focus.length === 0}
                      onClick={() => setFocus([])}
                    >
                      전체적으로
                    </button>
                  </li>
                  {FOCUS[sport].items.map((it) => {
                    const on = focus.includes(it.id)
                    return (
                      <li key={it.id}>
                        <button
                          type="button"
                          className="ss-shot-focus-chip"
                          data-on={on ? 'true' : undefined}
                          aria-pressed={on}
                          onClick={() =>
                            setFocus((now) =>
                              on ? now.filter((x) => x !== it.id) : [...now, it.id],
                            )
                          }
                        >
                          {it.label}
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {/* ⚠️ 고른 것을 아직 못 보낸다는 사실을 숨기지 않는다 —
                    공개 여부 · 카드 꾸미기와 같은 규칙이다. */}
                <p className="ss-shot-focus-note">
                  {focus.length === 0
                    ? '고르지 않으면 전체를 봅니다.'
                    : '아직 이 선택은 화면에만 남습니다 — 서버로 보낼 자리가 준비 중입니다.'}
                </p>
              </div>
            )}
          </div>
        ) : !confirmed ? (
          /* 🔴 **관문**(사용자 요청, 2026-09-08). 대상이 정해져도 곧바로 분석이
             돌지 않는다 — 먼저 관절만 그리고, 그것이 **그 사람에게** 붙은 것을
             눈으로 확인받는다.

             왜 이 자리에 관문을 두는가: 「예」가 곧 S3 업로드 방아쇠다. 관절이
             안 붙은 영상이 올라가면 **서버도 누구를 보고 리포트를 써야 할지
             모른다.** 여기서 막으면 그런 영상은 올라가지도 않는다. */
          <div className="ss-shot-confirm" data-ready={askable ? 'true' : undefined}>
            {askable ? (
              <>
                <p className="ss-shot-confirm-q">이 사람이 맞습니까?</p>
                <p className="ss-shot-confirm-note">
                  {trackFailed
                    ? '검출 모델을 불러오지 못해 관절을 그리지 못했습니다. 그대로 진행할 수 있습니다.'
                    : '묶은 사람에게 관절이 붙었습니다. 「예」를 누르면 이 영상이 올라가고 분석이 시작됩니다.'}
                </p>
                {/* 🔴 **무엇을 보기로 했는지 여기서 다시 말한다.** 확인하는
                    자리에 확인할 것이 다 있어야 한다 — 앞 화면으로 돌아가
                    기억해 낼 일을 만들지 않는다. */}
                {sport && (
                  <p className="ss-shot-confirm-focus">
                    볼 것:{' '}
                    <b>
                      {focus.length === 0
                        ? '전체적으로'
                        : FOCUS[sport].items
                            .filter((it) => focus.includes(it.id))
                            .map((it) => it.label)
                            .join(' · ')}
                    </b>
                  </p>
                )}
                <div className="ss-shot-pick-acts">
                  <button type="button" className="ss-shot-pick-go" onClick={confirmSubject}>
                    예
                  </button>
                  {/* 🔴 「아니요」가 하는 일은 `다시 묶기` 와 정확히 같다 —
                      영상을 세우고 묶는 판으로 돌아간다. 함수를 나누지 않았다. */}
                  <button type="button" className="ss-shot-pick-auto" onClick={repick}>
                    아니요
                  </button>
                </div>
              </>
            ) : (
              /* 아직 붙는 중 — 무엇을 기다리는지 말한다. 빈 판으로 두면
                 멈춘 것처럼 보인다. */
              <p className="ss-shot-confirm-wait" role="status">
                관절을 찾고 있습니다…
              </p>
            )}
          </div>
        ) : done ? (
          /* 🔴 리포트 그림은 `/me` 와 **같은 것을 쓴다**(ReportView) — 두 벌로
             두면 한쪽만 늙는다. */
          /* 🔴 **「아직」과 「없다」를 갈라 그린다** — 분석 중인 클립에 빈 판을
             보이면 결과가 없는 것으로 읽힌다(미결 `paik` 7번의 「하지 말 것」). */
          /* 🔴 **`not-ready`·`error`는 여기 안 온다.** `done` 은 위 폴링
             효과가 `report` 와 **같은 순간에만** 세운다(2026-09-11) — 도는
             중이거나 네트워크가 잠깐 안 될 때는 `done` 이 그대로 거짓이라
             이 자리에 못 온다. 그래서 여기 남는 결말은 `ready`·`failed`·
             `missing` 셋뿐이고, 「다시 확인」 단추는 (폴링이 이미 하고
             있어서) 쓸 일이 없어 없앴다. */
          report?.state === 'ready' ? (
            <>
              <ReportView report={report.report} />
              {compare === 'shown' &&
                compareWho &&
                (compareMotion.status === 'ready' || compareMotion.status === 'failed') && (
                  <CompareSummary
                    playerName={compareWho.name}
                    request={summaryRequest}
                    failedReason={compareMotion.status === 'failed' ? compareMotion.reason : null}
                    onSelect={toggleMoment}
                    onClose={closeCompare}
                  />
                )}
            </>
          ) : (
            <div className="ss-report-wait" role="status">
              <p>
                {report?.state === 'failed'
                  ? `분석에 실패했습니다 — ${report.reason}`
                  : '그 영상을 찾을 수 없습니다.'}
              </p>
            </div>
          )
        ) : (
          <ol className="ss-steps" aria-label="분석 진행">
            {STEPS.map((s, i) => {
              const state = i < step ? 'done' : i === step ? 'now' : 'todo'
              return (
                <li key={s.key} className="ss-step" data-state={state}>
                  <span className="ss-step-dot" aria-hidden="true" />
                  <span className="ss-step-text">
                    <span className="ss-step-label">{s.label}</span>
                    <span className="ss-step-note">{s.note}</span>
                  </span>
                  {/* 진행 상태는 색으로만 말하지 않는다 — 스크린리더에도 적는다. */}
                  <span className="sr-only">
                    {state === 'done' ? '끝남' : state === 'now' ? '진행 중' : '대기'}
                  </span>
                </li>
              )
            })}
          </ol>
        ))}

        <AnalysisChat />
      </aside>
    </div>
  )
}
