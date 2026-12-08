import { Worker } from "node:worker_threads";
const url = new URL("./bid-worker.ts", import.meta.url);
console.log("Creating worker at:", url.href);
console.log("process.execArgv:", process.execArgv);
const w = new Worker(url, { execArgv: ["--import", "tsx/esm"] });
w.on("error", (e: Error) => { console.log("error:", e.message); process.exit(1); });
w.on("online", () => { console.log("worker online!"); w.terminate(); });
setTimeout(() => process.exit(0), 5000);
