/**
 * Zustand store for the multi-column workspace layout (Project 3, M-col-1).
 *
 * Each "column" is a slot in the columns view that's bound to a Gas City
 * crew (server thread). The store tracks the ordered list of columns, which
 * thread each column is currently bound to, an assigned color, and which
 * column has focus for keyboard / highlight purposes.
 *
 * Layout persistence is out of scope for M-col-1 — see M-col-2 (rev-8j5).
 */
import { create } from "zustand";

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
}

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

export const useColumnsStore = create<ColumnsStore>((set) => ({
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
}));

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
