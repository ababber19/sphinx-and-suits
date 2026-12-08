import { Worker } from "node:worker_threads";
import { createGame, beginRound, seededRng } from "@ninety-nine/game-engine";
import { DEFAULT_V2_CONFIG } from "@ninety-nine/bot";
import type { BotDecisionV2 } from "@ninety-nine/bot";

const url = new URL("./bid-worker.ts", import.meta.url);
console.log("Creating pool of 4 workers...");

const workers: Worker[] = [];
let onlineCount = 0;

for (let i = 0; i < 4; i++) {
  const w = new Worker(url, { execArgv: ["--import", "tsx/esm"] });
  workers.push(w);

  w.on("error", (e: Error) => { console.log(`worker ${i} error:`, e.message); });
  w.on("online", () => {
    onlineCount++;
    console.log(`worker ${i} online (${onlineCount}/4)`);
    if (onlineCount === 4) sendTasks();
  });
  w.on("message", (msg: { taskId: number; decision: BotDecisionV2 }) => {
    console.log(`worker ${i} returned task ${msg.taskId}, action: ${msg.decision.action.type}`);
  });
}

function sendTasks() {
  console.log("All workers online, sending bid tasks...");
  const players = [
    { id: "player-0", name: "Bot 0", isBot: true as const },
    { id: "player-1", name: "Bot 1", isBot: true as const },
    { id: "player-2", name: "Bot 2", isBot: true as const },
  ];
  const rng = seededRng(42);
  let state = createGame(
    { modeConfig: { mode: "firstTo100" }, variants: {}, playerCount: 3 },
    players,
  );
  state = beginRound(state, rng);

  for (let i = 0; i < 3; i++) {
    workers[i].postMessage({
      taskId: i,
      state,
      playerId: `player-${i}`,
      botConfig: DEFAULT_V2_CONFIG,
    });
  }

  setTimeout(() => {
    console.log("Done. Terminating workers...");
    for (const w of workers) w.terminate();
    process.exit(0);
  }, 10000);
}
