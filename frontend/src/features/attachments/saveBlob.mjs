// 받은 파일 내용을 임시 a[download] 링크로 저장하고 주소는 잠시 뒤 해제한다. 포트폴리오 첨부 패널과 공개 화면이 함께 쓴다.
/** env는 시험에서 브라우저 객체를 바꿔 끼우는 자리다. */
export function saveBlob(blob, name, env = globalThis) {
  const url = env.URL.createObjectURL(blob)
  const link = env.document.createElement('a')
  link.href = url
  link.download = name
  env.document.body.appendChild(link)
  link.click()
  link.remove()
  // 곧바로 해제하면 일부 브라우저가 내려받기를 시작하기 전에 주소를 잃는다
  env.setTimeout(() => env.URL.revokeObjectURL(url), 1000)
}
