// 기록을 끝내도 되는지 묻는다. 온라인이면 끝낸 뒤 되돌릴 수 있어 묻지 않고, 오프라인이면 되돌릴 수 없어 먼저 묻는다(DEC-313).
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { tr } from '../../store/locale'

export const confirmStop = async () => navigator.onLine !== false || tbConfirm({ title: tr('기록을 멈출까요?'), confirmLabel: tr('기록 종료') })
