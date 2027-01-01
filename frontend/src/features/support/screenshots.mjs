// 고른 그림을 브라우저에서 다시 그려 보낼 스크린샷으로 만든다. 받은 파일을 그대로 보내지 않는다.

export const MAX_SCREENSHOTS = 3
export const MAX_BYTES = 3 * 1024 * 1024
const MAX_SIDE = 2560
const TYPES = ['image/png', 'image/jpeg', 'image/webp']

export function fitSize(width, height, limit) {
  const scale = Math.min(1, limit / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** {blob, url, width, height}를 돌려주고, 못 만들면 화면에 보일 문구를 던진다. url은 쓴 쪽이 해제한다. */
export async function prepareScreenshot(file, env = globalThis) {
  if (!TYPES.includes(file.type)) throw new Error('PNG, JPG, WebP 그림만 붙일 수 있어요.')
  const source = env.URL.createObjectURL(file)
  try {
    const picture = new env.Image()
    await new Promise((resolve, reject) => {
      picture.onload = resolve
      picture.onerror = () => reject(new Error('그림을 읽을 수 없어요. 다른 파일을 골라 주세요.'))
      picture.src = source
    })
    const size = fitSize(picture.naturalWidth, picture.naturalHeight, MAX_SIDE)
    const draw = async (type, quality) => {
      const canvas = env.document.createElement('canvas')
      Object.assign(canvas, size)
      const context = canvas.getContext('2d')
      // JPEG에는 투명이 없어 흰 바탕을 먼저 칠한다
      if (type === 'image/jpeg') { context.fillStyle = 'white'; context.fillRect(0, 0, size.width, size.height) }
      context.drawImage(picture, 0, 0, size.width, size.height)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality))
      if (!blob) throw new Error('그림을 읽을 수 없어요. 다른 파일을 골라 주세요.')
      return blob
    }
    const tries = [...(file.type === 'image/png' ? [['image/png']] : []), ['image/jpeg', 0.9], ['image/jpeg', 0.8]]
    for (const [type, quality] of tries) {
      const blob = await draw(type, quality)
      if (blob.size <= MAX_BYTES) return { blob, url: env.URL.createObjectURL(blob), ...size }
    }
    throw new Error('파일이 너무 커요. 더 작은 그림을 골라 주세요.')
  } finally { env.URL.revokeObjectURL(source) }
}
