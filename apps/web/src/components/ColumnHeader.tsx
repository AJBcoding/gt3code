/**
 * Per-column header bar — thread picker + close button.
 *
 * The picker lists all (non-archived) server threads across every
 * environment in the store. Selecting one binds the column. The close
 * button removes the column slot entirely. Project 3 M-col-2 (rev-8j5).
 */
import { useMemo } from "react";

import {
  selectColumnById,
  useColumnsStore,
  type ColumnId,
  type ColumnThreadRef,
} from "../columnsStateStore";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useStore, type AppState } from "../store";

interface PickerOption {
  envId: EnvironmentId;
  threadId: ThreadId;
  title: string;
  sessionStatus: string;
}

function selectAllServerThreadOptions(state: AppState): readonly PickerOption[] {
  const out: PickerOption[] = [];
  for (const [envIdRaw, envState] of Object.entries(state.environmentStateById)) {
    const envId = envIdRaw as EnvironmentId;
    for (const [threadIdRaw, summary] of Object.entries(envState.sidebarThreadSummaryById)) {
      if (summary.archivedAt) continue;
      out.push({
        envId,
        threadId: threadIdRaw as ThreadId,
        title: summary.title || `thread ${threadIdRaw.slice(-8)}`,
        sessionStatus: summary.session?.status ?? "unknown",
      });
    }
  }
  out.sort((a, b) => a.title.localeCompare(b.title));
  return out;
}

function encodeOptionValue(envId: EnvironmentId, threadId: ThreadId): string {
  return `${envId}|||${threadId}`;
}

function decodeOptionValue(value: string): ColumnThreadRef | null {
  const idx = value.indexOf("|||");
  if (idx <= 0) return null;
  return {
    environmentId: value.slice(0, idx) as EnvironmentId,
    threadId: value.slice(idx + 3) as ThreadId,
  };
}

export function ColumnHeader({
  columnId,
  accentColor,
}: {
  columnId: ColumnId;
  accentColor: string;
}) {
  const column = useColumnsStore((state) => selectColumnById(state, columnId));
  const bindColumn = useColumnsStore((state) => state.bindColumn);
  const removeColumn = useColumnsStore((state) => state.removeColumn);
  const options = useStore(selectAllServerThreadOptions);

  const currentValue = useMemo(() => {
    if (!column?.threadRef) return "";
    return encodeOptionValue(column.threadRef.environmentId, column.threadRef.threadId);
  }, [column?.threadRef]);

  const currentTitle = useMemo(() => {
    if (!column?.threadRef) return null;
    const match = options.find(
      (o) =>
        o.envId === column.threadRef!.environmentId &&
        o.threadId === column.threadRef!.threadId,
    );
    return match?.title ?? `thread ${column.threadRef.threadId.slice(-8)}`;
  }, [column?.threadRef, options]);

  if (!column) return null;

  return (
    <div
      className="flex-shrink-0 flex items-center gap-2 border-b px-2 py-1 bg-muted/20"
      style={{ borderBottomColor: accentColor }}
    >
      <div
        className="h-3 w-1 rounded-full flex-shrink-0"
        style={{ background: accentColor }}
        aria-hidden
      />
      <div className="flex-1 min-w-0">
        <select
          value={currentValue}
          onChange={(e) => {
            const next = decodeOptionValue(e.target.value);
            if (next) bindColumn(columnId, next);
          }}
          className="w-full bg-transparent text-xs font-medium truncate outline-none"
          title={currentTitle ?? "Pick a thread"}
        >
          <option value="" disabled>
            {column.threadRef ? currentTitle ?? "(unknown thread)" : "Pick a thread…"}
          </option>
          {options.map((opt) => (
            <option key={`${opt.envId}|${opt.threadId}`} value={encodeOptionValue(opt.envId, opt.threadId)}>
              {opt.title} · {opt.sessionStatus}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        onClick={() => removeColumn(columnId)}
        className="flex-shrink-0 rounded text-xs px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Close column"
        aria-label="Close column"
      >
        ×
      </button>
    </div>
  );
}
