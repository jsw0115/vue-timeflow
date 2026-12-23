// 이어 붙인 안내 문구를 문장마다 옮길 수 있게 나눈다.
/** 마침표 뒤 한 칸에서 나누고 마침표는 앞 문장에 남긴다. 정규식 lookbehind는 Safari 16.4 미만에서 문법 오류라 쓰지 않는다. */
export const splitSentences = (text) => String(text ?? '').split('. ').map((part, i, all) => (i < all.length - 1 ? part + '.' : part))
