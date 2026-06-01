// @effect-diagnostics nodeBuiltinImport:off
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parse as parseToml } from "smol-toml";

export interface GasCityAutoBootstrapDefaults {
  readonly provider?: string;
  readonly model?: string;
}

export class GasCityDefaultsParseError extends Error {
  readonly _tag = "GasCityDefaultsParseError";
}

/**
 * Reads `<cityHome>/defaults.toml` and returns the
 * `[t3code.auto_bootstrap]` section as a plain object. Returns an empty object
 * when the file does not exist or the section is absent. Throws
 * `GasCityDefaultsParseError` when the file is malformed.
 *
 * The caller is responsible for determining `cityHome`. The gascity wrapper
 * uses `T3CODE_GASCITY_HOME` (with the `${cwd}/.t3-dev/gascity` fallback) to
 * locate the active city directory.
 */
export function readGascityAutoBootstrapDefaults(
  cityHome: string,
): GasCityAutoBootstrapDefaults {
  const tomlPath = path.join(cityHome, "defaults.toml");
  if (!existsSync(tomlPath)) {
    return {};
  }
  let raw: string;
  try {
    raw = readFileSync(tomlPath, "utf8");
  } catch (cause) {
    throw new GasCityDefaultsParseError(
      `Failed to read ${tomlPath}: ${String(cause)}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = parseToml(raw);
  } catch (cause) {
    throw new GasCityDefaultsParseError(
      `Failed to parse ${tomlPath}: ${String(cause)}`,
    );
  }
  const t3code = (parsed as Record<string, unknown> | undefined)?.t3code as
    | Record<string, unknown>
    | undefined;
  const autoBootstrap = t3code?.auto_bootstrap as
    | { provider?: unknown; model?: unknown }
    | undefined;
  if (!autoBootstrap) {
    return {};
  }
  const result: { provider?: string; model?: string } = {};
  if (typeof autoBootstrap.provider === "string") {
    result.provider = autoBootstrap.provider;
  }
  if (typeof autoBootstrap.model === "string") {
    result.model = autoBootstrap.model;
  }
  return result;
}
