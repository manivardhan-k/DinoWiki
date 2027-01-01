// Run the production atlas and the local reader together, including offline.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const python = "services/ml/.venv/bin/python";
const next = "node_modules/next/dist/bin/next";
if (![python, next, ".next/BUILD_ID"].every(path => existsSync(path))) {
  console.error("First run npm ci and npm run setup from the project root.");
  process.exit(1);
}

const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));

function start(command, args) {
  const child = spawn(command, args, { stdio: "inherit" });
  children.add(child);
  child.on("error", error => console.error(error.message));
  child.once("close", (code, signal) => {
    children.delete(child);
    stop(signal === "SIGINT" ? 0 : code ?? 1);
  });
}

const host = "127.0.0.1";
start(python, ["-m", "uvicorn", "dinowiki_ml.main:app", "--app-dir", "services/ml",
  "--host", host, "--port", "8765", "--no-access-log"]);

// Wait for the reader so the first page can load saved research immediately.
const deadline = Date.now() + 30000;
while (!stopping) {
  const response = await fetch("http://127.0.0.1:8765/health", {
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (stopping) break;
  if (response?.ok) {
    const health = await response.json().catch(() => null);
    if (health?.reader_v2?.facts_ready && health.semantic_ready &&
        health.literature_status === "ready" && health.literature_semantic_ready) {
      if (!stopping) start(process.execPath, [next, "start", "--hostname", host, "--port", "3000"]);
      break;
    }
    console.error("Reader indexes are missing or stale. Run npm run setup again.");
    stop(1);
  } else if (Date.now() >= deadline) {
    console.error("Reader startup timed out. Check port 8765 and the setup output.");
    stop(1);
  } else {
    await wait(250);
  }
}
