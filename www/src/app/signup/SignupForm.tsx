'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { apiErrorMessage, apiPost } from '@/lib/api/client'
import { useRateLimitLock } from '@/lib/api/rateLimit'
import Field from '@/components/ui/Field'
import PillButton from '@/components/ui/PillButton'
import GoogleSignInButton from '@/components/auth/GoogleSignInButton'
import AuthShell from '@/components/auth/AuthShell'

const FAINT = 'color-mix(in srgb, var(--ss-fg) 40%, transparent)'
const MUTED = 'color-mix(in srgb, var(--ss-fg) 60%, transparent)'

/**
 * 회원가입 폼. `page.tsx`(서버 컴포넌트)가 그린다.
 *
 * `demoReset` — **서버 없는 시연(`USE_MOCK=1`)인가**(2026-12-01, 사용자 요청).
 * 그때는 가입한 계정 · 만든 팀이 서버 메모리에만 있어 서버가 잠들거나 다시 뜨면
 * 사라진다. 모르고 가입한 사람이 나중에 「계정이 없어졌다」고 읽지 않게 미리 말한다.
 * 🔴 `USE_MOCK` 은 서버 전용 값이라(`NEXT_PUBLIC_` 아님) 여기서 못 읽는다 — 그래서
 * 페이지가 읽어 넘긴다.
 */
export default function SignupForm({ demoReset = false }: { demoReset?: boolean }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  /* 🔴 로그인과 **같은 제한**을 받는다(계약 1번) — 같은 훅을 쓴다. */
  const limit = useRateLimitLock()

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (limit.locked) return
    setError(null)
    setBusy(true)
    try {
      await apiPost('/api/auth/signup', { email, password, nickname })
      // 가입은 로그인이 아니다. 세션이 없으니 로그인 화면으로 보낸다.
      router.push('/login')
    } catch (err) {
      if (!limit.lockFrom(err)) setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      formTitle="계정을 만들어요"
      formDescription="이메일과 비밀번호로 몇 초 만에 가입하세요."
      footer={
        <>
          <p className="max-w-sm text-xs" style={{ color: FAINT }}>
            계속 진행하면 이용약관과 개인정보처리방침에 동의하는 것으로 간주됩니다.
          </p>
          <p className="text-sm" style={{ color: MUTED }}>
            이미 계정이 있으신가요?{' '}
            <Link href="/login" style={{ color: 'var(--ss-accent)' }}>
              로그인
            </Link>
          </p>
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex w-full flex-col gap-4">
        {demoReset && (
          /* 🔴 호박색 — 분석 리포트의 「데모 결과」 표시와 같은 색이다. 같은
             뜻(이건 시연이다)을 같은 색으로 말한다. 민트는 「누를 것」의 색이라 피한다. */
          <p
            role="note"
            className="rounded-xl px-3 py-2.5 text-xs leading-relaxed"
            style={{
              border: '1px dashed color-mix(in srgb, #f5b942 70%, transparent)',
              background: 'color-mix(in srgb, #f5b942 10%, transparent)',
              color: 'color-mix(in srgb, var(--ss-fg) 85%, transparent)',
            }}
          >
            <b style={{ color: '#f5b942' }}>데모 환경입니다.</b> 가입한 계정과 만든 팀은 일정 시간이
            지나면 초기화됩니다. 바로 둘러보시려면{' '}
            <Link href="/login" style={{ color: 'var(--ss-accent)' }}>
              로그인 화면
            </Link>
            의 「심사위원용 로그인」을 이용해 주세요.
          </p>
        )}
        <Field label="이메일" type="email" value={email} onChange={setEmail} required />
        <Field
          label="비밀번호"
          type="password"
          value={password}
          onChange={setPassword}
          required
          minLength={8}
          hint="8자 이상"
          revealable
        />
        <Field
          label="닉네임"
          value={nickname}
          onChange={setNickname}
          required
          minLength={1}
          maxLength={20}
          hint="1~20자"
        />
        {(error || limit.note) && (
          <p role="alert" className="text-sm" style={{ color: 'var(--ss-error)' }}>
            {limit.note ?? error}
          </p>
        )}
        <PillButton type="submit" disabled={busy || limit.locked} className="mt-2 w-full">
          가입하기
        </PillButton>
        <GoogleSignInButton onError={setError} text="signup_with" limit={limit} />
      </form>
    </AuthShell>
  )
}
