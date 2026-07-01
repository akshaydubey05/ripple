/** A tiny hard-edged brutalist sparkline (no smoothing, no axes). */
export function Sparkline({
  series,
  width = 96,
  height = 28,
  color = '#0a0a0a',
}: {
  series: number[]
  width?: number
  height?: number
  color?: string
}) {
  if (series.length < 2) return null

  const min = Math.min(...series)
  const max = Math.max(...series)
  const span = max - min || 1
  const stepX = width / (series.length - 1)

  const points = series
    .map((v, i) => {
      const x = i * stepX
      const y = height - ((v - min) / span) * height
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} className="block" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
    </svg>
  )
}
