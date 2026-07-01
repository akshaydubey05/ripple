/** Human commodity labels for the representative market tickers. */
export const TICKER_LABELS: Record<string, string> = {
  'KC=F': 'Coffee',
  'CC=F': 'Cocoa',
  'CL=F': 'Crude Oil',
  'BZ=F': 'Brent Crude',
  'NG=F': 'Natural Gas',
  'ZC=F': 'Corn',
  'ZS=F': 'Soybeans',
  'ZW=F': 'Wheat',
  'ZR=F': 'Rice',
  'HG=F': 'Copper',
  'GC=F': 'Gold',
}

export function tickerLabel(ticker: string): string {
  return TICKER_LABELS[ticker] ?? ticker
}
