import { parentPort } from "node:worker_threads";
import { toPlayerView } from "@ninety-nine/game-engine";
import { chooseActionV2 } from "@ninety-nine/bot";

/** Worker entry point: receives bid tasks, computes them, posts back decisions. */
parentPort.on("message", (msg) => {
  const view = toPlayerView(msg.state, msg.playerId);
  const decision = chooseActionV2(view, msg.botConfig);
  parentPort.postMessage({ taskId: msg.taskId, decision });
});
