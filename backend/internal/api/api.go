// Package api wires the HTTP routes and serves events as GeoJSON.
package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/ripple/backend/internal/config"
	"github.com/ripple/backend/internal/db"
	"github.com/ripple/backend/internal/impact"
	"github.com/ripple/backend/internal/ingest"
	"github.com/ripple/backend/internal/models"
	"github.com/ripple/backend/internal/prices"
	"github.com/ripple/backend/internal/ripple"
)

type Server struct {
	cfg    *config.Config
	store  *db.Store
	ingest *ingest.Service
	ripple *ripple.Service
	prices *prices.Service
	impact *impact.Service
}

func NewServer(
	cfg *config.Config,
	store *db.Store,
	ing *ingest.Service,
	rip *ripple.Service,
	prc *prices.Service,
	imp *impact.Service,
) *Server {
	return &Server{cfg: cfg, store: store, ingest: ing, ripple: rip, prices: prc, impact: imp}
}

func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   s.cfg.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Content-Type"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/health", s.handleHealth)
	r.Route("/api", func(r chi.Router) {
		r.Get("/events", s.handleListEvents)
		r.Get("/events/{id}", s.handleGetEvent)
		r.Get("/ripples", s.handleRipples)
		r.Get("/prices", s.handlePrices)
		r.Post("/ingest", s.handleIngest)
	})
	return r
}

// --- GeoJSON shapes ---

type geoGeometry struct {
	Type        string    `json:"type"`
	Coordinates []float64 `json:"coordinates"`
}

type geoFeature struct {
	Type       string         `json:"type"`
	Geometry   geoGeometry    `json:"geometry"`
	Properties map[string]any `json:"properties"`
}

type featureCollection struct {
	Type     string       `json:"type"`
	Features []geoFeature `json:"features"`
}

func toFeature(e models.Event) geoFeature {
	var eventDate any
	if e.EventDate != nil {
		eventDate = e.EventDate.Format("2006-01-02T15:04:05Z07:00")
	}
	return geoFeature{
		Type:     "Feature",
		Geometry: geoGeometry{Type: "Point", Coordinates: []float64{e.Longitude, e.Latitude}},
		Properties: map[string]any{
			"id":             e.ID,
			"title":          e.Title,
			"category_id":    e.CategoryID,
			"category_title": e.CategoryTitle,
			"source":         e.Source,
			"magnitude":      e.Magnitude,
			"status":         e.Status,
			"link":           e.Link,
			"event_date":     eventDate,
			"impact_summary": e.ImpactSummary,
		},
	}
}

// --- handlers ---

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "Ripple"})
}

func (s *Server) handleListEvents(w http.ResponseWriter, r *http.Request) {
	s.ingest.EnsureFresh(r.Context(), false)

	status := r.URL.Query().Get("status")
	if status == "" {
		status = "open"
	}
	limit := 500
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 2000 {
			limit = n
		}
	}

	events, err := s.store.ListEvents(db.ListFilter{
		Category: r.URL.Query().Get("category"),
		Status:   status,
		Limit:    limit,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list events")
		return
	}

	fc := featureCollection{Type: "FeatureCollection", Features: make([]geoFeature, 0, len(events))}
	for _, e := range events {
		fc.Features = append(fc.Features, toFeature(e))
	}
	writeJSON(w, http.StatusOK, fc)
}

func (s *Server) handleGetEvent(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	event, err := s.store.GetEvent(id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch event")
		return
	}
	if event == nil {
		writeError(w, http.StatusNotFound, "event not found")
		return
	}

	// Lazily generate + cache the plain-English impact explanation the first
	// time an event is opened.
	if event.ImpactSummary == "" {
		summary := s.generateImpact(r.Context(), event)
		if summary != "" {
			event.ImpactSummary = summary
			if err := s.store.UpdateImpact(event.ID, summary); err != nil {
				// Non-fatal: we still return the freshly generated text.
				_ = err
			}
		}
	}

	writeJSON(w, http.StatusOK, event)
}

// generateImpact assembles the facts (affected regions/commodities + recent
// prices) for an event and asks the impact service for an explanation.
func (s *Server) generateImpact(ctx context.Context, e *models.Event) string {
	arcs := s.ripple.ArcsForEvent(*e)

	regions := uniqueStrings(mapArcs(arcs, func(a ripple.Arc) string { return a.Region }))
	var commodities, tickers []string
	for _, a := range arcs {
		commodities = append(commodities, a.Commodities...)
		if a.Ticker != "" {
			tickers = append(tickers, a.Ticker)
		}
	}
	commodities = uniqueStrings(commodities)

	// Best-effort price notes for the prompt (e.g. "coffee +6.2% /30d").
	var priceNotes []string
	for tkr, q := range s.prices.GetMany(ctx, tickers) {
		priceNotes = append(priceNotes, fmt.Sprintf("%s %+.1f%% /30d", tickerLabel(tkr), q.ChangePct))
	}

	return s.impact.Generate(ctx, impact.Facts{
		Title:       e.Title,
		Category:    e.CategoryTitle,
		Regions:     regions,
		Commodities: commodities,
		PriceNotes:  priceNotes,
	})
}

// handlePrices returns quotes for the requested tickers (comma-separated).
func (s *Server) handlePrices(w http.ResponseWriter, r *http.Request) {
	raw := r.URL.Query().Get("tickers")
	if raw == "" {
		writeJSON(w, http.StatusOK, map[string]any{})
		return
	}
	tickers := splitTrim(raw)
	quotes := s.prices.GetMany(r.Context(), tickers)
	writeJSON(w, http.StatusOK, quotes)
}

// handleRipples returns the ripple arcs (event -> affected production region,
// carrying at-risk commodities) for the current open events. The frontend draws
// these as a faint global web, with the selected event's arcs animated on top.
func (s *Server) handleRipples(w http.ResponseWriter, r *http.Request) {
	s.ingest.EnsureFresh(r.Context(), false)

	status := r.URL.Query().Get("status")
	if status == "" {
		status = "open"
	}
	events, err := s.store.ListEvents(db.ListFilter{
		Category: r.URL.Query().Get("category"),
		Status:   status,
		Limit:    2000,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list events")
		return
	}

	arcs := s.ripple.ArcsForEvents(events)
	writeJSON(w, http.StatusOK, map[string]any{"arcs": arcs})
}

func (s *Server) handleIngest(w http.ResponseWriter, r *http.Request) {
	result := s.ingest.EnsureFresh(r.Context(), true)
	writeJSON(w, http.StatusOK, result)
}

// --- helpers ---

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// tickerLabels maps representative tickers to a human commodity name for prompts.
var tickerLabels = map[string]string{
	"KC=F": "coffee",
	"CC=F": "cocoa",
	"CL=F": "crude oil",
	"BZ=F": "brent crude",
	"NG=F": "natural gas",
	"ZC=F": "corn",
	"ZS=F": "soybeans",
	"ZW=F": "wheat",
	"ZR=F": "rice",
	"HG=F": "copper",
	"GC=F": "gold",
}

func tickerLabel(t string) string {
	if l, ok := tickerLabels[t]; ok {
		return l
	}
	return t
}

func uniqueStrings(in []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(in))
	for _, s := range in {
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		out = append(out, s)
	}
	return out
}

func mapArcs(arcs []ripple.Arc, fn func(ripple.Arc) string) []string {
	out := make([]string, 0, len(arcs))
	for _, a := range arcs {
		out = append(out, fn(a))
	}
	return out
}

func splitTrim(csv string) []string {
	parts := strings.Split(csv, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	return out
}
