import SignupForm from './SignupForm'

/**
 * 회원가입 — 폼은 `SignupForm`(클라이언트)이 그린다.
 *
 * 🔴 **여기가 서버 컴포넌트인 이유는 `USE_MOCK` 하나다**(2026-12-01). 서버 전용
 * 값이라 클라이언트 폼에서는 못 읽는다. 서버 없는 시연이면 「가입한 계정은
 * 초기화된다」 안내를 켠다 — 실서버에서는 계정이 남으므로 안 띄운다.
 */
export default function SignupPage() {
  return <SignupForm demoReset={process.env.USE_MOCK === '1'} />
}
