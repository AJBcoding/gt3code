/**
 * <ColumnChatSurface columnId={…} /> — the per-column unit of the
 * multi-column workspace. Reads its threadRef from the columnsStateStore
 * by columnId, wraps a <ChatView> in a ColumnContext.Provider so the
 * subtree knows it's in column mode, and forwards focus events to the
 * columnsStateStore.
 *
 * Project 3 M-col-1 (rev-t7q).
 */
import { useCallback, useMemo } from "react";

import ChatView from "./ChatView";
import { ColumnContextProvider, type ColumnContextValue } from "./columnContext";
import {
  selectColumnById,
  useColumnsStore,
  type ColumnId,
} from "../columnsStateStore";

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
  const setFocusedColumn = useColumnsStore((state) => state.setFocusedColumn);

  const contextValue = useMemo<ColumnContextValue>(() => ({ columnId }), [columnId]);

  const handleFocusCapture = useCallback(() => {
    setFocusedColumn(columnId);
  }, [columnId, setFocusedColumn]);

  if (!column) {
    // Column was removed from layout while still mounted somewhere — should
    // be transient; render nothing.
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
            // Drawn via box-shadow inset so it doesn't add layout width.
            boxShadow: focused
              ? `inset 0 0 0 2px ${accentColor}`
              : `inset 0 0 0 1px transparent`,
          } as React.CSSProperties
        }
      >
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
        <ColumnFooter accentColor={accentColor} columnId={columnId} threadId={
          column.threadRef?.threadId ?? null
        } />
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
