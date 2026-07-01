// Package usgs fetches recent earthquakes from the USGS real-time GeoJSON feeds
// and maps them into our Event model. Earthquakes are globally distributed and
// numerous, which gives the map far more density and coverage than EONET alone.
package usgs

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/ripple/backend/internal/models"
)

// Default feed: magnitude 4.5+ over the past week — significant, global, and a
// manageable volume (~100-200). See https://earthquake.usgs.gov/earthquakes/feed/
const defaultFeed = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson"

type Client struct {
	feedURL string
	http    *http.Client
}

func New() *Client {
	return &Client{feedURL: defaultFeed, http: &http.Client{Timeout: 30 * time.Second}}
}

func (c *Client) Name() string { return "usgs" }

type feature struct {
	ID         string `json:"id"`
	Properties struct {
		Mag   float64 `json:"mag"`
		Place string  `json:"place"`
		Time  int64   `json:"time"` // epoch milliseconds
		URL   string  `json:"url"`
		Title string  `json:"title"`
	} `json:"properties"`
	Geometry struct {
		Coordinates []float64 `json:"coordinates"` // [lon, lat, depth]
	} `json:"geometry"`
}

type featureCollection struct {
	Features []feature `json:"features"`
}

func (c *Client) Fetch(ctx context.Context) ([]models.Event, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.feedURL, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("usgs request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("usgs status %d", resp.StatusCode)
	}

	var fc featureCollection
	if err := json.NewDecoder(resp.Body).Decode(&fc); err != nil {
		return nil, fmt.Errorf("usgs decode: %w", err)
	}

	out := make([]models.Event, 0, len(fc.Features))
	for _, f := range fc.Features {
		if len(f.Geometry.Coordinates) < 2 {
			continue
		}
		title := f.Properties.Title
		if title == "" {
			title = f.Properties.Place
		}
		var when *time.Time
		if f.Properties.Time > 0 {
			t := time.UnixMilli(f.Properties.Time).UTC()
			when = &t
		}
		out = append(out, models.Event{
			ID:            "usgs_" + f.ID,
			Title:         title,
			Description:   f.Properties.Place,
			Link:          f.Properties.URL,
			CategoryID:    "earthquakes",
			CategoryTitle: "Earthquakes",
			Source:        "usgs",
			Magnitude:     f.Properties.Mag,
			Longitude:     f.Geometry.Coordinates[0],
			Latitude:      f.Geometry.Coordinates[1],
			Status:        "open",
			EventDate:     when,
		})
	}
	return out, nil
}
