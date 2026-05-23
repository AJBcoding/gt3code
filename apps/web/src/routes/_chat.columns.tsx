import { createFileRoute, useSearch } from "@tanstack/react-router";
import { Group, Panel, Separator } from "react-resizable-panels";

import ChatView from "../components/ChatView";
import { SidebarInset } from "~/components/ui/sidebar";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

type ColumnsSearch = {
  col0?: string | undefined;
  col1?: string | undefined;
};

type ColRef = { envId: EnvironmentId; threadId: ThreadId };

function parseColRef(raw: string | undefined): ColRef | null {
  if (!raw) return null;
  const idx = raw.indexOf(":");
  if (idx <= 0 || idx === raw.length - 1) return null;
  return {
    envId: raw.slice(0, idx) as EnvironmentId,
    threadId: raw.slice(idx + 1) as ThreadId,
  };
}

function ColumnPlaceholder({ index }: { index: number }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
      <div>
        <div className="mb-1 font-medium">Column {index} empty</div>
        <div>
          Pass <code className="rounded bg-muted px-1">?col{index}=&lt;envId&gt;:&lt;threadId&gt;</code>
        </div>
      </div>
    </div>
  );
}

function ColumnPanel({ index, colRef }: { index: number; colRef: ColRef | null }) {
  if (!colRef) return <ColumnPlaceholder index={index} />;
  return (
    <ChatView
      environmentId={colRef.envId}
      threadId={colRef.threadId}
      routeKind="server"
      reserveTitleBarControlInset={false}
    />
  );
}

function ColumnsRouteView() {
  const search = useSearch({
    strict: false,
    select: (params: Record<string, unknown>): ColumnsSearch => ({
      col0: typeof params.col0 === "string" ? params.col0 : undefined,
      col1: typeof params.col1 === "string" ? params.col1 : undefined,
    }),
  });
  const col0 = parseColRef(search.col0);
  const col1 = parseColRef(search.col1);

  return (
    <SidebarInset className="h-svh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground md:h-dvh">
      <Group orientation="horizontal" className="h-full w-full">
        <Panel defaultSize="50%" minSize="20%" className="min-w-0 overflow-hidden">
          <ColumnPanel index={0} colRef={col0} />
        </Panel>
        <Separator className="w-px bg-border transition-colors hover:bg-accent" />
        <Panel defaultSize="50%" minSize="20%" className="min-w-0 overflow-hidden">
          <ColumnPanel index={1} colRef={col1} />
        </Panel>
      </Group>
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/columns")({
  validateSearch: (search: Record<string, unknown>): ColumnsSearch => ({
    col0: typeof search.col0 === "string" ? search.col0 : undefined,
    col1: typeof search.col1 === "string" ? search.col1 : undefined,
  }),
  component: ColumnsRouteView,
});
