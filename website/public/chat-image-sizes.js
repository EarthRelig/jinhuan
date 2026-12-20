// 比例 × 清晰度 → 具体像素。服务端 src/services/image-space-sizes.ts 用同一张表校验，修改时两处一起改。
// 长边固定为 1024 / 2048 / 4096，两边都取 64 的倍数；4K 的非方形比例受 16 MP 解码上限约束，短边相应收小。
export const IMAGE_RATIOS = ['1:1', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9']
export const IMAGE_TIERS = [
  { id: '1k', label: '1K' },
  { id: '2k', label: '2K' },
  { id: '4k', label: '4K' },
]
export const IMAGE_SIZE_TABLE = {
  '1:1': { '1k': '1024x1024', '2k': '2048x2048', '4k': '3968x3968' },
  '3:4': { '1k': '768x1024', '2k': '1536x2048', '4k': '3072x4096' },
  '4:3': { '1k': '1024x768', '2k': '2048x1536', '4k': '4096x3072' },
  '2:3': { '1k': '704x1024', '2k': '1344x2048', '4k': '2688x4096' },
  '3:2': { '1k': '1024x704', '2k': '2048x1344', '4k': '4096x2688' },
  '9:16': { '1k': '576x1024', '2k': '1152x2048', '4k': '2304x4096' },
  '16:9': { '1k': '1024x576', '2k': '2048x1152', '4k': '4096x2304' },
}

export const sizeFor = (ratio, tier) => IMAGE_SIZE_TABLE[ratio]?.[tier] ?? null

/** 反查具体像素对应的比例与清晰度；自定义尺寸返回 null。 */
export function describeSize(size) {
  for (const ratio of IMAGE_RATIOS) for (const { id, label } of IMAGE_TIERS)
    if (IMAGE_SIZE_TABLE[ratio][id] === size) return { ratio, tier: id, label: `${ratio} · ${label}` }
  return null
}

export const sizeLabel = size => !size ? '未指定尺寸' : describeSize(size)?.label ?? size
