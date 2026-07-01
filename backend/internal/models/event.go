// Package models holds the core domain types shared across the backend.
package models

import "time"

// Event is a single natural event (NASA EONET, USGS, or GDACS), reduced to a
// representative point plus the raw geometry/sources payload (kept as JSON for
// richer rendering later). Geometry is stored as plain lon/lat so the schema is
// portable across SQLite and Postgres — no PostGIS required for the MVP.
type Event struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	Description   string `json:"description,omitempty"`
	Link          string `json:"link,omitempty"`
	CategoryID    string `json:"category_id"`
	CategoryTitle string `json:"category_title"`

	// Origin feed: "eonet" | "usgs" | "gdacs".
	Source string `json:"source"`
	// Optional intensity used to size markers: earthquake magnitude, storm/alert
	// level, etc. 0 = unknown.
	Magnitude float64 `json:"magnitude,omitempty"`

	Longitude float64 `json:"longitude"`
	Latitude  float64 `json:"latitude"`

	Status    string     `json:"status"`
	EventDate *time.Time `json:"event_date,omitempty"`

	// Raw EONET payload retained verbatim (JSON-encoded in the DB).
	GeometryJSON string `json:"-"`
	SourcesJSON  string `json:"-"`

	// AI impact explanation, cached per event (Phase 3).
	ImpactSummary     string     `json:"impact_summary,omitempty"`
	ImpactGeneratedAt *time.Time `json:"-"`

	IngestedAt time.Time `json:"-"`
	UpdatedAt  time.Time `json:"updated_at"`
}
