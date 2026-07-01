// Package eonet fetches natural events from NASA EONET v3 (keyless) and maps
// them into our Event model. EONET events carry one or more geometry entries;
// we keep the most-recent point as the representative location.
package eonet

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/ripple/backend/internal/config"
	"github.com/ripple/backend/internal/models"
)

type Client struct {
	cfg  *config.Config
	http *http.Client
}

func New(cfg *config.Config) *Client {
	return &Client{cfg: cfg, http: &http.Client{Timeout: 30 * time.Second}}
}

func (c *Client) Name() string { return "eonet" }

// --- EONET JSON shapes (only the fields we use) ---

type apiResponse struct {
	Events []apiEvent `json:"events"`
}

type apiEvent struct {
	ID          string        `json:"id"`
	Title       string        `json:"title"`
	Description string        `json:"description"`
	Link        string        `json:"link"`
	Closed      *string       `json:"closed"`
	Categories  []apiCategory `json:"categories"`
	Sources     []apiSource   `json:"sources"`
	Geometry    []apiGeometry `json:"geometry"`
}

type apiCategory struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

type apiSource struct {
	ID  string `json:"id"`
	URL string `json:"url"`
}

type apiGeometry struct {
	Date        string          `json:"date"`
	Type        string          `json:"type"`
	Coordinates json.RawMessage `json:"coordinates"`
}

// Fetch retrieves raw events from EONET.
func (c *Client) Fetch(ctx context.Context) ([]models.Event, error) {
	q := url.Values{}
	q.Set("limit", strconv.Itoa(c.cfg.EONETEventLimit))
	q.Set("status", c.cfg.EONETStatus)
	endpoint := fmt.Sprintf("%s/events?%s", c.cfg.EONETBaseURL, q.Encode())

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("eonet request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("eonet status %d: %s", resp.StatusCode, body)
	}

	var parsed apiResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("eonet decode: %w", err)
	}

	out := make([]models.Event, 0, len(parsed.Events))
	for _, ev := range parsed.Events {
		mapped, ok := mapEvent(ev)
		if ok {
			out = append(out, mapped)
		}
	}
	return out, nil
}

func mapEvent(ev apiEvent) (models.Event, bool) {
	lon, lat, edate, ok := representativePoint(ev.Geometry)
	if !ok {
		return models.Event{}, false
	}

	cat := apiCategory{ID: "unknown", Title: "Unknown"}
	if len(ev.Categories) > 0 {
		cat = ev.Categories[0]
	}

	status := "open"
	if ev.Closed != nil {
		status = "closed"
	}

	geomJSON, _ := json.Marshal(ev.Geometry)
	srcJSON, _ := json.Marshal(ev.Sources)

	return models.Event{
		ID:            ev.ID,
		Title:         ev.Title,
		Description:   ev.Description,
		Link:          ev.Link,
		CategoryID:    cat.ID,
		CategoryTitle: cat.Title,
		Source:        "eonet",
		Longitude:     lon,
		Latitude:      lat,
		Status:        status,
		EventDate:     edate,
		GeometryJSON:  string(geomJSON),
		SourcesJSON:   string(srcJSON),
	}, true
}

// representativePoint picks the most-recent geometry entry and reduces it to a
// single lon/lat (descending through any nesting for polygons/multipoints).
func representativePoint(geoms []apiGeometry) (lon, lat float64, date *time.Time, ok bool) {
	var best *time.Time
	for _, g := range geoms {
		glon, glat, found := firstLonLat(g.Coordinates)
		if !found {
			continue
		}
		gdate := parseTime(g.Date)
		if !ok || (gdate != nil && (best == nil || gdate.After(*best))) {
			lon, lat = glon, glat
			date = gdate
			best = gdate
			ok = true
		}
	}
	return lon, lat, date, ok
}

// firstLonLat walks possibly-nested GeoJSON coordinates down to a [lon, lat] pair.
func firstLonLat(raw json.RawMessage) (lon, lat float64, ok bool) {
	var node any
	if err := json.Unmarshal(raw, &node); err != nil {
		return 0, 0, false
	}
	for {
		arr, isArr := node.([]any)
		if !isArr || len(arr) == 0 {
			return 0, 0, false
		}
		// A coordinate pair: [number, number].
		if len(arr) >= 2 {
			if a, aok := arr[0].(float64); aok {
				if b, bok := arr[1].(float64); bok {
					return a, b, true
				}
			}
		}
		node = arr[0] // descend
	}
}

func parseTime(s string) *time.Time {
	if s == "" {
		return nil
	}
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05Z", "2006-01-02"} {
		if t, err := time.Parse(layout, s); err == nil {
			u := t.UTC()
			return &u
		}
	}
	return nil
}
