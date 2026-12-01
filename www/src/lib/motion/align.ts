/**
 * 두 뼈대를 겹치는 셈 — 🔴 **골반 중점 원점 · 몸통 길이 1.** 키 · 카메라 거리를 지우고
 * 자세 차이만 남긴다. 가로 좌표에는 `aspect` 를 곱해 화면 비율을 되돌린다.
 */
import type { Point } from '@/lib/pose'
import { skeletonShapes } from '@/lib/skeleton'
import { KP, mid, seen } from './angles'
import type { Leg, Moments } from './types'

/**
 * 허벅지(골반→무릎) 길이를 몸통 길이로 바꾸는 비. 사람 몸의 평균 비율로 몸통(어깨 중점→골반
 * 중점)이 허벅지의 약 1.2배다. 어깨를 못 잡았을 때만 쓰는 근사라 정확할 필요는 없다 —
 * 뼈대가 카드 안에 알맞은 크기로 들어가기만 하면 된다.
 */
const TORSO_PER_THIGH = 1.2

/**
 * 몸통 길이 — 어깨를 잡았으면 그대로 재고, 못 잡았으면 **허벅지로 어림한다.**
 *
 * 🔴 **어깨가 없다고 그리지 않으면 안 된다**(2026-12-01, 사용자 지적 — 「아래에
 * 내 초록 선이 안 나온다」). 하체만 찍힌 클립 · 멀리 작게 찍힌 사람은 어깨를 자주
 * 놓치는데, 무릎 각은 골반 · 무릎 · 발목만으로 재지므로 **숫자는 나오고 뼈대만
 * 사라졌다.** 차는 동작에서 보여야 하는 것은 하체라, 어깨가 없으면 다리로 크기를 잡는다.
 */
function torsoLength(pose: Point[], h: Point, aspect: number): number | null {
  const s = mid(pose[KP.lShoulder], pose[KP.rShoulder])
  if (s) return Math.hypot((s.x - h.x) * aspect, s.y - h.y)
  const thighs = [
    [pose[KP.lHip], pose[KP.lKnee]],
    [pose[KP.rHip], pose[KP.rKnee]],
  ]
    .filter(([hip, knee]) => seen(hip) && seen(knee))
    .map(([hip, knee]) => Math.hypot((knee.x - hip.x) * aspect, knee.y - hip.y))
  if (thighs.length === 0) return null
  return (thighs.reduce((a, b) => a + b, 0) / thighs.length) * TORSO_PER_THIGH
}

export function normalizePose(pose: Point[], aspect: number, flip: boolean): (Point | null)[] | null {
  // 원점은 골반 중점 — 한쪽만 잡혔으면 그 골반으로 대신한다(어깨 없는 경우와 같은 이유).
  const lHip = pose[KP.lHip]
  const rHip = pose[KP.rHip]
  const h = mid(lHip, rHip) ?? (seen(lHip) ? lHip : seen(rHip) ? rHip : null)
  if (!h) return null
  const torso = torsoLength(pose, h, aspect)
  if (!torso) return null
  const sign = flip ? -1 : 1
  return pose.map((p) =>
    seen(p) ? { x: (sign * (p.x - h.x) * aspect) / torso, y: (p.y - h.y) / torso, score: p.score } : null,
  )
}

/**
 * 🔴 **차는 방향이 다를 때만 뒤집는다.** 차는 발만 다를 때 뒤집으면 방향이 오히려
 * 갈린다. 판별이 틀릴 수 있어 화면에 되돌리는 토글을 둔다.
 */
export function shouldMirror(player: Moments, user: Moments): boolean {
  return player.direction !== user.direction
}

/**
 * 정규화 좌표 → SVG 격자(0~size) 의 뼈 · 차는 다리 · 관절. 몸통 1 = size/4.2, 골반은 가운데보다
 * 조금 위(0.48). 모양(머리 원 · 척추 · 관절 고리)은 영상 위 뼈대와 같다(`lib/skeleton.ts`).
 * 카드는 정사각 격자를 늘리지 않으므로 가로 · 세로 px 비가 같다.
 *
 * 🔴 선 자세는 몸통 1 기준 **머리 끝 ≈ 1.8 위 · 발목 ≈ 1.85 아래**다. 예전 값(size/3.6, 0.42)은
 * 얼굴 점까지만 들어가서, 머리를 원으로 바꾸자 원 윗부분이 viewBox 위로 나가 **잘렸다**
 * (2026-09-15). 카드 글자 위치와는 무관하다 — SVG 가 제 판 밖을 자른다.
 */
export function skeletonPath(
  points: (Point | null)[],
  size = 1000,
  kickingLeg: Leg | null = null,
): { bones: string; kick: string; joints: string } {
  const unit = size / 4.2
  const ox = size / 2
  const oy = size * 0.48
  const pts = points.map((p) => (p ? { x: ox + p.x * unit, y: oy + p.y * unit } : null))
  return skeletonShapes(pts, { kickingLeg })
}
