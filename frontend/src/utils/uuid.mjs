// crypto.randomUUID가 없는 iOS 14(Safari 15.4 전)·비보안 문맥에서도 v4 UUID를 만든다(D13). 요청 ID·클라이언트 ID에 쓴다.
export function uuid(source = globalThis.crypto) {
  if (typeof source?.randomUUID === 'function') return source.randomUUID()
  const bytes = source.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40 // 버전 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // RFC 4122 변형
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
