// @effect-diagnostics nodeBuiltinImport:off
import path from "node:path";

import {
  type GasCityAutoBootstrapDefaults,
  readGascityAutoBootstrapDefaults,
} from "@t3tools/gascity-config";
import * as Effect from "effect/Effect";
import * as LogLevel from "effect/LogLevel";
import * as Option from "effect/Option";

import type { StartupPresentation } from "../config.ts";
import { type CliServerFlags, resolveServerConfig } from "./config.ts";

const resolveCityHome = (): string => {
  const fromEnv = process.env.T3CODE_GASCITY_HOME?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return path.join(process.cwd(), ".t3-dev", "gascity");
};

/**
 * Fork-only wrapper around `resolveServerConfig` that layers gascity city
 * defaults between env and built-in. Precedence (lowest -> highest):
 *   1. Upstream built-in default (codex / DEFAULT_MODEL)
 *   2. Gascity city defaults (from `<cityHome>/defaults.toml`)
 *   3. Env vars (T3CODE_*)
 *   4. CLI flags
 *
 * Implementation strategy: set the env vars in-process BEFORE
 * `resolveServerConfig` reads them via `ConfigProvider.fromEnv`. Effect's
 * `ConfigProvider.fromEnv` reads `process.env` at the time the
 * `EnvServerConfig` Config is interpreted, so mutating `process.env` before
 * `resolveServerConfig` runs gives us the desired precedence without touching
 * upstream code.
 *
 * Env vars set by this wrapper are NOT clobbered if already present --
 * preserving the "env beats city defaults" precedence.
 *
 * The city home is resolved from `T3CODE_GASCITY_HOME`, falling back to
 * `${cwd}/.t3-dev/gascity` (matching the existing precedent in
 * `apps/server/src/gc/Layers/GcApiClient.ts`).
 */
export const resolveServerConfigWithGasCity = (
  flags: CliServerFlags,
  cliLogLevel: Option.Option<LogLevel.LogLevel>,
  options?: {
    readonly startupPresentation?: StartupPresentation;
    readonly forceAutoBootstrapProjectFromCwd?: boolean;
  },
) =>
  Effect.gen(function* () {
    const cityHome = resolveCityHome();
    const defaults: GasCityAutoBootstrapDefaults = yield* Effect.try({
      try: () => readGascityAutoBootstrapDefaults(cityHome),
      catch: (cause) => cause,
    }).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("gascity defaults.toml parse failed; ignoring", {
          cityHome,
          cause,
        }).pipe(Effect.as<GasCityAutoBootstrapDefaults>({})),
      ),
    );
    if (
      defaults.provider !== undefined &&
      process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER === undefined
    ) {
      process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER = defaults.provider;
    }
    if (
      defaults.model !== undefined &&
      process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL === undefined
    ) {
      process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL = defaults.model;
    }
    return yield* resolveServerConfig(flags, cliLogLevel, options);
  });
