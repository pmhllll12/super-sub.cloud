import { describe, expect, it } from 'vitest'
import { toPlainText } from './plainText'

describe('toPlainText', () => {
  it('배포 화면에 나온 답에서 마크다운 기호를 걷어 낸다', () => {
    const raw =
      '골키퍼 용병 후보를 찾았어요. * **이골키**님 (서울 강남 거주) * **특징**: 공중볼 처리에 강합니다.'
    expect(toPlainText(raw)).toBe(
      '골키퍼 용병 후보를 찾았어요. 이골키님 (서울 강남 거주) 특징: 공중볼 처리에 강합니다.',
    )
  })

  it('줄 머리의 목록·제목 기호를 지운다', () => {
    expect(toPlainText('## 후보\n- 이골키\n* 김선우')).toBe('후보\n이골키\n김선우')
  })

  it('평범한 문장은 그대로 둔다', () => {
    const s = '3-2로 이겼어요! 토요일 저녁 7시, 장소는 어디인가요?'
    expect(toPlainText(s)).toBe(s)
  })
})
