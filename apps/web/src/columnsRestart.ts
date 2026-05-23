/**
 * Clone-original-prompt restart for an ended column (Project 3 M-col-5a,
 * rev-7r8.1).
 *
 * Given a column id + the (now-ended) source thread it's bound to, this
 * helper:
 *   1. Reads the source thread's first user message from the store
 *   2. Creates a new server thread in the same project, with the same
 *      model selection / runtime / branch / worktree as the source
 *   3. Starts the new thread's first turn with the cloned user message
 *   4. Waits for the new thread to be live
 *   5. Rebinds the column to the new thread
 *
 * If anything fails, the column is unbound (v1 fallback behavior) so the
 * user can still pick a fresh thread via the header picker.
 */
import { scopeThreadRef } from "@t3tools/client-runtime";

import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { useColumnsStore, type ColumnId } from "./columnsStateStore";
import { useStore } from "./store";
import { readEnvironmentApi } from "./environmentApi";
import { getThreadFromEnvironmentState } from "./threadDerivation";
import { waitForStartedServerThread } from "./components/ChatView.logic";
import { newCommandId, newMessageId, newThreadId } from "./lib/utils";

export type RestartResult =
  | { ok: true; newThreadId: ThreadId }
  | { ok: false; error: string };

export async function restartColumnCrew(input: {
  columnId: ColumnId;
  sourceEnvId: EnvironmentId;
  sourceThreadId: ThreadId;
}): Promise<RestartResult> {
  const { columnId, sourceEnvId, sourceThreadId } = input;

  const envState = useStore.getState().environmentStateById[sourceEnvId];
  if (!envState) return { ok: false, error: "environment not found" };

  const sourceThread = getThreadFromEnvironmentState(envState, sourceThreadId);
  if (!sourceThread) return { ok: false, error: "source thread not found" };

  const firstUserMessage = sourceThread.messages.find((m) => m.role === "user");
  if (!firstUserMessage || !firstUserMessage.text.trim()) {
    return { ok: false, error: "no user message to clone" };
  }

  const api = readEnvironmentApi(sourceEnvId);
  if (!api) return { ok: false, error: "environment API not ready" };

  const nextThreadId = newThreadId();
  const createdAt = new Date().toISOString();

  try {
    await api.orchestration.dispatchCommand({
      type: "thread.create",
      commandId: newCommandId(),
      threadId: nextThreadId,
      projectId: sourceThread.projectId,
      title: sourceThread.title,
      modelSelection: sourceThread.modelSelection,
      runtimeMode: sourceThread.runtimeMode,
      interactionMode: sourceThread.interactionMode,
      branch: sourceThread.branch,
      worktreePath: sourceThread.worktreePath,
      createdAt,
    });

    await api.orchestration.dispatchCommand({
      type: "thread.turn.start",
      commandId: newCommandId(),
      threadId: nextThreadId,
      message: {
        messageId: newMessageId(),
        role: "user",
        text: firstUserMessage.text,
        attachments: [],
      },
      modelSelection: sourceThread.modelSelection,
      titleSeed: sourceThread.title,
      runtimeMode: sourceThread.runtimeMode,
      interactionMode: sourceThread.interactionMode,
      createdAt,
    });

    await waitForStartedServerThread(scopeThreadRef(sourceEnvId, nextThreadId));

    useColumnsStore
      .getState()
      .bindColumn(columnId, { environmentId: sourceEnvId, threadId: nextThreadId });

    return { ok: true, newThreadId: nextThreadId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "restart failed",
    };
  }
}
