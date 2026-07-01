// Package gdacs fetches current disasters from the Global Disaster Alert and
// Coordination System (GDACS) GeoJSON event list and maps them into our Event
// model. GDACS adds the supply-chain-relevant disaster types EONET under-covers:
// floods, tropical cyclones, droughts (plus quakes/volcanoes), with alert levels.
package gdacs

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/ripple/backend/internal/models"
)

const feedURL = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP"

type Client struct {
	http *http.Client
}

func New() *Client {
	return &Client{http: &http.Client{Timeout: 30 * time.Second}}
}

func (c *Client) Name() string { return "gdacs" }

// GDACS event type code -> our category.
var categoryByType = map[string]struct{ id, title string }{
	"EQ": {"earthquakes", "Earthquakes"},
	"TC": {"severeStorms", "Severe Storms"},
	"FL": {"floods", "Floods"},
	"DR": {"drought", "Drought"},
	"VO": {"volcanoes", "Volcanoes"},
	"WF": {"wildfires", "Wildfires"},
	"TS": {"floods", "Floods"}, // tsunami → treat as flood-like
}

// alertlevel -> intensity proxy (so GDACS markers size alongside quakes).
var magByAlert = map[string]float64{
	"green":  4.0,
	"orange": 5.5,
	"red":    7.0,
}

type feature struct {
	Properties struct {
		EventType string          `json:"eventtype"`
		EventID   json.Number     `json:"eventid"`
		EventName string          `json:"eventname"`
		Name      string          `json:"name"`
		Desc      string          `json:"description"`
		Alertef   string          `json:"alertlevel"`
		FromDate  string          `json:"fromdate"`
		Country   string          `json:"country"`
		URL       json.RawMessage `json:"url"`
	} `json:"properties"`
	Geometry struct {
		Type        string          `json:"type"`
		Coordinates json.RawMessage `json:"coordinates"` // Point [lon,lat] or nested
	} `json:"geometry"`
}

type featureCollection struct {
	Features []feature `json:"features"`
}

func (c *Client) Fetch(ctx context.Context) ([]models.Event, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, feedURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gdacs request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gdacs status %d", resp.StatusCode)
	}

	var fc featureCollection
	if err := json.NewDecoder(resp.Body).Decode(&fc); err != nil {
		return nil, fmt.Errorf("gdacs decode: %w", err)
	}

	out := make([]models.Event, 0, len(fc.Features))
	for _, f := range fc.Features {
		lon, lat, ok := firstLonLat(f.Geometry.Coordinates)
		if !ok {
			continue
		}
		cat, ok := categoryByType[strings.ToUpper(f.Properties.EventType)]
		if !ok {
			cat = struct{ id, title string }{"unknown", "Other"}
		}

		title := firstNonEmpty(f.Properties.EventName, f.Properties.Name, f.Properties.Desc, cat.title)
		out = append(out, models.Event{
			ID:            fmt.Sprintf("gdacs_%s_%s", f.Properties.EventType, f.Properties.EventID.String()),
			Title:         title,
			Description:   f.Properties.Desc,
			Link:          reportURL(f.Properties.URL),
			CategoryID:    cat.id,
			CategoryTitle: cat.title,
			Source:        "gdacs",
			Magnitude:     magByAlert[strings.ToLower(f.Properties.Alertef)],
			Longitude:     lon,
			Latitude:      lat,
			Status:        "open",
			EventDate:     parseTime(f.Properties.FromDate),
		})
	}
	return out, nil
}

// reportURL extracts the human report link from GDACS's url field, which is
// sometimes an object {report, details, ...} and sometimes a plain string.
func reportURL(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s
	}
	var obj struct {
		Report string `json:"report"`
	}
	if json.Unmarshal(raw, &obj) == nil {
		return obj.Report
	}
	return ""
}

// firstLonLat walks possibly-nested GeoJSON coordinates down to a [lon, lat] pair
// (GDACS markers are usually Points, but some events carry polygon footprints).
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
		if len(arr) >= 2 {
			if a, aok := arr[0].(float64); aok {
				if b, bok := arr[1].(float64); bok {
					return a, b, true
				}
			}
		}
		node = arr[0]
	}
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func parseTime(s string) *time.Time {
	if s == "" {
		return nil
	}
	for _, layout := range []string{
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05",
		"2006-01-02",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			u := t.UTC()
			return &u
		}
	}
	return nil
}
