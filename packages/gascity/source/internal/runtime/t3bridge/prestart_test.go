package t3bridge

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gastownhall/gascity/internal/runtime"
)

func TestRunT3BridgePreStart_EmptyPreStartIsNoop(t *testing.T) {
	t.Parallel()
	cfg := runtime.Config{WorkDir: t.TempDir()}
	if err := runT3BridgePreStart(context.Background(), cfg); err != nil {
		t.Fatalf("empty PreStart should succeed silently, got: %v", err)
	}
}

func TestRunT3BridgePreStart_EmptyWorkDirIsNoop(t *testing.T) {
	t.Parallel()
	// When WorkDir is empty there's no target for PreStart commands.
	// Returning nil mirrors the kit-dgm "nothing to do" path so callers
	// that wire PreStart for not-yet-resolved workdirs don't error out.
	cfg := runtime.Config{PreStart: []string{"true"}, WorkDir: ""}
	if err := runT3BridgePreStart(context.Background(), cfg); err != nil {
		t.Fatalf("empty WorkDir should be no-op, got: %v", err)
	}
}

func TestRunT3BridgePreStart_CreatesWorkdirIfMissing(t *testing.T) {
	t.Parallel()
	base := t.TempDir()
	wd := filepath.Join(base, "agents", "deacon")
	// wd does not exist yet — PreStart must MkdirAll before running commands.
	cfg := runtime.Config{
		WorkDir:  wd,
		PreStart: []string{"touch sentinel"},
	}
	if err := runT3BridgePreStart(context.Background(), cfg); err != nil {
		t.Fatalf("PreStart failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(wd, "sentinel")); err != nil {
		t.Fatalf("sentinel file not created in %q: %v", wd, err)
	}
}

func TestRunT3BridgePreStart_RunsCommandsInWorkdirWithEnv(t *testing.T) {
	t.Parallel()
	wd := t.TempDir()
	cfg := runtime.Config{
		WorkDir:  wd,
		Env:      map[string]string{"GC_TEST_TAG": "from-cfg-env"},
		PreStart: []string{`printf '%s' "$GC_TEST_TAG" > tag.out`},
	}
	if err := runT3BridgePreStart(context.Background(), cfg); err != nil {
		t.Fatalf("PreStart failed: %v", err)
	}
	got, err := os.ReadFile(filepath.Join(wd, "tag.out"))
	if err != nil {
		t.Fatalf("tag.out not written: %v", err)
	}
	if string(got) != "from-cfg-env" {
		t.Fatalf("env not propagated. got=%q want=from-cfg-env", string(got))
	}
}

func TestRunT3BridgePreStart_PropagatesCommandFailure(t *testing.T) {
	t.Parallel()
	cfg := runtime.Config{
		WorkDir:  t.TempDir(),
		PreStart: []string{"sh -c 'echo OOPS >&2 ; exit 7'"},
	}
	err := runT3BridgePreStart(context.Background(), cfg)
	if err == nil {
		t.Fatalf("expected PreStart failure, got nil")
	}
	// Error must include the command index, command text, and captured output
	// so an operator can diagnose without re-reading the formula.
	msg := err.Error()
	for _, want := range []string{"pre_start[0]", "exit", "OOPS"} {
		if !strings.Contains(msg, want) {
			t.Fatalf("error %q missing %q", msg, want)
		}
	}
}

func TestRunT3BridgePreStart_StopsOnFirstFailure(t *testing.T) {
	t.Parallel()
	wd := t.TempDir()
	cfg := runtime.Config{
		WorkDir: wd,
		PreStart: []string{
			"touch first.out",
			"exit 1",
			"touch should-not-exist.out",
		},
	}
	if err := runT3BridgePreStart(context.Background(), cfg); err == nil {
		t.Fatalf("expected failure, got nil")
	}
	// first.out should exist (ran before the failing cmd)
	if _, err := os.Stat(filepath.Join(wd, "first.out")); err != nil {
		t.Fatalf("first.out should have been created: %v", err)
	}
	// should-not-exist.out should NOT exist (post-failure command did not run)
	if _, err := os.Stat(filepath.Join(wd, "should-not-exist.out")); err == nil {
		t.Fatalf("command after failure was incorrectly executed")
	}
}

func TestRunT3BridgePreStart_ContextCancellationStopsCommands(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // pre-cancel
	cfg := runtime.Config{
		WorkDir:  t.TempDir(),
		PreStart: []string{"sleep 30"},
	}
	err := runT3BridgePreStart(ctx, cfg)
	if err == nil {
		t.Fatalf("expected cancellation to surface as an error")
	}
}
