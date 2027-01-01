// 바텀 시트를 끌어 놓았을 때 닫을지 정한다: 시트 높이의 1/4 또는 80px 중 짧은 쪽을 넘기면 닫는다.
export const closesSheet = (distance, height) => distance > Math.min(height / 4, 80)
