import { create } from 'zustand'

type RippleState = {
  selectedId: string | null
  categoryFilter: string | null
  commodityFilter: string | null
  hoveredId: string | null
  basketOpen: boolean

  select: (id: string | null) => void
  setCategoryFilter: (id: string | null) => void
  setCommodityFilter: (c: string | null) => void
  setHovered: (id: string | null) => void
  toggleBasket: () => void
}

export const useRipple = create<RippleState>((set) => ({
  selectedId: null,
  categoryFilter: null,
  commodityFilter: null,
  hoveredId: null,
  basketOpen: false,

  // Selecting an event closes the basket panel
  select: (id) => set({ selectedId: id, basketOpen: false }),
  setCategoryFilter: (id) => set({ categoryFilter: id, commodityFilter: null }),
  setCommodityFilter: (c) => set({ commodityFilter: c, categoryFilter: null }),
  setHovered: (id) => set({ hoveredId: id }),
  // Opening basket clears selected event so both panels don't overlap
  toggleBasket: () =>
    set((s) => ({ basketOpen: !s.basketOpen, selectedId: s.basketOpen ? s.selectedId : null })),
}))
