// 与 public/chat-image-sizes.js 同一张表：比例 × 清晰度 → 具体像素。修改时两处一起改。
export const IMAGE_SIZE_TABLE: Record<string, Record<'1k' | '2k' | '4k', string>> = {
  '1:1': { '1k': '1024x1024', '2k': '2048x2048', '4k': '3968x3968' },
  '3:4': { '1k': '768x1024', '2k': '1536x2048', '4k': '3072x4096' },
  '4:3': { '1k': '1024x768', '2k': '2048x1536', '4k': '4096x3072' },
  '2:3': { '1k': '704x1024', '2k': '1344x2048', '4k': '2688x4096' },
  '3:2': { '1k': '1024x704', '2k': '2048x1344', '4k': '4096x2688' },
  '9:16': { '1k': '576x1024', '2k': '1152x2048', '4k': '2304x4096' },
  '16:9': { '1k': '1024x576', '2k': '2048x1152', '4k': '4096x2304' },
}
export const IMAGE_PRESET_SIZES = new Set(Object.values(IMAGE_SIZE_TABLE).flatMap(row => Object.values(row)))
export const isPresetImageSize = (size: unknown): size is string => typeof size === 'string' && IMAGE_PRESET_SIZES.has(size)
export function describeImageSize(size: string) {
  for (const [ratio, row] of Object.entries(IMAGE_SIZE_TABLE))
    for (const [tier, value] of Object.entries(row)) if (value === size) return { ratio, tier }
  return null
}
