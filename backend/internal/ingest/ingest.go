// Package ingest implements on-demand caching across multiple event sources
// (EONET, USGS, GDACS). EONET et al. are refetched lazily: whenever events are
// requested and the freshest stored event is older than the TTL, every source is
// pulled and merged. A mutex prevents concurrent refetches from stampeding the
// upstream APIs. No background worker is used, so this behaves correctly on free
// hosts that sleep when idle. A single failing source never blocks the others.
package ingest

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/ripple/backend/internal/config"
	"github.com/ripple/backend/internal/db"
	"github.com/ripple/backend/internal/models"
)

// Source is any feed that yields events (eonet, usgs, gdacs).
type Source interface {
	Fetch(ctx context.Context) ([]models.Event, error)
	Name() string
}

type Service struct {
	cfg     *config.Config
	store   *db.Store
	sources []Source
	mu      sync.Mutex
}

func New(cfg *config.Config, store *db.Store, sources ...Source) *Service {
	return &Service{cfg: cfg, store: store, sources: sources}
}

// Result reports what a refresh did.
type Result struct {
	Fetched  int  `json:"fetched"`
	Upserted int  `json:"upserted"`
	Ran      bool `json:"ran"`
}

func (s *Service) isStale() (bool, error) {
	newest, err := s.store.NewestUpdatedAt()
	if err != nil {
		return false, err
	}
	if newest == nil {
		return true, nil
	}
	ttl := time.Duration(s.cfg.EventsCacheTTLMinutes) * time.Minute
	return time.Since(*newest) > ttl, nil
}

// EnsureFresh refetches every source if the cache is stale (or force is true).
// A failed source is logged but does not abort the others; partial data is still
// served.
func (s *Service) EnsureFresh(ctx context.Context, force bool) Result {
	if !force {
		stale, err := s.isStale()
		if err != nil {
			log.Printf("ingest: staleness check failed: %v", err)
			return Result{}
		}
		if !stale {
			return Result{}
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	// Re-check inside the lock: another goroutine may have just refreshed.
	if !force {
		if stale, err := s.isStale(); err == nil && !stale {
			return Result{}
		}
	}

	// Fetch all sources concurrently; collect whatever succeeds.
	type fetchResult struct {
		name   string
		events []models.Event
		err    error
	}
	results := make([]fetchResult, len(s.sources))
	var wg sync.WaitGroup
	for i, src := range s.sources {
		wg.Add(1)
		go func(i int, src Source) {
			defer wg.Done()
			ev, err := src.Fetch(ctx)
			results[i] = fetchResult{name: src.Name(), events: ev, err: err}
		}(i, src)
	}
	wg.Wait()

	var all []models.Event
	for _, r := range results {
		if r.err != nil {
			log.Printf("ingest: source %s failed: %v", r.name, r.err)
			continue
		}
		log.Printf("ingest: source %s -> %d events", r.name, len(r.events))
		all = append(all, r.events...)
	}

	if len(all) == 0 {
		log.Printf("ingest: no events fetched from any source; serving cache")
		return Result{}
	}

	written, err := s.store.UpsertEvents(all)
	if err != nil {
		log.Printf("ingest: upsert failed: %v", err)
		return Result{Fetched: len(all)}
	}
	log.Printf("ingest: fetched=%d upserted=%d", len(all), written)
	return Result{Fetched: len(all), Upserted: written, Ran: true}
}
