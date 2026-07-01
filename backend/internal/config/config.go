// Package config loads runtime configuration from the environment (and an
// optional .env file). Sensible free/simple defaults so the app runs with zero
// setup: SQLite database, keyless EONET, template-based AI.
package config

import (
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	// HTTP
	Port        string
	CORSOrigins []string

	// Database. Default is a local SQLite file (zero setup). For Supabase free
	// tier use a Postgres URL, e.g. postgres://user:pass@host:6543/postgres
	DatabaseURL string

	// NASA EONET (keyless)
	EONETBaseURL    string
	EONETEventLimit int
	EONETStatus     string // "open" | "closed" | "all"

	// On-demand ingestion cache
	EventsCacheTTLMinutes int
	IngestOnStartup       bool

	// AI impact text: "template" (free, no key), "gemini", or "groq"
	AIProvider   string
	GeminiAPIKey string
	GeminiModel  string
	GroqAPIKey   string
	GroqModel    string
}

func Load() *Config {
	// Best-effort: ignore if .env is absent.
	_ = godotenv.Load()

	return &Config{
		Port:        getenv("PORT", "8080"),
		CORSOrigins: splitCSV(getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")),

		DatabaseURL: getenv("DATABASE_URL", "sqlite://ripple.db"),

		EONETBaseURL:    getenv("EONET_BASE_URL", "https://eonet.gsfc.nasa.gov/api/v3"),
		EONETEventLimit: getenvInt("EONET_EVENT_LIMIT", 200),
		EONETStatus:     getenv("EONET_STATUS", "open"),

		EventsCacheTTLMinutes: getenvInt("EVENTS_CACHE_TTL_MINUTES", 15),
		IngestOnStartup:       getenvBool("INGEST_ON_STARTUP", true),

		AIProvider:   getenv("AI_PROVIDER", "template"),
		GeminiAPIKey: os.Getenv("GEMINI_API_KEY"),
		GeminiModel:  getenv("GEMINI_MODEL", "gemini-2.0-flash"),
		GroqAPIKey:   os.Getenv("GROQ_API_KEY"),
		GroqModel:    getenv("GROQ_MODEL", "llama-3.3-70b-versatile"),
	}
}

// IsPostgres reports whether the configured database is Postgres.
func (c *Config) IsPostgres() bool {
	return strings.HasPrefix(c.DatabaseURL, "postgres://") ||
		strings.HasPrefix(c.DatabaseURL, "postgresql://")
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func getenvInt(key string, def int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func getenvBool(key string, def bool) bool {
	if v := os.Getenv(key); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return def
}

func splitCSV(s string) []string {
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	return out
}
