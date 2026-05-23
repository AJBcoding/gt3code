/**
 * Zustand store for the multi-column workspace (Project 3).
 *
 * Each "column" is a slot in the columns view bound to a Gas City crew
 * (server thread). Tracks ordered columns, their thread bindings + color,
 * which column is focused, and per-column diff request state. Layout +
 * focus persist to localStorage so the workspace survives reloads.
 *
 *  M-col-1  — initial slice (columns, focus)
 *  M-col-1b — per-column diff state + intent callbacks (via ColumnContext)
 *  M-col-2  — addColumn / removeColumn + persistence
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { EnvironmentId, ThreadId, TurnId } from "@t3tools/contracts";

export type ColumnId = string & { readonly __columnId: unique symbol };

export interface ColumnThreadRef {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}

export interface ColumnSlot {
  columnId: ColumnId;
  /** Null when the column is empty / awaiting a picker selection. */
  threadRef: ColumnThreadRef | null;
  /** Index into the column palette. Stable for the lifetime of the slot. */
  colorIndex: number;
}

export interface ColumnDiffState {
  open: boolean;
  turnId: TurnId | null;
  filePath: string | null;
}

export interface ColumnsState {
  columns: readonly ColumnSlot[];
  focusedColumnId: ColumnId | null;
  diffStateByColumnId: Readonly<Record<string, ColumnDiffState>>;
}

export interface ColumnsStore extends ColumnsState {
  setLayout: (columns: readonly ColumnSlot[]) => void;
  setFocusedColumn: (columnId: ColumnId | null) => void;
  bindColumn: (columnId: ColumnId, threadRef: ColumnThreadRef) => void;
  unbindColumn: (columnId: ColumnId) => void;
  setColumnDiff: (
    columnId: ColumnId,
    diff: { turnId?: TurnId | null; filePath?: string | null } | null,
  ) => void;
  /** Append a new column to the layout. Returns the new column id. */
  addColumn: (input?: { threadRef?: ColumnThreadRef | null }) => ColumnId;
  /** Remove a column from the layout. Focus shifts to a neighbor if needed. */
  removeColumn: (columnId: ColumnId) => void;
}

export const MAX_COLUMNS = 5;
export const COLUMN_PALETTE_SIZE = 5;

let columnIdSeed = 0;
export function makeColumnId(): ColumnId {
  columnIdSeed += 1;
  return `col-${Date.now().toString(36)}-${columnIdSeed.toString(36)}` as ColumnId;
}

export function makeColumnSlot(input: {
  threadRef: ColumnThreadRef | null;
  colorIndex: number;
}): ColumnSlot {
  return {
    columnId: makeColumnId(),
    threadRef: input.threadRef,
    colorIndex: input.colorIndex,
  };
}

const INITIAL_STATE: ColumnsState = {
  columns: [],
  focusedColumnId: null,
  diffStateByColumnId: {},
};

const CLOSED_DIFF: ColumnDiffState = { open: false, turnId: null, filePath: null };

function pickNextColorIndex(columns: readonly ColumnSlot[]): number {
  const used = new Set(columns.map((c) => c.colorIndex));
  for (let i = 0; i < COLUMN_PALETTE_SIZE; i++) {
    if (!used.has(i)) return i;
  }
  return columns.length % COLUMN_PALETTE_SIZE;
}

export const useColumnsStore = create<ColumnsStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_STATE,

      setLayout: (columns) =>
        set((state) => ({
          columns,
          focusedColumnId:
            state.focusedColumnId && columns.some((c) => c.columnId === state.focusedColumnId)
              ? state.focusedColumnId
              : (columns[0]?.columnId ?? null),
        })),

      setFocusedColumn: (columnId) => set({ focusedColumnId: columnId }),

      bindColumn: (columnId, threadRef) =>
        set((state) => ({
          columns: state.columns.map((c) =>
            c.columnId === columnId ? { ...c, threadRef } : c,
          ),
        })),

      unbindColumn: (columnId) =>
        set((state) => ({
          columns: state.columns.map((c) =>
            c.columnId === columnId ? { ...c, threadRef: null } : c,
          ),
        })),

      setColumnDiff: (columnId, diff) =>
        set((state) => {
          const next = { ...state.diffStateByColumnId };
          if (diff === null) {
            next[columnId] = CLOSED_DIFF;
          } else {
            next[columnId] = {
              open: true,
              turnId: diff.turnId ?? null,
              filePath: diff.filePath ?? null,
            };
          }
          return { diffStateByColumnId: next };
        }),

      addColumn: (input) => {
        const current = get().columns;
        if (current.length >= MAX_COLUMNS) {
          return current[current.length - 1]!.columnId;
        }
        const colorIndex = pickNextColorIndex(current);
        const slot = makeColumnSlot({
          threadRef: input?.threadRef ?? null,
          colorIndex,
        });
        set({
          columns: [...current, slot],
          focusedColumnId: get().focusedColumnId ?? slot.columnId,
        });
        return slot.columnId;
      },

      removeColumn: (columnId) =>
        set((state) => {
          const idx = state.columns.findIndex((c) => c.columnId === columnId);
          if (idx < 0) return state;
          const next = state.columns.filter((c) => c.columnId !== columnId);
          const nextFocused =
            state.focusedColumnId === columnId
              ? (next[idx]?.columnId ?? next[idx - 1]?.columnId ?? null)
              : state.focusedColumnId;
          const { [columnId]: _removed, ...restDiff } = state.diffStateByColumnId;
          return {
            columns: next,
            focusedColumnId: nextFocused,
            diffStateByColumnId: restDiff,
          };
        }),
    }),
    {
      name: "t3code:columns:v1",
      storage: createJSONStorage(() => localStorage),
      // Don't persist diff state (ephemeral per-session).
      partialize: (state) => ({
        columns: state.columns,
        focusedColumnId: state.focusedColumnId,
      }),
    },
  ),
);

/** Selector: get a column by id. */
export function selectColumnById(
  state: ColumnsState,
  columnId: ColumnId,
): ColumnSlot | undefined {
  return state.columns.find((c) => c.columnId === columnId);
}

/** Selector: get the thread ref bound to a column id, if any. */
export function selectColumnThreadRef(
  state: ColumnsState,
  columnId: ColumnId,
): ColumnThreadRef | null {
  return selectColumnById(state, columnId)?.threadRef ?? null;
}

/** Selector: get a column's diff state (closed by default). */
export function selectColumnDiff(state: ColumnsState, columnId: ColumnId): ColumnDiffState {
  return state.diffStateByColumnId[columnId] ?? CLOSED_DIFF;
}
