package t3bridge

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gastownhall/gascity/internal/runtime"
	"github.com/gorilla/websocket"
)

// TestStart_FailedPreStartRemovesOrphanedWorktree exercises the "sharp edge"
// described in kit-dgm: when runT3BridgePreStart fails AFTER rpcCreateWorktree
// has succeeded, the fail() closure must call rpcRemoveWorktree so the new
// worktree doesn't leak.
//
// Failure mode being guarded against: a PreStart error returned via
// softenBridgeStartupError (not through fail()) would skip the cleanup, and
// every t3bridge spawn whose PreStart blew up would deposit an orphan git
// worktree on disk plus a stale projection entry.
func TestStart_FailedPreStartRemovesOrphanedWorktree(t *testing.T) {
	srv := newWorktreeRPCTestServer(t)
	defer srv.Close()

	t.Setenv("T3_BEARER_TOKEN", "test-bearer")
	t.Setenv("T3_WS_URL", srv.wsURL())

	p := &Provider{
		watchers:     make(map[string]context.CancelFunc),
		recentStarts: make(map[string]time.Time),
	}

	envelope := StartupEnvelope{
		Runtime: RuntimeSection{
			Branch:  "feature/orphan-cleanup",
			WorkDir: "/tmp/orphan-test-original",
		},
		GC: GCSection{
			RigPath:  "/tmp/orphan-test-rig",
			Agent:    "test-agent",
			Template: "test-agent",
		},
	}
	envBytes, err := json.Marshal(envelope)
	if err != nil {
		t.Fatalf("marshal envelope: %v", err)
	}

	cfg := runtime.Config{
		WorkDir: "/tmp/orphan-test-original",
		// PreStart that always fails. Runs AFTER worktree creation (kit-dgm
		// call-site fix) so the failure path is exactly the one we're
		// asserting cleans up.
		PreStart: []string{"exit 17"},
		Env: map[string]string{
			"GC_STARTUP_ENVELOPE": string(envBytes),
			"GC_CITY_PATH":        "/tmp/orphan-test-city",
			"GC_TEMPLATE":         "test-agent",
			"GC_RIG":              "test-rig",
			"GC_PROVIDER":         "codex",
		},
	}

	err = p.Start(context.Background(), "test-agent", cfg)
	if err == nil {
		t.Fatalf("Start() must surface PreStart failure, got nil")
	}

	// The crucial assertion: rpcRemoveWorktree fired despite the PreStart
	// failure, because fail() routes through it.
	if !srv.sawRemoveWorktree() {
		t.Fatalf("orphan worktree leak: PreStart failed AFTER rpcCreateWorktree "+
			"succeeded, but rpcRemoveWorktree was NOT called. Tags seen: %v",
			srv.tagsCalled())
	}
}

// worktreeRPCTestServer is a minimal t3 WebSocket server that knows how to
// respond to git.createWorktree (returns a fake worktree) and
// git.removeWorktree (records the call so the test can assert on it).
type worktreeRPCTestServer struct {
	t      *testing.T
	server *httptest.Server
	mu     sync.Mutex
	tags   []string
}

func newWorktreeRPCTestServer(t *testing.T) *worktreeRPCTestServer {
	t.Helper()
	srv := &worktreeRPCTestServer{t: t}
	upgrader := websocket.Upgrader{}
	srv.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth/ws-token" || r.URL.Path == "/api/auth/bridge-ws-token" {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"token": "test-ws-token"})
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Errorf("upgrade websocket: %v", err)
			return
		}
		defer conn.Close()
		for {
			var req struct {
				ID      string          `json:"id"`
				Tag     string          `json:"tag"`
				Payload json.RawMessage `json:"payload"`
			}
			if err := conn.ReadJSON(&req); err != nil {
				return
			}
			srv.recordTag(req.Tag)

			value := map[string]interface{}{}
			switch req.Tag {
			case "git.createWorktree":
				value = map[string]interface{}{
					"worktree": map[string]interface{}{
						"path":   "/tmp/orphan-test-original",
						"branch": "feature/orphan-cleanup",
					},
				}
			case "git.removeWorktree":
				// nothing — recordTag is enough
			}
			resp := map[string]interface{}{
				"_tag":      "Exit",
				"requestId": req.ID,
				"exit": map[string]interface{}{
					"_tag":  "Success",
					"value": value,
				},
			}
			if err := conn.WriteJSON(resp); err != nil {
				return
			}
		}
	}))
	return srv
}

func (s *worktreeRPCTestServer) Close() {
	s.server.Close()
}

func (s *worktreeRPCTestServer) wsURL() string {
	return "ws" + s.server.URL[len("http"):] + "/ws"
}

func (s *worktreeRPCTestServer) recordTag(tag string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tags = append(s.tags, tag)
}

func (s *worktreeRPCTestServer) tagsCalled() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.tags...)
}

func (s *worktreeRPCTestServer) sawRemoveWorktree() bool {
	for _, tag := range s.tagsCalled() {
		if tag == "git.removeWorktree" {
			return true
		}
	}
	return false
}
