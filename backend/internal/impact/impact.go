// Package impact turns the structured facts about an event (category, affected
// regions, commodities, recent price moves) into a short plain-English
// explanation. A deterministic template provider is always available as the
// baseline / fallback; an optional Gemini provider produces richer wording when
// a key is configured. Generated text is cached per event by the caller.
package impact

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/ripple/backend/internal/config"
)

// Facts is everything we know about an event's potential ripple.
type Facts struct {
	Title       string
	Category    string
	Regions     []string
	Commodities []string
	PriceNotes  []string // e.g. "coffee +6.2% /30d"
}

// Provider generates impact text from facts.
type Provider interface {
	Generate(ctx context.Context, f Facts) (string, error)
	Name() string
}

// Service wraps a primary provider with a guaranteed template fallback.
type Service struct {
	primary  Provider
	template Provider
}

func New(cfg *config.Config) *Service {
	tmpl := &templateProvider{}
	var primary Provider = tmpl
	switch strings.ToLower(cfg.AIProvider) {
	case "gemini":
		if cfg.GeminiAPIKey != "" {
			primary = newGeminiProvider(cfg)
		} else {
			log.Println("impact: AI_PROVIDER=gemini but GEMINI_API_KEY is empty; using templates")
		}
	}
	log.Printf("impact: primary provider = %s", primary.Name())
	return &Service{primary: primary, template: tmpl}
}

// Generate returns the primary provider's text, falling back to the template on
// any error or empty result so the panel is never blank.
func (s *Service) Generate(ctx context.Context, f Facts) string {
	if s.primary != s.template {
		if out, err := s.primary.Generate(ctx, f); err == nil && strings.TrimSpace(out) != "" {
			return strings.TrimSpace(out)
		} else if err != nil {
			log.Printf("impact: %s failed, using template: %v", s.primary.Name(), err)
		}
	}
	out, _ := s.template.Generate(ctx, f)
	return out
}

// --- template provider (deterministic, always works) ---

type templateProvider struct{}

func (t *templateProvider) Name() string { return "template" }

func (t *templateProvider) Generate(_ context.Context, f Facts) (string, error) {
	if len(f.Commodities) == 0 {
		return fmt.Sprintf(
			"This %s event is far from major production hubs, so its direct commodity impact looks limited.",
			f.Category,
		), nil
	}

	commodities := humanList(f.Commodities, 4)
	regions := humanList(f.Regions, 3)

	s := fmt.Sprintf("This %s event near %s could disrupt %s.",
		f.Category, regions, commodities)

	if len(f.PriceNotes) > 0 {
		s += fmt.Sprintf(" %s already moved %s — watch for further price pressure.",
			capitalize(priceLeadCommodity(f.PriceNotes[0])), priceLeadMove(f.PriceNotes[0]))
	}
	return s, nil
}

// --- gemini provider ---

type geminiProvider struct {
	cfg  *config.Config
	http *http.Client
}

func newGeminiProvider(cfg *config.Config) *geminiProvider {
	return &geminiProvider{cfg: cfg, http: &http.Client{Timeout: 20 * time.Second}}
}

func (g *geminiProvider) Name() string { return "gemini" }

type geminiRequest struct {
	Contents         []geminiContent `json:"contents"`
	GenerationConfig geminiGenConfig `json:"generationConfig"`
}
type geminiContent struct {
	Parts []geminiPart `json:"parts"`
}
type geminiPart struct {
	Text string `json:"text"`
}
type geminiGenConfig struct {
	Temperature     float64 `json:"temperature"`
	MaxOutputTokens int     `json:"maxOutputTokens"`
}
type geminiResponse struct {
	Candidates []struct {
		Content geminiContent `json:"content"`
	} `json:"candidates"`
}

func (g *geminiProvider) Generate(ctx context.Context, f Facts) (string, error) {
	prompt := buildPrompt(f)
	reqBody := geminiRequest{
		Contents:         []geminiContent{{Parts: []geminiPart{{Text: prompt}}}},
		GenerationConfig: geminiGenConfig{Temperature: 0.7, MaxOutputTokens: 200},
	}
	body, _ := json.Marshal(reqBody)

	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s",
		g.cfg.GeminiModel, g.cfg.GeminiAPIKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := g.http.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		buf := new(bytes.Buffer)
		_, _ = buf.ReadFrom(resp.Body)
		return "", fmt.Errorf("gemini status %d: %s", resp.StatusCode, truncate(buf.String(), 200))
	}

	var parsed geminiResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", err
	}
	if len(parsed.Candidates) == 0 || len(parsed.Candidates[0].Content.Parts) == 0 {
		return "", fmt.Errorf("gemini: empty response")
	}
	return parsed.Candidates[0].Content.Parts[0].Text, nil
}

func buildPrompt(f Facts) string {
	var b strings.Builder
	b.WriteString("You explain how a natural event ripples out to everyday prices and products. ")
	b.WriteString("In 2 short, plain-English sentences (no preamble, no markdown), explain the likely supply-chain and price impact. ")
	b.WriteString("Only use the price figures provided — never invent numbers.\n\n")
	b.WriteString("Event: " + f.Title + "\n")
	b.WriteString("Type: " + f.Category + "\n")
	if len(f.Regions) > 0 {
		b.WriteString("Affected production regions: " + strings.Join(f.Regions, ", ") + "\n")
	}
	if len(f.Commodities) > 0 {
		b.WriteString("At-risk commodities: " + strings.Join(f.Commodities, ", ") + "\n")
	}
	if len(f.PriceNotes) > 0 {
		b.WriteString("Recent prices: " + strings.Join(f.PriceNotes, "; ") + "\n")
	}
	return b.String()
}

// --- small text helpers ---

func humanList(items []string, max int) string {
	if len(items) == 0 {
		return ""
	}
	if len(items) > max {
		items = items[:max]
	}
	if len(items) == 1 {
		return items[0]
	}
	return strings.Join(items[:len(items)-1], ", ") + " and " + items[len(items)-1]
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

// priceLeadCommodity / priceLeadMove split a note like "coffee +6.2% /30d".
func priceLeadCommodity(note string) string {
	if i := strings.IndexByte(note, ' '); i > 0 {
		return note[:i]
	}
	return note
}
func priceLeadMove(note string) string {
	if i := strings.IndexByte(note, ' '); i > 0 && i+1 < len(note) {
		return strings.TrimSpace(note[i+1:])
	}
	return note
}

func truncate(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}
