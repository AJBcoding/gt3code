import { createFileRoute, useSearch } from "@tanstack/react-router";
import { Group, Panel, Separator } from "react-resizable-panels";
import { useEffect, useMemo } from "react";

import { SidebarInset } from "~/components/ui/sidebar";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ColumnChatSurface } from "../components/ColumnChatSurface";
import {
  makeColumnSlot,
  useColumnsStore,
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
    const refs = [parseColRef(search.col0), parseColRef(search.col1)];
    return refs.map((threadRef, i) => makeColumnSlot({ threadRef, colorIndex: i }));
  }, [search.col0, search.col1]);

  const columns = useColumnsStore((state) => state.columns);
  const setLayout = useColumnsStore((state) => state.setLayout);

  // Seed the columns store from URL params on first mount if the store is
  // empty. Once M-col-2 adds the layout-persist + sidebar entry point, the
  // store will own initialization and URL params become a shortcut.
  useEffect(() => {
    if (columns.length === 0 && seedFromUrl.length > 0) {
      setLayout(seedFromUrl);
    }
    // We only want to seed once when entering the route. The seedFromUrl
    // memo is stable across URL changes that don't affect col0/col1.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const layout = columns.length > 0 ? columns : seedFromUrl;
  const panelSize = layout.length > 0 ? 100 / layout.length : 100;

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground md:h-dvh">
      <Group orientation="horizontal" className="h-full w-full">
        {layout.map((column, idx) => (
          <ColumnPanelFragment
            key={column.columnId}
            column={column}
            isFirst={idx === 0}
            panelSize={panelSize}
          />
        ))}
      </Group>
    </SidebarInset>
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
