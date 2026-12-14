interface Parsed {
  core: number[]
  pre?: string
}

function parseVersion(v: string): Parsed {
  const cleaned = v.trim().replace(/^v/i, '')
  const [corePart, ...rest] = cleaned.split('-')
  const core = corePart.split('.').map((p) => parseInt(p, 10) || 0)
  return { core, pre: rest.length > 0 ? rest.join('-') : undefined }
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  const len = Math.max(pa.core.length, pb.core.length)
  for (let i = 0; i < len; i++) {
    const d = (pa.core[i] ?? 0) - (pb.core[i] ?? 0)
    if (d !== 0) return d
  }
  // Same core: a prerelease ranks below the release.
  if (!pa.pre && !pb.pre) return 0
  if (!pa.pre) return 1
  if (!pb.pre) return -1
  const ia = pa.pre.split('.')
  const ib = pb.pre.split('.')
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const x = ia[i]
    const y = ib[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny) {
      const d = Number(x) - Number(y)
      if (d !== 0) return d
    } else if (nx) return -1
    else if (ny) return 1
    else {
      const d = x.localeCompare(y)
      if (d !== 0) return d
    }
  }
  return 0
}
