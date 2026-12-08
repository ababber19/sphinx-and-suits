import { parseArgs } from "node:util";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_V2_CONFIG } from "@ninety-nine/bot";
import type { SimulationConfig } from "./types.js";
import { runSimulation } from "./runner.js";
import { writeResults } from "./csv-writer.js";

/** Resolves the output directory, auto-incrementing an index under results/YYYY-MM-DD/. */
function resolveOutputDir(explicit: string | undefined): string {
  if (explicit) return explicit;

  const date = new Date().toISOString().slice(0, 10);
  const base = path.join("results", date);
  fs.mkdirSync(base, { recursive: true });

  const existing = fs
    .readdirSync(base)
    .filter((d: string) => /^\d+$/.test(d))
    .map(Number);
  const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
  return path.join(base, String(next).padStart(3, "0"));
}

/** Parses CLI arguments into a SimulationConfig with sensible defaults. */
function parseConfig(): SimulationConfig {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const { values } = parseArgs({
    args,
    options: {
      games: { type: "string", default: "100" },
      mode: { type: "string", default: "firstTo100" },
      rounds: { type: "string", default: "3" },
      seed: { type: "string" },
      concurrency: { type: "string", default: String(os.cpus().length) },
      output: { type: "string" },
    },
    strict: false,
  });

  const mode = values.mode as string;
  const modeConfig =
    mode === "roundBased"
      ? ({ mode: "roundBased" as const, rounds: parseInt(values.rounds as string, 10) as 3 | 6 | 9 })
      : ({ mode: "firstTo100" as const });

  return {
    gameCount: parseInt(values.games as string, 10),
    gameConfig: {
      modeConfig,
      variants: {},
      playerCount: 3,
    },
    botConfigs: [DEFAULT_V2_CONFIG, DEFAULT_V2_CONFIG, DEFAULT_V2_CONFIG],
    seed: values.seed !== undefined ? parseInt(values.seed as string, 10) : null,
    concurrency: parseInt(values.concurrency as string, 10),
    outputDir: resolveOutputDir(values.output as string | undefined),
  };
}

async function main(): Promise<void> {
  const config = parseConfig();

  console.log("Simulation config:");
  console.log(`  Games: ${config.gameCount}`);
  console.log(`  Mode: ${config.gameConfig.modeConfig.mode}`);
  console.log(`  Seed: ${config.seed ?? "random"}`);
  console.log(`  Concurrency: ${config.concurrency} workers`);
  console.log(`  Bot configs: DEFAULT_V2_CONFIG (all seats)`);
  console.log(`  Output: ${config.outputDir}`);
  console.log();

  const start = performance.now();

  const result = await runSimulation(config, (completed, total) => {
    const elapsed = ((performance.now() - start) / 1000).toFixed(1);
    process.stdout.write(`\rRunning... Game ${completed}/${total} (${elapsed}s elapsed)`);
  });

  const durationMs = Math.round(performance.now() - start);
  console.log();
  console.log();

  writeResults(result, durationMs);

  console.log(
    `Done. ${result.games.length} games, ${result.rounds.length} rounds, ${result.decisions.length} decisions.`,
  );
  console.log(`Duration: ${(durationMs / 1000).toFixed(1)}s`);
  console.log(`Results: ${config.outputDir}/`);
}

main();
