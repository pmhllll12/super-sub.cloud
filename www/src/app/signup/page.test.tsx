import { render, screen } from '@testing-library/react'
import SignupPage from './page'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

/**
 * 🔴 **서버 없는 시연에서만 「초기화된다」고 말한다**(사용자 요청, 2026-12-01).
 * mock 은 가입한 계정을 서버 메모리에만 두어 서버가 잠들면 사라진다. 실서버에서
 * 같은 말을 띄우면 **멀쩡한 계정이 지워진다는 거짓말**이 된다.
 */
describe('회원가입 화면 — 데모 초기화 안내', () => {
  const prev = process.env.USE_MOCK
  afterEach(() => {
    if (prev === undefined) delete process.env.USE_MOCK
    else process.env.USE_MOCK = prev
  })

  it('USE_MOCK=1 이면 초기화 안내와 심사위원용 로그인 길을 보여 준다', () => {
    process.env.USE_MOCK = '1'
    render(<SignupPage />)
    expect(screen.getByText('데모 환경입니다.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '로그인 화면' })).toHaveAttribute('href', '/login')
  })

  it('실서버(USE_MOCK 아님)에서는 안 보인다', () => {
    delete process.env.USE_MOCK
    render(<SignupPage />)
    expect(screen.queryByText('데모 환경입니다.')).toBeNull()
  })
})
