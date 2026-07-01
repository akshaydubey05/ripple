export type Good = {
  id: string
  name: string
  emoji: string
  commodities: string[]
  ticker: string
  description: string
}

export const GOODS_CATALOG: Good[] = [
  { id: 'coffee',      name: 'Coffee',       emoji: '☕', commodities: ['coffee'],                         ticker: 'KC=F', description: 'Your morning brew' },
  { id: 'chocolate',   name: 'Chocolate',    emoji: '🍫', commodities: ['cocoa'],                          ticker: 'CC=F', description: 'Cocoa-based goods' },
  { id: 'gas',         name: 'Fuel',         emoji: '⛽', commodities: ['crude oil', 'refined fuel'],      ticker: 'CL=F', description: 'Vehicle fuel' },
  { id: 'heating',     name: 'Home Heating', emoji: '🔥', commodities: ['natural gas', 'LNG'],             ticker: 'NG=F', description: 'Gas & heating bills' },
  { id: 'bread',       name: 'Bread',        emoji: '🍞', commodities: ['wheat'],                          ticker: 'ZW=F', description: 'Wheat-based foods' },
  { id: 'corn',        name: 'Corn',         emoji: '🌽', commodities: ['corn'],                           ticker: 'ZC=F', description: 'Corn, snacks, feed' },
  { id: 'rice',        name: 'Rice',         emoji: '🍚', commodities: ['rice'],                           ticker: 'ZR=F', description: 'Staple grain' },
  { id: 'cooking-oil', name: 'Cooking Oil',  emoji: '🫙', commodities: ['palm oil', 'soybeans', 'sunflower oil'], ticker: 'ZS=F', description: 'Vegetable oils' },
  { id: 'gold',        name: 'Gold',         emoji: '💍', commodities: ['gold'],                           ticker: 'GC=F', description: 'Precious metal' },
  { id: 'electronics', name: 'Electronics',  emoji: '🔌', commodities: ['copper', 'semiconductors'],      ticker: 'HG=F', description: 'Devices & wiring' },
]

export type Outlook = 'RISING' | 'WATCH' | 'STABLE'

/** Determine price outlook from 30d trend + active event threat count. */
export function computeOutlook(changePct: number, threatCount: number): Outlook {
  if (changePct > 3 || (changePct > 1 && threatCount > 0)) return 'RISING'
  if (threatCount > 0 || Math.abs(changePct) > 1) return 'WATCH'
  return 'STABLE'
}

const LS_KEY = 'ripple_basket'

export function loadBasket(): string[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return []
    return JSON.parse(raw) as string[]
  } catch {
    return []
  }
}

export function saveBasket(ids: string[]): void {
  localStorage.setItem(LS_KEY, JSON.stringify(ids))
}
