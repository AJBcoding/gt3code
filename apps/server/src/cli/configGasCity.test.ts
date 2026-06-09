import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as NetService from "@t3tools/shared/Net";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { resolveCliAuthConfigWithGasCity } from "./configGasCity.ts";

// The gascity wrapper's contract is to read `<cityHome>/defaults.toml` and seed
// the auto-bootstrap default provider/model into the REAL process.env (without
// clobbering values already present), so a subsequent resolveServerConfig reads
// them via ConfigProvider.fromEnv. These tests assert that seeding directly on
// process.env — the env -> resolved-config read is separately covered by
// config.test.ts ("reads T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER ... from env").
const MANAGED_ENV_KEYS = [
  "T3CODE_GASCITY_HOME",
  "T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER",
  "T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL",
] as const;

const DEFAULTS_TOML = [
  "[t3code.auto_bootstrap]",
  'provider = "claudeAgent"',
  'model = "claude-opus-4-7"',
  "",
].join("\n");

it.layer(NodeServices.layer)("resolveCliAuthConfigWithGasCity", (it) => {
  const writeDefaultsToml = Effect.fn(function* (body: string) {
    const fs = yield* FileSystem.FileSystem;
    const { join } = yield* Path.Path;
    const cityHome = yield* fs.makeTempDirectory({ prefix: "t3-gascity-home-" });
    yield* fs.writeFileString(join(cityHome, "defaults.toml"), body);
    return cityHome;
  });

  // Snapshot + override the managed env keys, run the wrapper (which both reads
  // T3CODE_GASCITY_HOME and mutates the auto-bootstrap keys as a side effect),
  // then assert on process.env while the override window is still open — and
  // restore in `finally` so the assertion is order-independent even if it
  // throws. NetService.layer is the only context resolveServerConfig needs to
  // run to completion here; we assert on process.env, not the resolved config.
  const runWrapperWithEnv = (
    overrides: Record<string, string | undefined>,
    assertEnv: () => void,
  ) =>
    Effect.gen(function* () {
      const snapshot = new Map<string, string | undefined>();
      for (const key of MANAGED_ENV_KEYS) {
        snapshot.set(key, process.env[key]);
        delete process.env[key];
      }
      for (const [key, value] of Object.entries(overrides)) {
        if (value !== undefined) {
          process.env[key] = value;
        }
      }
      try {
        yield* resolveCliAuthConfigWithGasCity({ baseDir: Option.none() }, Option.none()).pipe(
          Effect.provide(NetService.layer),
        );
        assertEnv();
      } finally {
        for (const [key, value] of snapshot) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
      }
    });

  it.effect("seeds auto-bootstrap provider/model from gascity defaults.toml", () =>
    Effect.gen(function* () {
      const cityHome = yield* writeDefaultsToml(DEFAULTS_TOML);
      yield* runWrapperWithEnv({ T3CODE_GASCITY_HOME: cityHome }, () => {
        expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER).toBe("claudeAgent");
        expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL).toBe("claude-opus-4-7");
      });
    }),
  );

  it.effect("does not clobber an explicit env default with the city default", () =>
    Effect.gen(function* () {
      const cityHome = yield* writeDefaultsToml(DEFAULTS_TOML);
      yield* runWrapperWithEnv(
        // Env beats city defaults — the wrapper must not overwrite provider.
        { T3CODE_GASCITY_HOME: cityHome, T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER: "codex" },
        () => {
          expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER).toBe("codex");
          // model has no env override, so it is still seeded from the city default.
          expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL).toBe("claude-opus-4-7");
        },
      );
    }),
  );

  it.effect("seeds nothing when no defaults.toml exists", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const emptyCityHome = yield* fs.makeTempDirectory({ prefix: "t3-gascity-empty-" });
      yield* runWrapperWithEnv({ T3CODE_GASCITY_HOME: emptyCityHome }, () => {
        expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_PROVIDER).toBeUndefined();
        expect(process.env.T3CODE_AUTO_BOOTSTRAP_DEFAULT_MODEL).toBeUndefined();
      });
    }),
  );
});
