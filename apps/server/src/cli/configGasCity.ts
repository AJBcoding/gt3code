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
import {
  type CliAuthLocationFlags,
  type CliServerFlags,
  resolveCliAuthConfig,
  resolveServerConfig,
} from "./config.ts";

const resolveCityHome = (): string => {
  const fromEnv = process.env.T3CODE_GASCITY_HOME?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return path.join(process.cwd(), ".t3-dev", "gascity");
};

/**
 * Read `<cityHome>/defaults.toml` and seed the auto-bootstrap default
 * provider/model env vars in-process so a subsequent `resolveServerConfig`
 * (which reads them via `ConfigProvider.fromEnv`) honors the gascity city
 * defaults. Precedence (lowest -> highest):
 *   1. Upstream built-in default (codex / DEFAULT_MODEL)
 *   2. Gascity city defaults (from `<cityHome>/defaults.toml`)
 *   3. Env vars (T3CODE_*)
 *   4. CLI flags
 *
 * Effect's `ConfigProvider.fromEnv` reads `process.env` at the time the
 * `EnvServerConfig` Config is interpreted, so mutating `process.env` before
 * config resolution gives us the desired precedence without touching upstream
 * code. Env vars are NOT clobbered if already present -- preserving the "env
 * beats city defaults" precedence -- which also makes this idempotent across
 * multiple entry points.
 *
 * The city home is resolved from `T3CODE_GASCITY_HOME`, falling back to
 * `${cwd}/.t3-dev/gascity` (matching the existing precedent in
 * `apps/server/src/gc/Layers/GcApiClient.ts`).
 */
const primeGasCityAutoBootstrapEnv = Effect.gen(function* () {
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
});

/**
 * Fork-only wrapper around `resolveServerConfig` that layers gascity city
 * defaults between env and built-in (see {@link primeGasCityAutoBootstrapEnv}).
 * Used by the `start` / `serve` server commands.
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
    yield* primeGasCityAutoBootstrapEnv;
    return yield* resolveServerConfig(flags, cliLogLevel, options);
  });

/**
 * Fork-only wrapper around `resolveCliAuthConfig` that applies the same
 * gascity city-default seeding as {@link resolveServerConfigWithGasCity}.
 *
 * Without this, the `bd project add` path (apps/server/src/cli/project.ts ->
 * runProjectMutation) resolved config via the bare `resolveCliAuthConfig` and
 * fed it to `getAutoBootstrapDefaultModelSelection`, so newly added projects
 * silently fell back to the upstream codex default instead of honoring
 * `<cityHome>/defaults.toml`.
 */
export const resolveCliAuthConfigWithGasCity = (
  flags: CliAuthLocationFlags,
  cliLogLevel: Option.Option<LogLevel.LogLevel>,
) =>
  Effect.gen(function* () {
    yield* primeGasCityAutoBootstrapEnv;
    return yield* resolveCliAuthConfig(flags, cliLogLevel);
  });
