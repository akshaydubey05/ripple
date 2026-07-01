import { useEffect, useMemo, useRef, useState } from 'react'
import { ScatterplotLayer, ArcLayer } from '@deck.gl/layers'
import { MapboxOverlay, type MapboxOverlayProps } from '@deck.gl/mapbox'
import { Map, useControl } from 'react-map-gl/maplibre'
import type { StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

import type { EventFeature, RippleArc } from '@/lib/api'
import { categoryMeta } from '@/lib/categories'
import { interpolateGreatCircle, prefersReducedMotion } from '@/lib/geo'
import { useRipple } from '@/store'

// Free, token-less dark raster base map (CARTO dark_all).
const MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    carto: {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap © CARTO',
    },
  },
  layers: [{ id: 'carto-dark', type: 'raster', source: 'carto' }],
}

const INITIAL_VIEW_STATE = { longitude: 10, latitude: 25, zoom: 1.6 }
const ACCENT: [number, number, number] = [216, 255, 0]

// Base marker radius: scaled by magnitude (earthquakes/GDACS alerts), or a fixed
// size for events without an intensity value (EONET).
function markerRadius(magnitude: number): number {
  if (!magnitude || magnitude <= 0) return 6
  return Math.max(5, Math.min(14, 4 + (magnitude - 3) * 1.5))
}

function DeckOverlay(props: MapboxOverlayProps) {
  const overlay = useControl(() => new MapboxOverlay(props))
  overlay.setProps(props)
  return null
}

export function MapView({ features, arcs }: { features: EventFeature[]; arcs: RippleArc[] }) {
  const { selectedId, hoveredId, select, setHovered } = useRipple()

  // Arcs belonging to the selected event get the bold animated treatment.
  const selectedArcs = useMemo(
    () => arcs.filter((a) => a.event_id === selectedId),
    [arcs, selectedId],
  )

  // Animation clock (0..1 loop) for the travelling comet — only runs when an
  // event is selected and the user hasn't asked for reduced motion.
  const [t, setT] = useState(0)
  const raf = useRef<number | null>(null)
  useEffect(() => {
    if (selectedArcs.length === 0 || prefersReducedMotion()) return
    const loop = () => {
      setT((prev) => (prev + 0.006) % 1)
      raf.current = requestAnimationFrame(loop)
    }
    raf.current = requestAnimationFrame(loop)
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current)
    }
  }, [selectedArcs.length])

  const layers = useMemo(() => {
    // 1) Faint global web — every ripple arc, low opacity, category-tinted.
    const web = new ArcLayer<RippleArc>({
      id: 'ripple-web',
      data: arcs,
      greatCircle: true,
      getSourcePosition: (a) => a.source,
      getTargetPosition: (a) => a.target,
      getSourceColor: (a) => {
        const [r, g, b] = categoryMeta(a.category_id).rgb
        return [r, g, b, selectedId ? 22 : 45]
      },
      getTargetColor: (a) => {
        const [r, g, b] = categoryMeta(a.category_id).rgb
        return [r, g, b, selectedId ? 14 : 28]
      },
      getWidth: 1,
      widthUnits: 'pixels',
      updateTriggers: { getSourceColor: [selectedId], getTargetColor: [selectedId] },
    })

    // 2) Bold arcs for the selected event.
    const bold = new ArcLayer<RippleArc>({
      id: 'ripple-selected',
      data: selectedArcs,
      greatCircle: true,
      getSourcePosition: (a) => a.source,
      getTargetPosition: (a) => a.target,
      getSourceColor: [...ACCENT, 230],
      getTargetColor: [...ACCENT, 120],
      getWidth: 2.5,
      widthUnits: 'pixels',
    })

    // 3) Event points, color-coded, brutalist black outline.
    const points = new ScatterplotLayer<EventFeature>({
      id: 'events',
      data: features,
      pickable: true,
      stroked: true,
      filled: true,
      radiusUnits: 'pixels',
      getPosition: (f) => f.geometry.coordinates,
      getFillColor: (f) => {
        const [r, g, b] = categoryMeta(f.properties.category_id).rgb
        return [r, g, b, 230]
      },
      getLineColor: [10, 10, 10, 255],
      lineWidthUnits: 'pixels',
      getLineWidth: 2,
      getRadius: (f) => {
        const base = markerRadius(f.properties.magnitude)
        if (f.properties.id === selectedId) return base + 5
        if (f.properties.id === hoveredId) return base + 2
        return base
      },
      radiusMinPixels: 4,
      radiusMaxPixels: 20,
      onClick: (info) => {
        const f = info.object as EventFeature | undefined
        if (f) select(f.properties.id)
      },
      onHover: (info) => {
        const f = info.object as EventFeature | undefined
        setHovered(f ? f.properties.id : null)
      },
      updateTriggers: { getRadius: [selectedId, hoveredId] },
    })

    // 4) Selected-event accent ring.
    const ring = selectedId
      ? new ScatterplotLayer<EventFeature>({
          id: 'selected-ring',
          data: features.filter((f) => f.properties.id === selectedId),
          stroked: true,
          filled: false,
          radiusUnits: 'pixels',
          getPosition: (f) => f.geometry.coordinates,
          getLineColor: [...ACCENT, 255],
          lineWidthUnits: 'pixels',
          getLineWidth: 3,
          getRadius: 18,
          radiusMinPixels: 16,
        })
      : null

    // 5) Comets travelling along each selected arc (head + faded trail).
    const comet = new ScatterplotLayer<RippleArc>({
      id: 'ripple-comet',
      data: selectedArcs,
      radiusUnits: 'pixels',
      stroked: true,
      getPosition: (a) => interpolateGreatCircle(a.source, a.target, t),
      getFillColor: [...ACCENT, 255],
      getLineColor: [10, 10, 10, 255],
      lineWidthUnits: 'pixels',
      getLineWidth: 1.5,
      getRadius: 5,
      updateTriggers: { getPosition: [t] },
    })
    const trail = new ScatterplotLayer<RippleArc>({
      id: 'ripple-comet-trail',
      data: selectedArcs,
      radiusUnits: 'pixels',
      getPosition: (a) => interpolateGreatCircle(a.source, a.target, (t + 1 - 0.05) % 1),
      getFillColor: [...ACCENT, 90],
      getRadius: 3,
      updateTriggers: { getPosition: [t] },
    })

    return ring
      ? [web, bold, points, ring, trail, comet]
      : [web, bold, points, trail, comet]
  }, [arcs, selectedArcs, features, selectedId, hoveredId, t, select, setHovered])

  return (
    <Map
      initialViewState={INITIAL_VIEW_STATE}
      mapStyle={MAP_STYLE}
      attributionControl={false}
      cursor={hoveredId ? 'pointer' : 'grab'}
    >
      <DeckOverlay interleaved layers={layers} />
    </Map>
  )
}
