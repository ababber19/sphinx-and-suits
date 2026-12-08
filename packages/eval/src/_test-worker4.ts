import { Worker } from "node:worker_threads";
const url = new URL("./bid-worker.ts", import.meta.url);
console.log("Creating 4 workers at:", url.href);

for (let i = 0; i < 4; i++) {
  const w = new Worker(url, { execArgv: ["--import", "tsx/esm"] });
  w.on("error", (e: Error) => { console.log(`worker ${i} error:`, e.message); });
  w.on("online", () => { console.log(`worker ${i} online`); w.terminate(); });
}
setTimeout(() => process.exit(0), 10000);
