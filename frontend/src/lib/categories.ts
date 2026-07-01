import {
  Flame,
  CloudLightning,
  Mountain,
  Snowflake,
  Waves,
  Sun,
  Wind,
  Activity,
  TriangleAlert,
  Factory,
  Thermometer,
  Droplets,
  CircleHelp,
  type LucideIcon,
} from 'lucide-react'

export type CategoryMeta = {
  id: string
  label: string
  /** hex color, also used to tint deck.gl markers */
  color: string
  rgb: [number, number, number]
  icon: LucideIcon
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const RAW: Array<Omit<CategoryMeta, 'rgb'>> = [
  { id: 'wildfires', label: 'Wildfires', color: '#ff5722', icon: Flame },
  { id: 'severeStorms', label: 'Severe Storms', color: '#00b4ff', icon: CloudLightning },
  { id: 'volcanoes', label: 'Volcanoes', color: '#ff2d55', icon: Mountain },
  { id: 'seaLakeIce', label: 'Sea & Lake Ice', color: '#6fe3ff', icon: Snowflake },
  { id: 'floods', label: 'Floods', color: '#2979ff', icon: Waves },
  { id: 'drought', label: 'Drought', color: '#ffb300', icon: Sun },
  { id: 'dustHaze', label: 'Dust & Haze', color: '#c9a227', icon: Wind },
  { id: 'earthquakes', label: 'Earthquakes', color: '#ff9100', icon: Activity },
  { id: 'landslides', label: 'Landslides', color: '#a1887f', icon: TriangleAlert },
  { id: 'snow', label: 'Snow', color: '#e0f7ff', icon: Snowflake },
  { id: 'manmade', label: 'Manmade', color: '#b388ff', icon: Factory },
  { id: 'tempExtremes', label: 'Temp Extremes', color: '#ff6e40', icon: Thermometer },
  { id: 'waterColor', label: 'Water Color', color: '#26c6da', icon: Droplets },
]

const FALLBACK: CategoryMeta = {
  id: 'unknown',
  label: 'Unknown',
  color: '#9e9e9e',
  rgb: hexToRgb('#9e9e9e'),
  icon: CircleHelp,
}

export const CATEGORIES: Record<string, CategoryMeta> = Object.fromEntries(
  RAW.map((c) => [c.id, { ...c, rgb: hexToRgb(c.color) }]),
)

export function categoryMeta(id: string | undefined | null): CategoryMeta {
  if (id && CATEGORIES[id]) return CATEGORIES[id]
  return FALLBACK
}
