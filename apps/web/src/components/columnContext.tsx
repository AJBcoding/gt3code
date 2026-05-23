/**
 * React context that signals "this subtree is rendered inside a column
 * of the /columns workspace" — used by descendants (currently ChatView)
 * to detect column mode and adapt behavior (e.g. routing decisions that
 * would otherwise navigate the whole window away from /columns).
 *
 * For M-col-1, the context just carries the columnId. Later milestones
 * (M-col-1b: navigate→callback surgeries) will extend the context with
 * column-aware navigation helpers.
 */
import { createContext, useContext } from "react";

import type { ColumnId } from "../columnsStateStore";

export interface ColumnContextValue {
  columnId: ColumnId;
}

const ColumnContext = createContext<ColumnContextValue | null>(null);

export const ColumnContextProvider = ColumnContext.Provider;

/** Returns the column context if rendered inside a column, else null. */
export function useColumnContext(): ColumnContextValue | null {
  return useContext(ColumnContext);
}

/** True when rendering inside a column of the columns workspace. */
export function useIsInsideColumn(): boolean {
  return useContext(ColumnContext) !== null;
}
