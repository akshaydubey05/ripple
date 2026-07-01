/** Great-circle (spherical) interpolation between two [lon, lat] points. */

const DEG = Math.PI / 180

/**
 * Point at fraction `f` (0..1) along the great circle from a to b.
 * Used to animate a "comet" travelling along each ripple arc.
 */
export function interpolateGreatCircle(
  a: [number, number],
  b: [number, number],
  f: number,
): [number, number] {
  const lon1 = a[0] * DEG
  const lat1 = a[1] * DEG
  const lon2 = b[0] * DEG
  const lat2 = b[1] * DEG

  // Angular distance between the two points.
  const sinDLat = Math.sin((lat2 - lat1) / 2)
  const sinDLon = Math.sin((lon2 - lon1) / 2)
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(h)))

  if (d < 1e-9) return [a[0], a[1]] // coincident points

  const A = Math.sin((1 - f) * d) / Math.sin(d)
  const B = Math.sin(f * d) / Math.sin(d)

  const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2)
  const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2)
  const z = A * Math.sin(lat1) + B * Math.sin(lat2)

  const lat = Math.atan2(z, Math.sqrt(x * x + y * y))
  const lon = Math.atan2(y, x)
  return [lon / DEG, lat / DEG]
}

/** Whether the user prefers reduced motion (disables the comet animation). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}
