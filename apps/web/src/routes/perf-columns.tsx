import { createFileRoute } from "@tanstack/react-router";
import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { SidebarInset } from "~/components/ui/sidebar";

const COLUMN_COUNT = 5;
const MESSAGES_PER_COLUMN = 1000;
const SCROLL_DURATION_MS = 8000;
const MEASUREMENT_TARGET_INDEX = MESSAGES_PER_COLUMN - 1;

type MockMessage = {
  id: string;
  role: "user" | "assistant";
  body: string;
};

const USER_SAMPLES = [
  "What's the right way to handle a `null` here vs throwing?",
  "Why does the test fail when I run it locally but pass in CI?",
  "Can you walk me through how the diff panel decides what to render?",
  "Should we add a feature flag or just ship this directly?",
];

const ASSISTANT_SAMPLES = [
  `Good question. There are two ways to think about this:

1. **Defensive null handling** — return early, log, surface a default. This is right when the caller can't recover.
2. **Throw + boundary catch** — let the error propagate, catch at the React boundary, render a fallback UI.

In this case I'd lean toward option 2 because:

\`\`\`ts
function fetchUser(id: UserId): Promise<User> {
  if (!id) throw new InvariantError("UserId required");
  return api.users.get(id);
}
\`\`\`

The invariant is *upstream*; the caller passing null is a bug, not a soft state.`,

  `Likely a clock-skew issue. The CI machine and your local clock differ enough that the \`expect.toBeAfter(timestamp)\` assertion crosses a boundary.

Try:

- \`Date.now()\` snapshots logged in both contexts
- A fixed clock via \`vi.useFakeTimers()\`

If those don't show divergence, next suspect is the test ordering — there's a known race where the \`afterEach\` cleanup runs before the open subscription resolves. Add an \`await flushMicrotasks()\` and see if that pins it.`,

  `Sure. The diff panel reads from \`turnDiffById[turnId]\` in the store. Three states:

| State | Render |
|---|---|
| \`undefined\` | Show loading skeleton |
| \`{ files: [] }\` | "No changes" empty state |
| \`{ files: [...] }\` | The actual diff |

The fetch is triggered by \`useEffect\` watching \`turnId\`, gated by whether the diff sidebar is open. There's a memo cache on top so re-opens are instant.`,

  `Default to flag-gated. The reason: even small ships have non-zero rollback cost, and the cost of *not* gating compounds across the codebase. Once you've gated 10 features there's no extra friction to gate the 11th.

For this specific change I'd actually argue for a \`debugOnly\` flag rather than a user-facing one — it's instrumentation, not a feature.`,
];

const HEIGHT_VARIATION_BUCKETS = [80, 140, 220, 360];

function generateMessages(columnSeed: number): MockMessage[] {
  const messages: MockMessage[] = [];
  for (let i = 0; i < MESSAGES_PER_COLUMN; i++) {
    const role: "user" | "assistant" = i % 2 === 0 ? "user" : "assistant";
    const samples = role === "user" ? USER_SAMPLES : ASSISTANT_SAMPLES;
    const sample = samples[(columnSeed + i) % samples.length] ?? "";
    messages.push({
      id: `col-${columnSeed}-msg-${i}`,
      role,
      body: sample,
    });
  }
  return messages;
}

const MessageCard = memo(function MessageCard({ message }: { message: MockMessage }) {
  return (
    <div
      className={`my-2 rounded-md border border-border p-3 text-sm ${
        message.role === "user" ? "bg-muted/30" : "bg-card"
      }`}
    >
      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {message.role}
      </div>
      <div className="prose prose-sm max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.body}</ReactMarkdown>
      </div>
    </div>
  );
});

function PerfColumn({
  columnIndex,
  data,
  listRef,
}: {
  columnIndex: number;
  data: MockMessage[];
  listRef: React.RefObject<LegendListRef | null>;
}) {
  const keyExtractor = useCallback((item: MockMessage) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: MockMessage; index: number }) => <MessageCard message={item} />,
    [],
  );
  const estimatedItemSize =
    HEIGHT_VARIATION_BUCKETS[columnIndex % HEIGHT_VARIATION_BUCKETS.length] ?? 140;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex-shrink-0 border-b border-border bg-muted/30 px-3 py-2 text-xs">
        col {columnIndex} · {data.length} msgs · est {estimatedItemSize}px
      </div>
      <div className="min-h-0 flex-1">
        <LegendList<MockMessage>
          ref={listRef}
          data={data}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          estimatedItemSize={estimatedItemSize}
          className="h-full overflow-x-hidden overscroll-y-contain px-3"
        />
      </div>
    </div>
  );
}

type FrameStats = {
  frameCount: number;
  durationMs: number;
  avgFrameMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  jankFrames: number; // frames > 16.67ms
  severeJankFrames: number; // frames > 50ms
};

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

function summarizeFrames(intervals: number[]): FrameStats {
  if (intervals.length === 0) {
    return {
      frameCount: 0,
      durationMs: 0,
      avgFrameMs: 0,
      p50FrameMs: 0,
      p95FrameMs: 0,
      p99FrameMs: 0,
      maxFrameMs: 0,
      jankFrames: 0,
      severeJankFrames: 0,
    };
  }
  const total = intervals.reduce((a, b) => a + b, 0);
  const sorted = [...intervals].sort((a, b) => a - b);
  return {
    frameCount: intervals.length,
    durationMs: Number(total.toFixed(1)),
    avgFrameMs: Number((total / intervals.length).toFixed(2)),
    p50FrameMs: Number(percentile(sorted, 0.5).toFixed(2)),
    p95FrameMs: Number(percentile(sorted, 0.95).toFixed(2)),
    p99FrameMs: Number(percentile(sorted, 0.99).toFixed(2)),
    maxFrameMs: Number(sorted[sorted.length - 1]?.toFixed(2) ?? 0),
    jankFrames: intervals.filter((f) => f > 16.67).length,
    severeJankFrames: intervals.filter((f) => f > 50).length,
  };
}

function PerfColumnsRouteView() {
  const columnsData = useMemo(
    () => Array.from({ length: COLUMN_COUNT }, (_, i) => generateMessages(i)),
    [],
  );
  const listRefs = useRef<Array<React.RefObject<LegendListRef | null>>>(
    Array.from({ length: COLUMN_COUNT }, () => ({ current: null })),
  );
  const [running, setRunning] = useState(false);
  const [stats, setStats] = useState<FrameStats | null>(null);

  const runTest = useCallback(async () => {
    setStats(null);
    setRunning(true);

    const intervals: number[] = [];
    let lastTs = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      intervals.push(now - lastTs);
      lastTs = now;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    listRefs.current.forEach((ref) => {
      ref.current?.scrollToIndex({
        index: MEASUREMENT_TARGET_INDEX,
        animated: true,
      });
    });

    await new Promise<void>((resolve) => setTimeout(resolve, SCROLL_DURATION_MS));
    cancelAnimationFrame(rafId);

    const result = summarizeFrames(intervals);
    setStats(result);
    setRunning(false);
    // expose for headless drivers
    (window as unknown as { __perfResults?: FrameStats }).__perfResults = result;
  }, []);

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground md:h-dvh">
      <div className="flex h-full flex-col">
        <div
          className="flex-shrink-0 border-b border-border bg-muted/20 p-3"
          data-testid="perf-controls"
        >
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={runTest}
              disabled={running}
              className="rounded-md border border-border bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
              data-testid="perf-run"
            >
              {running ? "Running…" : `Run ${COLUMN_COUNT}×${MESSAGES_PER_COLUMN} scroll test`}
            </button>
            <span className="text-xs text-muted-foreground">
              Scrolls all columns to the last message over {SCROLL_DURATION_MS / 1000}s. Captures
              rAF frame intervals.
            </span>
          </div>
          {stats ? (
            <pre
              className="mt-3 max-h-32 overflow-auto rounded bg-muted/40 p-2 text-xs"
              data-testid="perf-results"
            >
              {JSON.stringify(stats, null, 2)}
            </pre>
          ) : null}
        </div>
        <div className="min-h-0 flex-1">
          <Group orientation="horizontal" className="h-full w-full">
            {columnsData.map((data, i) => (
              <PerfColumnFragment
                key={i}
                index={i}
                data={data}
                listRef={listRefs.current[i]!}
                isFirst={i === 0}
              />
            ))}
          </Group>
        </div>
      </div>
    </SidebarInset>
  );
}

function PerfColumnFragment({
  index,
  data,
  listRef,
  isFirst,
}: {
  index: number;
  data: MockMessage[];
  listRef: React.RefObject<LegendListRef | null>;
  isFirst: boolean;
}) {
  return (
    <>
      {!isFirst ? (
        <Separator className="w-px bg-border transition-colors hover:bg-accent" />
      ) : null}
      <Panel defaultSize={`${100 / COLUMN_COUNT}%`} minSize="10%" className="min-w-0 overflow-hidden">
        <PerfColumn columnIndex={index} data={data} listRef={listRef} />
      </Panel>
    </>
  );
}

export const Route = createFileRoute("/perf-columns")({
  component: PerfColumnsRouteView,
});
