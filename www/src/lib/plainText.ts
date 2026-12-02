/**
 * 챗봇 말풍선은 글자를 그대로 그린다 — 프롬프트로 마크다운을 막아도 모델이
 * 가끔 `**이골키**님` · `* **특징**:` 을 섞어 낸다(2026-12-02 배포 화면).
 * `/api/chat` 이 답을 내보내기 전에 한 번 더 걷어 낸다. 강조 기호와 목록·제목
 * 기호만 지우고 글은 남긴다.
 */
export function toPlainText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^[ \t]*(?:[*\-+]|#{1,6})[ \t]+/gm, '')
    .replace(/(^|\s)\*\s+(?=\S)/g, '$1')
    .replace(/\*\*/g, '')
    .trim()
}
