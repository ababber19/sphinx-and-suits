import { parentPort } from "node:worker_threads";
import { toPlayerView } from "@ninety-nine/game-engine";
import { chooseActionV2, chooseActionRandom, DEFAULT_V2_CONFIG } from "@ninety-nine/bot";

/** Worker entry point: receives bid tasks, computes them, posts back decisions. */
parentPort.on("message", (msg) => {
  const view = toPlayerView(msg.state, msg.playerId);
  const seat = msg.seatConfig;
  let decision;
  if (seat.type === "random") {
    decision = chooseActionRandom(view);
  } else {
    const botConfig = seat.botConfig
      ? { ...DEFAULT_V2_CONFIG, ...seat.botConfig }
      : DEFAULT_V2_CONFIG;
    decision = chooseActionV2(view, botConfig);
  }
  parentPort.postMessage({ taskId: msg.taskId, decision });
});
