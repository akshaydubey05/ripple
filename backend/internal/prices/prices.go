// Package prices fetches recent commodity price trends from the keyless Yahoo
// Finance chart API (ticker maps 1:1, e.g. "KC=F"). Results are cached in-memory
// by ticker with a long TTL — commodity prices barely move minute-to-minute, and
// this keeps us friendly to the source. A failed fetch degrades gracefully (the
// caller simply omits the sparkline).
package prices

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const cacheTTL = 6 * time.Hour

// Quote is the trimmed price summary the frontend renders.
type Quote struct {
	Ticker    string    `json:"ticker"`     // our ticker, e.g. "KC=F"
	Last      float64   `json:"last"`       // most recent close
	ChangePct float64   `json:"change_pct"` // % change over the returned window
	Series    []float64 `json:"series"`     // recent closes (oldest -> newest) for a sparkline
}

type Service struct {
	http  *http.Client
	mu    sync.Mutex
	cache map[string]cached
}

type cached struct {
	quote *Quote
	at    time.Time
}

func New() *Service {
	return &Service{http: &http.Client{Timeout: 15 * time.Second}, cache: map[string]cached{}}
}

// Get returns a cached or freshly-fetched quote. Returns nil (no error) when the
// ticker is empty or the source has no data, so callers can skip it cleanly.
func (s *Service) Get(ctx context.Context, ticker string) (*Quote, error) {
	if strings.TrimSpace(ticker) == "" {
		return nil, nil
	}

	s.mu.Lock()
	if c, ok := s.cache[ticker]; ok && time.Since(c.at) < cacheTTL {
		s.mu.Unlock()
		return c.quote, nil
	}
	s.mu.Unlock()

	quote, err := s.fetch(ctx, ticker)
	if err != nil {
		return nil, err
	}

	s.mu.Lock()
	s.cache[ticker] = cached{quote: quote, at: time.Now()}
	s.mu.Unlock()
	return quote, nil
}

// GetMany fetches several tickers, skipping any that fail or have no data.
func (s *Service) GetMany(ctx context.Context, tickers []string) map[string]*Quote {
	out := map[string]*Quote{}
	seen := map[string]bool{}
	for _, t := range tickers {
		if t == "" || seen[t] {
			continue
		}
		seen[t] = true
		if q, err := s.Get(ctx, t); err == nil && q != nil {
			out[t] = q
		}
	}
	return out
}

// yahooResponse captures the slice of the chart payload we need.
type yahooResponse struct {
	Chart struct {
		Result []struct {
			Meta struct {
				Currency string `json:"currency"`
			} `json:"meta"`
			Indicators struct {
				Quote []struct {
					Close []*float64 `json:"close"`
				} `json:"quote"`
			} `json:"indicators"`
		} `json:"result"`
	} `json:"chart"`
}

func (s *Service) fetch(ctx context.Context, ticker string) (*Quote, error) {
	endpoint := fmt.Sprintf(
		"https://query1.finance.yahoo.com/v8/finance/chart/%s?range=1mo&interval=1d",
		url.PathEscape(ticker),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	// Yahoo blocks default Go user agents; pose as a browser.
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; RippleBot/0.1)")

	resp, err := s.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("yahoo request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("yahoo status %d", resp.StatusCode)
	}

	var parsed yahooResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}
	if len(parsed.Chart.Result) == 0 || len(parsed.Chart.Result[0].Indicators.Quote) == 0 {
		return nil, nil // no data — caller skips this ticker
	}

	// Drop null closes (Yahoo pads gaps with null).
	var closes []float64
	for _, c := range parsed.Chart.Result[0].Indicators.Quote[0].Close {
		if c != nil {
			closes = append(closes, round2(*c))
		}
	}
	if len(closes) == 0 {
		return nil, nil
	}

	first, last := closes[0], closes[len(closes)-1]
	change := 0.0
	if first != 0 {
		change = (last - first) / first * 100
	}
	return &Quote{
		Ticker:    ticker,
		Last:      round2(last),
		ChangePct: round2(change),
		Series:    closes,
	}, nil
}

func round2(f float64) float64 { return math.Round(f*100) / 100 }
