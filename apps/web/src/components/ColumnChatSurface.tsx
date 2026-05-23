/**
 * <ColumnChatSurface columnId={…} /> — the per-column unit of the
 * multi-column workspace. Reads its threadRef from the columnsStateStore
 * by columnId, wraps a <ChatView> in a ColumnContext.Provider so the
 * subtree (ChatView) knows it's in column mode and routes actions
 * through column-aware callbacks instead of useNavigate().
 *
 * Project 3:
 *  M-col-1  — context + focus frame
 *  M-col-1b — column-aware action callbacks (rebindToThread, openDiff,
 *             closeDiff) so ChatView stays in /columns
 */
import { useCallback, useMemo, useState } from "react";

import ChatView from "./ChatView";
import { ColumnHeader } from "./ColumnHeader";
import {
  ColumnContextProvider,
  type ColumnContextValue,
  type ColumnRouteIntent,
} from "./columnContext";
import {
  selectColumnById,
  selectColumnDiff,
  useColumnsStore,
  type ColumnId,
} from "../columnsStateStore";
import { restartColumnCrew } from "../columnsRestart";
import { useStore, type AppState } from "../store";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

const COLUMN_COLOR_VARS = [
  "color-mix(in oklab, var(--primary) 60%, transparent)",
  "color-mix(in oklab, oklch(0.7 0.18 145) 60%, transparent)",
  "color-mix(in oklab, oklch(0.7 0.2 50) 60%, transparent)",
  "color-mix(in oklab, oklch(0.7 0.22 300) 60%, transparent)",
  "color-mix(in oklab, oklch(0.7 0.2 200) 60%, transparent)",
];

export function ColumnChatSurface({ columnId }: { columnId: ColumnId }) {
  const column = useColumnsStore((state) => selectColumnById(state, columnId));
  const focused = useColumnsStore((state) => state.focusedColumnId === columnId);
  const diffState = useColumnsStore((state) => selectColumnDiff(state, columnId));
  const setFocusedColumn = useColumnsStore((state) => state.setFocusedColumn);
  const bindColumn = useColumnsStore((state) => state.bindColumn);
  const setColumnDiff = useColumnsStore((state) => state.setColumnDiff);

  const intent = useMemo<ColumnRouteIntent>(
    () => ({
      rebindToThread: ({ environmentId, threadId }) =>
        bindColumn(columnId, { environmentId, threadId }),
      openDiff: (input) =>
        setColumnDiff(columnId, {
          turnId: input?.turnId ?? null,
          filePath: input?.filePath ?? null,
        }),
      closeDiff: () => setColumnDiff(columnId, null),
    }),
    [bindColumn, columnId, setColumnDiff],
  );

  const contextValue = useMemo<ColumnContextValue>(
    () => ({ columnId, diffOpen: diffState.open, intent }),
    [columnId, diffState.open, intent],
  );

  const handleFocusCapture = useCallback(() => {
    setFocusedColumn(columnId);
  }, [columnId, setFocusedColumn]);

  if (!column) {
    return null;
  }

  const accentColor =
    COLUMN_COLOR_VARS[column.colorIndex % COLUMN_COLOR_VARS.length] ?? COLUMN_COLOR_VARS[0]!;

  return (
    <ColumnContextProvider value={contextValue}>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-column-id={columnId}
        data-column-focused={focused ? "true" : "false"}
        onFocusCapture={handleFocusCapture}
        onMouseDownCapture={handleFocusCapture}
        style={
          {
            boxShadow: focused
              ? `inset 0 0 0 2px ${accentColor}`
              : `inset 0 0 0 1px transparent`,
          } as React.CSSProperties
        }
      >
        <ColumnHeader columnId={columnId} accentColor={accentColor} />
        {column.threadRef ? (
          <ChatView
            environmentId={column.threadRef.environmentId}
            threadId={column.threadRef.threadId}
            routeKind="server"
            reserveTitleBarControlInset={false}
          />
        ) : (
          <ColumnEmptyState columnId={columnId} accentColor={accentColor} />
        )}
        {diffState.open ? (
          <ColumnDiffPendingBadge
            accentColor={accentColor}
            turnId={diffState.turnId}
            filePath={diffState.filePath}
            onClose={intent.closeDiff}
          />
        ) : null}
        {column.threadRef ? (
          <ColumnRecapLine
            columnId={columnId}
            envId={column.threadRef.environmentId}
            threadId={column.threadRef.threadId}
            accentColor={accentColor}
          />
        ) : null}
        <ColumnFooter
          accentColor={accentColor}
          columnId={columnId}
          threadId={column.threadRef?.threadId ?? null}
        />
      </div>
    </ColumnContextProvider>
  );
}

function ColumnEmptyState({
  columnId,
  accentColor,
}: {
  columnId: ColumnId;
  accentColor: string;
}) {
  return (
    <div className="flex h-full flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
      <div>
        <div
          className="mb-2 inline-block h-1 w-12 rounded-full"
          style={{ background: accentColor }}
        />
        <div className="font-medium">Column {columnId.slice(-4)} unbound</div>
        <div className="text-xs">Pick a thread to attach (M-col-2)</div>
      </div>
    </div>
  );
}

function ColumnFooter({
  accentColor,
  columnId,
  threadId,
}: {
  accentColor: string;
  columnId: ColumnId;
  threadId: string | null;
}) {
  return (
    <div
      className="flex-shrink-0 border-t px-3 py-1 text-[10px] uppercase tracking-wide text-muted-foreground"
      style={{ borderTopColor: accentColor }}
    >
      <span>col {columnId.slice(-4)}</span>
      {threadId ? <span className="ml-2 normal-case">· {threadId.slice(-12)}</span> : null}
    </div>
  );
}

function ColumnDiffPendingBadge({
  accentColor,
  turnId,
  filePath,
  onClose,
}: {
  accentColor: string;
  turnId: string | null;
  filePath: string | null;
  onClose: () => void;
}) {
  // Placeholder until an inline column-local <DiffPanel> lands as a
  // follow-up (deferred from M-col-1b — needs the panel to be narrow
  // enough to fit inside a column, or a sheet/drawer pattern).
  return (
    <div
      className="flex-shrink-0 border-t bg-muted/40 px-3 py-2 text-xs"
      style={{ borderTopColor: accentColor }}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-medium">Diff requested (inline view pending)</div>
          <div className="mt-0.5 text-muted-foreground">
            {turnId ? <span>turn {turnId.slice(-8)}</span> : <span>full thread diff</span>}
            {filePath ? <span className="ml-2">· {filePath}</span> : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-border bg-background px-2 py-0.5 text-[11px]"
        >
          Close
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ColumnRecapLine — italicized "what are we working on" line
// ---------------------------------------------------------------------------
//
// Project 3 M-col-3. v1 reads from the thread's SidebarThreadSummary so we
// can show the thread title + current turn state without subscribing to
// the full ChatView state graph. Richer recap (synthesized from latest
// activity / tool calls) is a future enhancement.

function makeRecapSummarySelector(envId: EnvironmentId, threadId: ThreadId) {
  return (state: AppState) => {
    const envState = state.environmentStateById[envId];
    if (!envState) return null;
    const summary = envState.sidebarThreadSummaryById[threadId];
    if (!summary) return null;
    return {
      title: summary.title || `thread ${threadId.slice(-8)}`,
      turnState: summary.latestTurn?.state ?? null,
      sessionStatus: summary.session?.status ?? null,
    };
  };
}

function describeActivity(input: {
  turnState: string | null;
  sessionStatus: string | null;
}): { label: string; active: boolean; ended: boolean } {
  if (input.turnState === "running") return { label: "working…", active: true, ended: false };
  if (input.turnState === "interrupted")
    return { label: "interrupted", active: false, ended: false };
  if (input.turnState === "error") return { label: "errored", active: false, ended: true };
  if (input.sessionStatus === "closed") return { label: "ended", active: false, ended: true };
  if (input.sessionStatus === "connecting")
    return { label: "connecting…", active: true, ended: false };
  return { label: "idle", active: false, ended: false };
}

function ColumnRecapLine({
  columnId,
  envId,
  threadId,
  accentColor,
}: {
  columnId: ColumnId;
  envId: EnvironmentId;
  threadId: ThreadId;
  accentColor: string;
}) {
  const selector = useMemo(() => makeRecapSummarySelector(envId, threadId), [envId, threadId]);
  const summary = useStore(selector);
  const unbindColumn = useColumnsStore((state) => state.unbindColumn);
  const [restartState, setRestartState] = useState<
    "idle" | "running" | { error: string }
  >("idle");

  if (!summary) return null;
  const activity = describeActivity({
    turnState: summary.turnState,
    sessionStatus: summary.sessionStatus,
  });

  // M-col-5: when the crew has ended/errored, surface a restart action.
  // Clone-original-prompt restart (rev-7r8.1): reads the source thread's
  // first user message, spawns a new crew in the same project, rebinds
  // the column. On failure, fall back to unbinding so the user can pick
  // a fresh thread from the header picker.
  const showRestart = activity.ended;
  const restartRunning = restartState === "running";
  const restartErrored = typeof restartState === "object";

  const onClickRestart = async () => {
    setRestartState("running");
    const result = await restartColumnCrew({
      columnId,
      sourceEnvId: envId,
      sourceThreadId: threadId,
    });
    if (result.ok) {
      // Column is now rebound; recap line will re-render with the new thread.
      setRestartState("idle");
      return;
    }
    setRestartState({ error: result.error });
  };

  return (
    <div
      className="flex-shrink-0 flex items-center gap-2 border-t px-3 py-1 text-xs italic text-muted-foreground"
      style={{ borderTopColor: accentColor }}
    >
      {activity.active ? (
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: accentColor }}
          aria-label="active"
        />
      ) : null}
      <span className="truncate flex-1">
        {summary.title} · {activity.label}
        {restartErrored ? (
          <span className="ml-2 text-destructive">· restart failed: {(restartState as { error: string }).error}</span>
        ) : null}
      </span>
      {showRestart ? (
        <>
          <button
            type="button"
            disabled={restartRunning}
            onClick={onClickRestart}
            className="not-italic rounded border border-border bg-background px-2 py-0.5 text-[10px] uppercase tracking-wide hover:bg-muted disabled:opacity-50"
            title="Spawn a new crew with the same first prompt"
          >
            {restartRunning ? "Restarting…" : "Restart"}
          </button>
          {restartErrored ? (
            <button
              type="button"
              onClick={() => unbindColumn(columnId)}
              className="not-italic rounded border border-border bg-background px-2 py-0.5 text-[10px] uppercase tracking-wide hover:bg-muted"
              title="Unbind this column to pick a different thread"
            >
              Pick new
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
