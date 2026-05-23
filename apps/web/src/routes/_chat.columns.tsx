import { createFileRoute, useSearch } from "@tanstack/react-router";
import { Group, Panel, Separator } from "react-resizable-panels";
import { useEffect, useMemo } from "react";

import { SidebarInset } from "~/components/ui/sidebar";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ColumnChatSurface } from "../components/ColumnChatSurface";
import {
  makeColumnSlot,
  useColumnsStore,
  MAX_COLUMNS,
  type ColumnSlot,
  type ColumnThreadRef,
} from "../columnsStateStore";

type ColumnsSearch = {
  col0?: string | undefined;
  col1?: string | undefined;
};

function parseColRef(raw: string | undefined): ColumnThreadRef | null {
  if (!raw) return null;
  const idx = raw.indexOf(":");
  if (idx <= 0 || idx === raw.length - 1) return null;
  return {
    environmentId: raw.slice(0, idx) as EnvironmentId,
    threadId: raw.slice(idx + 1) as ThreadId,
  };
}

function ColumnsRouteView() {
  const search = useSearch({
    strict: false,
    select: (params: Record<string, unknown>): ColumnsSearch => ({
      col0: typeof params.col0 === "string" ? params.col0 : undefined,
      col1: typeof params.col1 === "string" ? params.col1 : undefined,
    }),
  });

  const seedFromUrl = useMemo<readonly ColumnSlot[]>(() => {
    const refs = [parseColRef(search.col0), parseColRef(search.col1)].filter(
      (r): r is ColumnThreadRef => r !== null,
    );
    if (refs.length === 0) return [];
    return refs.map((threadRef, i) => makeColumnSlot({ threadRef, colorIndex: i }));
  }, [search.col0, search.col1]);

  const columns = useColumnsStore((state) => state.columns);
  const setLayout = useColumnsStore((state) => state.setLayout);
  const addColumn = useColumnsStore((state) => state.addColumn);
  const setFocusedColumn = useColumnsStore((state) => state.setFocusedColumn);

  // Seed once: URL params win on first mount only if persisted state is empty.
  useEffect(() => {
    if (columns.length === 0 && seedFromUrl.length > 0) {
      setLayout(seedFromUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // M-col-4: Cmd/Ctrl + 1..5 focuses the column at that index. Other
  // shortcuts (Cmd+Enter to send to focused column, Tab cycling) are
  // deferred follow-ups. Cmd+Enter likely already works via ChatView's
  // existing handler combined with M-col-1c's focused-column gate.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const digit = parseInt(event.key, 10);
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) return;
      const target = columns[digit - 1];
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      setFocusedColumn(target.columnId);
      // Move DOM focus into the column so screen readers + composer
      // keystrokes route to the right ChatView.
      const el = document.querySelector(`[data-column-id="${target.columnId}"]`);
      if (el instanceof HTMLElement) {
        const focusTarget =
          (el.querySelector("textarea, input, [contenteditable='true']") as HTMLElement | null) ??
          el;
        focusTarget.focus();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [columns, setFocusedColumn]);

  const canAddColumn = columns.length < MAX_COLUMNS;
  const panelSize = columns.length > 0 ? 100 / columns.length : 100;

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground md:h-dvh">
      <div className="flex h-full flex-col">
        <div className="flex flex-shrink-0 items-center gap-2 border-b bg-muted/20 px-3 py-1 text-xs">
          <span className="text-muted-foreground">
            Columns workspace · {columns.length}/{MAX_COLUMNS}
          </span>
          <div className="flex-1" />
          <button
            type="button"
            disabled={!canAddColumn}
            onClick={() => addColumn()}
            className="rounded border border-border bg-background px-2 py-0.5 hover:bg-muted disabled:opacity-50"
          >
            + column
          </button>
        </div>
        <div className="min-h-0 flex-1">
          {columns.length === 0 ? (
            <ColumnsEmptyState onAdd={() => addColumn()} />
          ) : (
            <Group orientation="horizontal" className="h-full w-full">
              {columns.map((column, idx) => (
                <ColumnPanelFragment
                  key={column.columnId}
                  column={column}
                  isFirst={idx === 0}
                  panelSize={panelSize}
                />
              ))}
            </Group>
          )}
        </div>
      </div>
    </SidebarInset>
  );
}

function ColumnsEmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
      <div className="space-y-3">
        <div className="font-medium">No columns yet</div>
        <div className="text-xs">Add a column to attach a Gas City crew</div>
        <button
          type="button"
          onClick={onAdd}
          className="rounded border border-border bg-background px-3 py-1 text-sm hover:bg-muted"
        >
          + add a column
        </button>
      </div>
    </div>
  );
}

function ColumnPanelFragment({
  column,
  isFirst,
  panelSize,
}: {
  column: ColumnSlot;
  isFirst: boolean;
  panelSize: number;
}) {
  return (
    <>
      {!isFirst ? (
        <Separator className="w-px bg-border transition-colors hover:bg-accent" />
      ) : null}
      <Panel
        defaultSize={`${panelSize}%`}
        minSize="15%"
        className="min-w-0 overflow-hidden"
      >
        <ColumnChatSurface columnId={column.columnId} />
      </Panel>
    </>
  );
}

export const Route = createFileRoute("/_chat/columns")({
  validateSearch: (search: Record<string, unknown>): ColumnsSearch => ({
    col0: typeof search.col0 === "string" ? search.col0 : undefined,
    col1: typeof search.col1 === "string" ? search.col1 : undefined,
  }),
  component: ColumnsRouteView,
});
