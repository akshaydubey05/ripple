// Package ripple links natural events to the real-world commodities and regions
// they threaten. For each event it finds nearby production regions (great-circle
// distance) and emits arcs (event -> region) carrying the at-risk commodities.
// This is the data behind the animated "ripple" arcs on the map.
package ripple

import (
	_ "embed"
	"encoding/json"
	"math"
	"sort"

	"github.com/ripple/backend/internal/models"
)

//go:embed region_commodity.json
var seedJSON []byte

// Tuning: a region is "affected" if within RadiusKM of the event; we keep the
// nearest MaxRegions to avoid noise. Generous radius => a denser global web.
const (
	RadiusKM   = 3000
	MaxRegions = 3
	earthKM    = 6371.0
)

type Region struct {
	Region      string   `json:"region"`
	Lon         float64  `json:"lon"`
	Lat         float64  `json:"lat"`
	Commodities []string `json:"commodities"`
	Ticker      string   `json:"ticker"`
}

type seedFile struct {
	Regions []Region `json:"regions"`
}

// Arc is one ripple: event location -> affected region anchor.
type Arc struct {
	EventID     string    `json:"event_id"`
	CategoryID  string    `json:"category_id"`
	Source      []float64 `json:"source"` // [lon, lat] — the event
	Target      []float64 `json:"target"` // [lon, lat] — the region
	Region      string    `json:"region"`
	Commodities []string  `json:"commodities"`
	Ticker      string    `json:"ticker,omitempty"` // representative market ticker for the region
	DistanceKM  float64   `json:"distance_km"`
}

type Service struct {
	regions []Region
}

func New() (*Service, error) {
	var f seedFile
	if err := json.Unmarshal(seedJSON, &f); err != nil {
		return nil, err
	}
	return &Service{regions: f.Regions}, nil
}

// Regions exposes the loaded seed (read-only) for callers that need it.
func (s *Service) Regions() []Region { return s.regions }

func haversineKM(lat1, lon1, lat2, lon2 float64) float64 {
	dLat := (lat2 - lat1) * math.Pi / 180
	dLon := (lon2 - lon1) * math.Pi / 180
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*math.Pi/180)*math.Cos(lat2*math.Pi/180)*
			math.Sin(dLon/2)*math.Sin(dLon/2)
	return earthKM * 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

// ArcsForEvent returns the ripple arcs for a single event (nearest relevant
// regions within radius, capped at MaxRegions, ordered nearest-first).
func (s *Service) ArcsForEvent(e models.Event) []Arc {
	type cand struct {
		r  Region
		km float64
	}
	var cands []cand
	for _, r := range s.regions {
		km := haversineKM(e.Latitude, e.Longitude, r.Lat, r.Lon)
		if km <= RadiusKM {
			cands = append(cands, cand{r, km})
		}
	}
	sort.Slice(cands, func(i, j int) bool { return cands[i].km < cands[j].km })
	if len(cands) > MaxRegions {
		cands = cands[:MaxRegions]
	}

	arcs := make([]Arc, 0, len(cands))
	for _, c := range cands {
		arcs = append(arcs, Arc{
			EventID:     e.ID,
			CategoryID:  e.CategoryID,
			Source:      []float64{e.Longitude, e.Latitude},
			Target:      []float64{c.r.Lon, c.r.Lat},
			Region:      c.r.Region,
			Commodities: c.r.Commodities,
			Ticker:      c.r.Ticker,
			DistanceKM:  math.Round(c.km),
		})
	}
	return arcs
}

// ArcsForEvents flattens ripple arcs across many events (the full faint web).
func (s *Service) ArcsForEvents(events []models.Event) []Arc {
	var out []Arc
	for _, e := range events {
		out = append(out, s.ArcsForEvent(e)...)
	}
	return out
}
