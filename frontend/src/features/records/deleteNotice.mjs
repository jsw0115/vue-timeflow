// 삭제 확인 창에 붙이는 "어디에서 지워지는지" 안내 문구를 저장 방식(server·local·demo)별로 돌려준다.
import { tr } from '../../store/locale'

/** 모르는 모드는 로컬로 본다(로컬 저장을 서버 저장처럼 말하지 않는 쪽). */
export function deleteScopeText(mode) {
  if (mode === 'server') return tr('계정에서 지워져 다른 기기에서도 사라지고 되돌릴 수 없어요.')
  if (mode === 'demo') return tr('이 화면의 예시 목록에서만 지워지고 서버에는 저장되지 않아요. 새로고침하면 처음 상태로 돌아와요.')
  return tr('이 브라우저에서만 지워지고 서버에는 없어요. 되돌릴 수 없어요.')
}
