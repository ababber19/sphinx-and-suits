import { Worker } from "node:worker_threads";
import type { BotDecisionV2 } from "@ninety-nine/bot";
import type { GameState, PlayerId } from "@ninety-nine/types";
import type { SeatConfig } from "./types.js";

interface BidTask {
  taskId: number;
  state: GameState;
  playerId: PlayerId;
  seatConfig: SeatConfig;
}

interface PendingCallbacks {
  resolve: (decision: BotDecisionV2) => void;
  reject: (err: Error) => void;
}

/**
 * A fixed-size pool of worker threads for computing bot bids in parallel.
 * Tasks are queued when all workers are busy and dispatched as workers become idle.
 */
export class BidWorkerPool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private pending = new Map<number, PendingCallbacks>();
  private queue: BidTask[] = [];
  private workerTaskMap = new Map<Worker, number>();
  private nextTaskId = 0;

  constructor(size: number) {
    const workerUrl = new URL("./bid-worker.mjs", import.meta.url);
    for (let i = 0; i < size; i++) {
      const worker = new Worker(workerUrl);

      worker.on("message", (msg: { taskId: number; decision: BotDecisionV2 }) => {
        const cb = this.pending.get(msg.taskId);
        if (cb) {
          this.pending.delete(msg.taskId);
          cb.resolve(msg.decision);
        }
        this.workerTaskMap.delete(worker);
        this.dispatchNext(worker);
      });

      worker.on("error", (err) => {
        const taskId = this.workerTaskMap.get(worker);
        if (taskId !== undefined) {
          const cb = this.pending.get(taskId);
          if (cb) {
            this.pending.delete(taskId);
            cb.reject(err);
          }
          this.workerTaskMap.delete(worker);
        }
        this.dispatchNext(worker);
      });

      this.workers.push(worker);
      this.idle.push(worker);
    }
  }

  /** Dispatch a bid computation to the pool. Returns the bot's decision. */
  computeBid(
    state: GameState,
    playerId: PlayerId,
    seatConfig: SeatConfig,
  ): Promise<BotDecisionV2> {
    const taskId = this.nextTaskId++;
    const task: BidTask = { taskId, state, playerId, seatConfig };

    return new Promise<BotDecisionV2>((resolve, reject) => {
      this.pending.set(taskId, { resolve, reject });

      const worker = this.idle.pop();
      if (worker) {
        this.workerTaskMap.set(worker, taskId);
        worker.postMessage(task);
      } else {
        this.queue.push(task);
      }
    });
  }

  private dispatchNext(worker: Worker): void {
    const next = this.queue.shift();
    if (next) {
      this.workerTaskMap.set(worker, next.taskId);
      worker.postMessage(next);
    } else {
      this.idle.push(worker);
    }
  }

  /** Terminate all workers. Call when the simulation is done. */
  async shutdown(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.workers = [];
    this.idle = [];
  }
}
