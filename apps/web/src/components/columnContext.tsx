/**
 * React context that signals "this subtree is rendered inside a column
 * of the /columns workspace." Descendants (currently ChatView) check
 * useColumnContext() to detect column mode and route actions through
 * the context's callbacks instead of useNavigate()-ing the whole
 * window away from /columns.
 *
 * M-col-1: context with columnId.
 * M-col-1b: context with column-aware action callbacks.
 */
import { createContext, useContext } from "react";

import type { EnvironmentId, ThreadId, TurnId } from "@t3tools/contracts";
import type { ColumnId } from "../columnsStateStore";

export interface ColumnRouteIntent {
  /**
   * The user triggered "open this thread" (e.g. "implement in new thread"
   * after a plan completes). Column mode rebinds this column to the new
   * thread instead of navigating the window.
   */
  rebindToThread: (input: { environmentId: EnvironmentId; threadId: ThreadId }) => void;

  /**
   * The user toggled the diff panel for the current thread. Column mode
   * tracks open/closed + optional turn focus per-column instead of
   * stuffing it into the route's search params.
   */
  openDiff: (input?: { turnId: TurnId; filePath?: string }) => void;
  closeDiff: () => void;
}

export interface ColumnContextValue {
  columnId: ColumnId;
  /** True while a diff has been requested for this column. */
  diffOpen: boolean;
  intent: ColumnRouteIntent;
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
