// Package db opens the database, runs a minimal migration, and exposes a Store
// with the handful of queries the app needs. It works against SQLite (pure-Go,
// zero setup) or Postgres (Supabase free tier), chosen by the DATABASE_URL
// scheme. Timestamps are stored as Unix-epoch integers so scanning is identical
// on both drivers.
package db

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/ripple/backend/internal/config"
	"github.com/ripple/backend/internal/models"

	_ "github.com/jackc/pgx/v5/stdlib" // "pgx" driver
	_ "modernc.org/sqlite"             // "sqlite" driver (no CGO)
)

type Store struct {
	DB       *sql.DB
	postgres bool
}

// Open selects the driver/DSN from the config and returns a ready Store.
func Open(cfg *config.Config) (*Store, error) {
	driver, dsn := "sqlite", strings.TrimPrefix(cfg.DatabaseURL, "sqlite://")
	if cfg.IsPostgres() {
		driver, dsn = "pgx", cfg.DatabaseURL
	}

	conn, err := sql.Open(driver, dsn)
	if err != nil {
		return nil, fmt.Errorf("open db: %w", err)
	}
	if err := conn.Ping(); err != nil {
		return nil, fmt.Errorf("ping db: %w", err)
	}
	return &Store{DB: conn, postgres: cfg.IsPostgres()}, nil
}

func (s *Store) Close() error { return s.DB.Close() }

// rebind converts "?" placeholders to "$1, $2, ..." for Postgres; SQLite keeps "?".
func (s *Store) rebind(query string) string {
	if !s.postgres {
		return query
	}
	var b strings.Builder
	n := 0
	for _, r := range query {
		if r == '?' {
			n++
			b.WriteString(fmt.Sprintf("$%d", n))
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// Migrate creates the events table (and indexes) if absent.
func (s *Store) Migrate() error {
	flt, intt := "REAL", "INTEGER"
	if s.postgres {
		flt, intt = "DOUBLE PRECISION", "BIGINT"
	}

	stmt := fmt.Sprintf(`
CREATE TABLE IF NOT EXISTS events (
  id                  TEXT PRIMARY KEY,
  title               TEXT NOT NULL,
  description         TEXT,
  link                TEXT,
  category_id         TEXT NOT NULL,
  category_title      TEXT NOT NULL,
  source              TEXT NOT NULL DEFAULT 'eonet',
  magnitude           %[1]s NOT NULL DEFAULT 0,
  longitude           %[1]s NOT NULL,
  latitude            %[1]s NOT NULL,
  status              TEXT NOT NULL,
  event_date          %[2]s,
  geometry_json       TEXT,
  sources_json        TEXT,
  impact_summary      TEXT,
  impact_generated_at %[2]s,
  ingested_at         %[2]s NOT NULL,
  updated_at          %[2]s NOT NULL
);`, flt, intt)

	if _, err := s.DB.Exec(stmt); err != nil {
		return fmt.Errorf("create table: %w", err)
	}

	// Idempotent migration for databases created before these columns existed.
	s.addColumnIfMissing("source", "TEXT NOT NULL DEFAULT 'eonet'")
	s.addColumnIfMissing("magnitude", flt+" NOT NULL DEFAULT 0")

	for _, idx := range []string{
		`CREATE INDEX IF NOT EXISTS ix_events_category ON events (category_id);`,
		`CREATE INDEX IF NOT EXISTS ix_events_status ON events (status);`,
		`CREATE INDEX IF NOT EXISTS ix_events_event_date ON events (event_date);`,
		`CREATE INDEX IF NOT EXISTS ix_events_source ON events (source);`,
	} {
		if _, err := s.DB.Exec(idx); err != nil {
			return fmt.Errorf("create index: %w", err)
		}
	}
	return nil
}

// addColumnIfMissing runs ALTER TABLE ADD COLUMN, ignoring the "already exists"
// error so migration is idempotent across SQLite and Postgres.
func (s *Store) addColumnIfMissing(col, typ string) {
	_, err := s.DB.Exec(fmt.Sprintf("ALTER TABLE events ADD COLUMN %s %s", col, typ))
	if err != nil {
		msg := strings.ToLower(err.Error())
		if !strings.Contains(msg, "duplicate") && !strings.Contains(msg, "already exists") {
			// Unexpected; surface it in logs but don't crash startup.
			fmt.Printf("migrate: add column %s: %v\n", col, err)
		}
	}
}

// --- time helpers (epoch <-> time.Time, nullable) ---

func toEpoch(t *time.Time) sql.NullInt64 {
	if t == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: t.UTC().Unix(), Valid: true}
}

func fromEpoch(n sql.NullInt64) *time.Time {
	if !n.Valid {
		return nil
	}
	t := time.Unix(n.Int64, 0).UTC()
	return &t
}

// NewestUpdatedAt returns the freshest updated_at, or nil if the table is empty.
func (s *Store) NewestUpdatedAt() (*time.Time, error) {
	var n sql.NullInt64
	err := s.DB.QueryRow(`SELECT MAX(updated_at) FROM events`).Scan(&n)
	if err != nil {
		return nil, err
	}
	return fromEpoch(n), nil
}

// UpsertEvents inserts or updates the given events. Returns the count written.
func (s *Store) UpsertEvents(events []models.Event) (int, error) {
	if len(events) == 0 {
		return 0, nil
	}
	tx, err := s.DB.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback() //nolint:errcheck — no-op after a successful commit

	query := s.rebind(`
INSERT INTO events (
  id, title, description, link, category_id, category_title,
  source, magnitude, longitude, latitude, status, event_date,
  geometry_json, sources_json, ingested_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (id) DO UPDATE SET
  title = excluded.title,
  description = excluded.description,
  link = excluded.link,
  category_id = excluded.category_id,
  category_title = excluded.category_title,
  source = excluded.source,
  magnitude = excluded.magnitude,
  longitude = excluded.longitude,
  latitude = excluded.latitude,
  status = excluded.status,
  event_date = excluded.event_date,
  geometry_json = excluded.geometry_json,
  sources_json = excluded.sources_json,
  updated_at = excluded.updated_at;`)

	stmt, err := tx.Prepare(query)
	if err != nil {
		return 0, err
	}
	defer stmt.Close()

	now := time.Now().UTC().Unix()
	written := 0
	for _, e := range events {
		_, err := stmt.Exec(
			e.ID, e.Title, e.Description, e.Link, e.CategoryID, e.CategoryTitle,
			e.Source, e.Magnitude, e.Longitude, e.Latitude, e.Status, toEpoch(e.EventDate),
			e.GeometryJSON, e.SourcesJSON, now, now,
		)
		if err != nil {
			return written, err
		}
		written++
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return written, nil
}

// ListFilter narrows a ListEvents query.
type ListFilter struct {
	Category string // "" = any
	Status   string // "open" | "closed" | "all"
	Source   string // "" = any ("eonet" | "usgs" | "gdacs")
	Days     int    // 0 = no date floor; otherwise only events newer than N days
	Limit    int
}

func (s *Store) ListEvents(f ListFilter) ([]models.Event, error) {
	var (
		where []string
		args  []any
	)
	if f.Status != "" && f.Status != "all" {
		where = append(where, "status = ?")
		args = append(args, f.Status)
	}
	if f.Category != "" {
		where = append(where, "category_id = ?")
		args = append(args, f.Category)
	}
	if f.Source != "" {
		where = append(where, "source = ?")
		args = append(args, f.Source)
	}
	if f.Days > 0 {
		floor := time.Now().UTC().AddDate(0, 0, -f.Days).Unix()
		where = append(where, "event_date >= ?")
		args = append(args, floor)
	}

	q := `SELECT id, title, description, link, category_id, category_title,
	             source, magnitude, longitude, latitude, status, event_date,
	             impact_summary, updated_at
	      FROM events`
	if len(where) > 0 {
		q += " WHERE " + strings.Join(where, " AND ")
	}
	q += " ORDER BY event_date DESC LIMIT ?"
	args = append(args, f.Limit)

	rows, err := s.DB.Query(s.rebind(q), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.Event
	for rows.Next() {
		e, err := scanListRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// UpdateImpact caches a generated impact summary for an event.
func (s *Store) UpdateImpact(id, summary string) error {
	now := time.Now().UTC().Unix()
	q := s.rebind(`UPDATE events SET impact_summary = ?, impact_generated_at = ? WHERE id = ?`)
	_, err := s.DB.Exec(q, summary, now, id)
	return err
}

func (s *Store) GetEvent(id string) (*models.Event, error) {
	q := s.rebind(`SELECT id, title, description, link, category_id, category_title,
	                      source, magnitude, longitude, latitude, status, event_date,
	                      geometry_json, sources_json, impact_summary, impact_generated_at,
	                      ingested_at, updated_at
	               FROM events WHERE id = ?`)
	row := s.DB.QueryRow(q, id)

	var (
		e                                          models.Event
		desc, link, geom, src, impact              sql.NullString
		eventDate, impactAt, ingestedAt, updatedAt sql.NullInt64
	)
	err := row.Scan(&e.ID, &e.Title, &desc, &link, &e.CategoryID, &e.CategoryTitle,
		&e.Source, &e.Magnitude, &e.Longitude, &e.Latitude, &e.Status, &eventDate,
		&geom, &src, &impact, &impactAt, &ingestedAt, &updatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	e.Description, e.Link = desc.String, link.String
	e.GeometryJSON, e.SourcesJSON, e.ImpactSummary = geom.String, src.String, impact.String
	e.EventDate = fromEpoch(eventDate)
	e.ImpactGeneratedAt = fromEpoch(impactAt)
	if t := fromEpoch(ingestedAt); t != nil {
		e.IngestedAt = *t
	}
	if t := fromEpoch(updatedAt); t != nil {
		e.UpdatedAt = *t
	}
	return &e, nil
}

func scanListRow(rows *sql.Rows) (models.Event, error) {
	var (
		e                    models.Event
		desc, link, impact   sql.NullString
		eventDate, updatedAt sql.NullInt64
	)
	err := rows.Scan(&e.ID, &e.Title, &desc, &link, &e.CategoryID, &e.CategoryTitle,
		&e.Source, &e.Magnitude, &e.Longitude, &e.Latitude, &e.Status, &eventDate,
		&impact, &updatedAt)
	if err != nil {
		return e, err
	}
	e.Description, e.Link, e.ImpactSummary = desc.String, link.String, impact.String
	e.EventDate = fromEpoch(eventDate)
	if t := fromEpoch(updatedAt); t != nil {
		e.UpdatedAt = *t
	}
	return e, nil
}
