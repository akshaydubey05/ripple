// Command server is the Ripple backend entrypoint: it opens the database, runs
// the migration, warms the EONET cache, and serves the HTTP API.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ripple/backend/internal/api"
	"github.com/ripple/backend/internal/config"
	"github.com/ripple/backend/internal/db"
	"github.com/ripple/backend/internal/eonet"
	"github.com/ripple/backend/internal/gdacs"
	"github.com/ripple/backend/internal/impact"
	"github.com/ripple/backend/internal/ingest"
	"github.com/ripple/backend/internal/prices"
	"github.com/ripple/backend/internal/ripple"
	"github.com/ripple/backend/internal/usgs"
)

func main() {
	cfg := config.Load()

	store, err := db.Open(cfg)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer store.Close()

	if err := store.Migrate(); err != nil {
		log.Fatalf("migrate: %v", err)
	}

	ing := ingest.New(cfg, store, eonet.New(cfg), usgs.New(), gdacs.New())

	rip, err := ripple.New()
	if err != nil {
		log.Fatalf("ripple seed: %v", err)
	}

	prc := prices.New()
	imp := impact.New(cfg)

	if cfg.IngestOnStartup {
		ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
		ing.EnsureFresh(ctx, true)
		cancel()
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           api.NewServer(cfg, store, ing, rip, prc, imp).Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	// Graceful shutdown on SIGINT/SIGTERM.
	go func() {
		log.Printf("Ripple API listening on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	log.Println("shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("shutdown error: %v", err)
	}
}
