// 약관·처리방침·고객지원에 보일 운영자 이름과 연락처. 저장소에 적지 않고 빌드할 때 VITE_OPERATOR_*로 받는다(IMP-101·102, .env.example).
export function readOperator(env = {}) {
  const text = (key) => String(env[key] ?? '').trim()
  const name = text('VITE_OPERATOR_NAME'), email = text('VITE_OPERATOR_EMAIL'), phone = text('VITE_OPERATOR_PHONE')
  const reachable = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  return { name, email: reachable ? email : '', phone, privacyOfficer: text('VITE_PRIVACY_OFFICER'), ready: Boolean(name && reachable) }
}
export const operator = readOperator(import.meta.env)
