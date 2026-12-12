import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { availableParallelism, platform, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import { WebSocket } from "ws";

const exec = promisify(execFile);
const host = "127.0.0.1";
const stages = [50, 100, 200];
const total = 600;
const reportLabel = process.argv[2] ?? "load-test";
if (!["load-test", "load-test-before", "load-test-after"].includes(reportLabel) || process.argv.length > 3) {
  throw new Error("Expected an optional load-test, load-test-before or load-test-after label");
}
const subject = "ITGS111";
const file = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(256 * 1024 - 9)]);
const testPassword = randomBytes(18).toString("base64url");
const fixtureBucket = "gita-load-fixtures";
const bin = [process.env.MYSQLD_PATH, "C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqld.exe", "/usr/sbin/mysqld", "/usr/bin/mysqld"].find(p => p && existsSync(p));
if (!bin) throw new Error("Set MYSQLD_PATH to an installed MySQL server binary");
const tag = randomBytes(6).toString("hex");
const database = `gita_load_${tag}`;
const tempRoot = path.resolve(tmpdir());
const directory = await mkdtemp(path.join(tempRoot, "gita-load-"));
const children = [];
const sockets = new Set();
let dbObserver;
let runtimeMysqlPid;
let storage;
let cleanupSucceeded = false;
let cleanupTask;

// Allow only OS settings needed to launch tools. No project or cloud credentials are inherited.
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|pathext|systemroot|windir|systemdrive|comspec|temp|tmp|tmpdir|userprofile|home|appdata|localappdata)$/i.test(key)));

async function listen(server) {
  server.listen(0, host);
  await once(server, "listening");
  return server.address().port;
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

async function cleanup() {
  for (const socket of sockets) socket.terminate();
  if (storage) storage.closeAllConnections();
  if (storage?.listening) await new Promise(resolve => storage.close(resolve));
  // Windows may start a separate mysqld process. Shut down the verified fixture
  // via its own MySQL connection before stopping the launcher or deleting files.
  if (dbObserver) {
    try {
      const [[row]] = await dbObserver.query("SELECT @@datadir AS location, DATABASE() AS name");
      assert.equal(path.resolve(row.location), path.join(directory, "mysql"));
      assert.equal(row.name, database);
      await dbObserver.query("SHUTDOWN");
    } finally {
      await dbObserver.end().catch(() => {});
    }
  }
  for (const child of [...children].reverse()) await stopChild(child);
  assert.equal(path.dirname(directory), tempRoot);
  assert.match(path.basename(directory), /^gita-load-[A-Za-z0-9]+$/);
  await rm(directory, { recursive: true, maxRetries: 12, retryDelay: 350 });
  cleanupSucceeded = !existsSync(directory);
}

function cleanupOnce() {
  cleanupTask ??= cleanup();
  return cleanupTask;
}

for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  process.once(signal, () => cleanupOnce().finally(() => process.exit(code)));
}

const formatId = n => String(81000000 + n);
async function seed(connection, storageOrigin) {
  const hash = await bcrypt.hash(testPassword, 12);
  await connection.execute("INSERT INTO colleges (id, slug, code, nameAr) VALUES (1,'load-local','LOAD-LOCAL','كلية تجريبية')");
  const accounts = Array.from({ length: total }, (_, index) => [formatId(index), `طالب اختبار ${index + 1}`, hash, "approved", "VERIFIED", 1, 1, JSON.stringify([subject])]);
  await connection.query("INSERT INTO students (studentID, fullName, passwordHash, registrationStatus, verificationStatus, isApproved, onboardingCompleted, enrolledCourses) VALUES ?", [accounts]);
  await connection.execute(`INSERT INTO academicFiles (fileName,fileType,subject,courseCode,year,uploadedByStudentID,fileKey,fileUrl,fileSize,mimeType,status,isApproved)
    VALUES ('load.pdf','summary','ITGS111 - مقدمة في تقنية المعلومات','ITGS111',2025,1,'load.pdf',?,?,'application/pdf','approved',TRUE)`, [storageOrigin + "/load.pdf", file.length]);
  const [[row]] = await connection.query("SELECT COUNT(*) AS students FROM students");
  assert.equal(Number(row.students), total);
}

async function getProcessStats(pids) {
  if (platform() === "win32") {
    const script = `@(Get-Process -Id ${pids.join(",")} | ForEach-Object { @{pid=$_.Id; cpu=$_.CPU; rss=$_.WorkingSet64} }) | ConvertTo-Json -Compress`;
    const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: cleanEnv, timeout: 5000 });
    return [JSON.parse(stdout)].flat();
  }
  const { stdout } = await exec("ps", ["-p", pids.join(","), "-o", "pid=,cputimes=,rss="], { timeout: 5000 });
  return stdout.trim().split("\n").map(line => {
    const [pid, cpu, rss] = line.trim().split(/\s+/).map(Number);
    return { pid, cpu, rss: rss * 1024 };
  });
}

const round = value => Math.round(value * 10) / 10;
const percentile = (sorted, p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? 0;
function summarize(samples) {
  const sorted = samples.map(item => item.ms).sort((a, b) => a - b);
  const errors = samples.filter(item => !item.ok);
  return { count: samples.length, errors: errors.length, errorPercent: round(100 * errors.length / (samples.length || 1)),
    meanMs: round(sorted.reduce((a, b) => a + b, 0) / (sorted.length || 1)),
    p95Ms: round(percentile(sorted, .95)), p99Ms: round(percentile(sorted, .99)), maxMs: round(sorted.at(-1) ?? 0),
    errorKinds: Object.fromEntries([...new Set(errors.map(item => item.error))].map(error => [error, errors.filter(item => item.error === error).length])),
  };
}

async function trpc(origin, procedure, input, token, mutation = false) {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const payload = JSON.stringify({ json: input });
  const response = await fetch(`${origin}/api/trpc/${procedure}${mutation ? "" : `?input=${encodeURIComponent(payload)}`}`, {
    method: mutation ? "POST" : "GET", headers, body: mutation ? payload : undefined,
    redirect: "error", signal: AbortSignal.timeout(180_000),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(`HTTP_${response.status}`);
  assert(data.result?.data?.json, "Missing response data");
  return data.result.data.json;
}

async function websocket(origin, token) {
  const socket = new WebSocket(origin.replace("http:", "ws:") + "/ws", { headers: { Authorization: `Bearer ${token}` }, handshakeTimeout: 30_000 });
  sockets.add(socket);
  // The application authorizes asynchronously after upgrade; retry the first ping until ready.
  const poke = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send("ping"); }, 30);
  try {
    const abort = AbortSignal.timeout(30_000);
    await Promise.race([once(socket, "message", { signal: abort }).then(([payload]) => assert.equal(payload.toString(), "pong")),
      once(socket, "close", { signal: abort }).then(() => { throw new Error("WS_CLOSED"); })]);
  } finally {
    clearInterval(poke);
    socket.on("error", () => {});
    socket.terminate();
    sockets.delete(socket);
  }
}

async function status() {
  const [rows] = await dbObserver.query("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Threads_running')");
  return Object.fromEntries(rows.map(row => [row.Variable_name, Math.max(0, Number(row.Value) - 1)]));
}

async function sqlTotals() {
  const [[row]] = await dbObserver.execute(`SELECT COALESCE(SUM(COUNT_STAR),0) AS count, COALESCE(SUM(SUM_TIMER_WAIT),0) AS time
    FROM performance_schema.events_statements_summary_by_digest WHERE SCHEMA_NAME=?`, [database]);
  return { count: Number(row.count), ms: Number(row.time) / 1e9 };
}

const metricsRequest = (child, action) => new Promise((resolve, reject) => {
  const id = Math.random();
  const alarm = setTimeout(() => { child.off("message", onMessage); reject(new Error("Metrics timeout")); }, 180_000);
  function onMessage(message) {
    if (message.id !== id) return;
    clearTimeout(alarm);
    child.off("message", onMessage);
    resolve(message.metrics);
  }
  child.on("message", onMessage);
  child.send({ action, id });
});

async function runStage(n, offset, app, dbProcess, origin, storageOrigin, residents) {
  const samples = {};
  const phaseMetrics = {};
  const users = Array.from({ length: n }, (_, index) => ({ id: formatId(offset + index), token: undefined, url: undefined }));
  const pids = [app.pid, dbProcess.pid];
  const resources = Object.fromEntries(pids.map(pid => [pid, { peakCpuOneCorePercent: 0, maxRssMiB: 0 }]));
  let peakConnections = 0, peakThreadsRunning = 0;
  const stop = new AbortController();
  const observe = async () => {
    let last = new Map();
    while (!stop.signal.aborted) {
      const snapshot = await getProcessStats(pids);
      const now = performance.now();
      for (const process of snapshot) {
        const result = resources[process.pid];
        result.maxRssMiB = Math.max(result.maxRssMiB, process.rss / 1048576);
        const prev = last.get(process.pid);
        if (prev) result.peakCpuOneCorePercent = Math.max(result.peakCpuOneCorePercent, 1e5 * (process.cpu - prev.cpu) / (now - prev.at));
        last.set(process.pid, { cpu: process.cpu, at: now });
      }
      await wait(400, undefined, { signal: stop.signal }).catch(() => {});
    }
  };
  const observeDb = async () => {
    while (!stop.signal.aborted) {
      const db = await status();
      peakConnections = Math.max(peakConnections, db.Threads_connected);
      peakThreadsRunning = Math.max(peakThreadsRunning, db.Threads_running);
      await wait(100, undefined, { signal: stop.signal }).catch(() => {});
    }
  };
  const observers = [observe(), observeDb()];
  for (const promise of observers) promise.catch(() => {});

  async function sample(work) {
    const started = performance.now();
    try { await work(); return { ok: true, ms: performance.now() - started }; }
    catch (error) {
      const label = error?.message;
      const safeLabel = /^(HTTP_\d{3}|WS_CLOSED|SKIPPED_DEPENDENCY)$/.test(label) ? label : error?.name ?? "Error";
      return { ok: false, ms: performance.now() - started, error: safeLabel };
    }
  }

  async function mixedTraffic(loginFinished) {
    const operations = {
      duringLoginBrowse: token => trpc(origin, "library.getSubjectContent", { subjectId: subject }, token),
      duringLoginDownload: async token => {
        const result = await trpc(origin, "files.download", { fileId: 1 }, token, true);
        const url = new URL(result.url);
        assert.equal(url.origin, storageOrigin);
        const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) });
        assert(response.ok && (await response.arrayBuffer()).byteLength === file.byteLength);
      },
      duringLoginWebSocket: token => websocket(origin, token),
    };
    await Promise.all(Object.entries(operations).map(async ([name, run], index) => {
      const rows = samples[name] = [];
      const token = residents[index];
      do {
        rows.push(await sample(() => run(token)));
        if (!loginFinished()) await wait(500);
      } while (!loginFinished());
    }));
  }

  async function wave(name, work, mix = false) {
    await metricsRequest(app, "start");
    const before = await sqlTotals();
    const tick = performance.now();
    let done = false;
    const main = Promise.all(users.map(user => sample(() => work(user)))).then(results => {
      samples[name] = results;
      done = true;
    });
    await Promise.all([main, mix ? mixedTraffic(() => done) : Promise.resolve()]);
    const elapsedMs = performance.now() - tick;
    const after = await sqlTotals();
    const count = after.count - before.count;
    phaseMetrics[name] = { elapsedMs: round(elapsedMs), sqlQueries: count, meanSqlEngineMs: round(count ? (after.ms - before.ms) / count : 0), ...(await metricsRequest(app, "read")) };
    console.log(`${n} users · ${name}: ${round(elapsedMs)} ms, ${samples[name].filter(item => !item.ok).length} unsuccessful`);
  }
  const tokenFor = user => { if (!user.token) throw new Error("SKIPPED_DEPENDENCY"); return user.token; };
  try {
    await wave("login", async user => {
      const login = await trpc(origin, "auth.loginStudent", { studentID: user.id, password: testPassword }, undefined, true);
      assert(login.success && login.token);
      user.token = login.token;
    }, true);
    await wave("library", user => trpc(origin, "library.getOverview", null, tokenFor(user)));
    await wave("subject", user => trpc(origin, "library.getSubjectContent", { subjectId: subject }, tokenFor(user)));
    await wave("downloadLink", async user => {
      const result = await trpc(origin, "files.download", { fileId: 1 }, tokenFor(user), true);
      const url = new URL(result.url);
      assert.equal(url.origin, storageOrigin);
      assert(url.searchParams.has("X-Amz-Signature"));
      user.url = url;
    });
    await wave("downloadBytes", async user => {
      if (!user.url) throw new Error("SKIPPED_DEPENDENCY");
      const response = await fetch(user.url, { redirect: "error", signal: AbortSignal.timeout(30_000) });
      assert(response.ok && (await response.arrayBuffer()).byteLength === file.byteLength);
    });
    await wave("websocket", user => websocket(origin, tokenFor(user)));
  } finally {
    stop.abort();
    await Promise.all(observers);
  }
  const stats = Object.fromEntries(Object.entries(samples).map(([name, rows]) => [name, summarize(rows)]));
  return { concurrency: n, total: summarize(Object.values(samples).flat()), operations: stats,
    peakDbConnections: peakConnections, peakDbThreadsRunning: peakThreadsRunning,
    node: resources[app.pid], mysql: resources[dbProcess.pid], phaseMetrics };
}

let report;
try {
  const temporaryPort = createServer();
  const dbPort = await listen(temporaryPort);
  await new Promise(resolve => temporaryPort.close(resolve));
  const datadir = path.join(directory, "mysql");
  await mkdir(datadir);
  await exec(bin, ["--no-defaults", "--initialize-insecure", `--datadir=${datadir}`], { env: cleanEnv, timeout: 60_000 });
  const pidFile = path.join(directory, "mysqld.pid");
  const dbProcess = spawn(bin, ["--no-defaults", `--datadir=${datadir}`, `--port=${dbPort}`, `--bind-address=${host}`,
    `--pid-file=${pidFile}`, "--mysqlx=0", "--innodb-buffer-pool-size=128M", "--performance-schema=ON"], { env: cleanEnv, stdio: "ignore" });
  children.push(dbProcess);
  let init;
  for (let retry = 0; retry < 80 && !init; retry++) {
    try { init = await mysql.createConnection({ host, port: dbPort, user: "root", connectTimeout: 500 }); }
    catch { await wait(250); }
  }
  if (!init) throw new Error("Local MySQL did not start");
  runtimeMysqlPid = Number((await readFile(pidFile, "utf8")).trim());
  assert(Number.isSafeInteger(runtimeMysqlPid) && runtimeMysqlPid > 0);
  try {
    const [[identity]] = await init.query("SELECT @@datadir AS location");
    assert.equal(path.resolve(identity.location), datadir, "Unexpected database server on the test port");
    await init.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4`);
  }
  finally { await init.end(); }
  const uri = `mysql://root@${host}:${dbPort}/${database}`;
  dbObserver = await mysql.createConnection(uri);
  await exec(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "push", "--force"], { env: { ...cleanEnv, DATABASE_URL: uri }, timeout: 90_000 });
  storage = createServer((req, res) => {
    const url = new URL(req.url, `http://${host}`);
    if (req.method !== "GET" || url.pathname !== `/${fixtureBucket}/load.pdf` || !url.searchParams.has("X-Amz-Signature")) return res.writeHead(404).end();
    return res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": file.byteLength }).end(file);
  });
  const storageOrigin = `http://${host}:${await listen(storage)}`;
  await seed(dbObserver, storageOrigin);
  console.log(`Seeded ${total} synthetic students in disposable loopback MySQL.`);
  const app = fork(path.resolve("scripts/load-test-app.ts"), [], { execArgv: ["--import", "tsx"], silent: true, env: {
    ...cleanEnv, LOAD_TEST_CHILD: "1", NODE_ENV: "test", DATABASE_URL: uri, JWT_SECRET: randomBytes(32).toString("hex"),
    B2_BUCKET_NAME: fixtureBucket, B2_REGION: "us-west-004", B2_ENDPOINT: storageOrigin,
    B2_APPLICATION_KEY_ID: "load-fixture", B2_APPLICATION_KEY: randomBytes(32).toString("hex"),
  } });
  children.push(app);
  app.stdout.resume();
  app.stderr.resume();
  const [{ port }] = await once(app, "message", { signal: AbortSignal.timeout(45_000) });
  assert(Number.isInteger(port));
  const origin = `http://${host}:${port}`;
  const residentTokens = [];
  for (let i = total - 3; i < total; i++) {
    const session = await trpc(origin, "auth.loginStudent", { studentID: formatId(i), password: testPassword }, undefined, true);
    assert(session.success && session.token);
    residentTokens.push(session.token);
  }
  report = { environment: { platform: platform(), logicalCpusAvailable: availableParallelism(), node: process.version,
    mysql: dbObserver.serverVersion ?? (await dbObserver.query("SELECT VERSION() AS version"))[0][0].version,
    isolation: "loopback disposable MySQL, actual application tRPC and WebSocket; storage stand-in; AI disabled",
    seededStudents: total, fileBytes: file.byteLength }, stages: [] };
  let offset = 0;
  for (const n of stages) {
    report.stages.push(await runStage(n, offset, app, { pid: runtimeMysqlPid }, origin, storageOrigin, residentTokens));
    offset += n;
    await wait(1500);
  }
} catch (error) {
  console.error(`Isolated load test failed: ${error?.code ?? error?.name ?? "Error"}`);
  if (error instanceof assert.AssertionError) console.error("A fixture or response validation failed.");
  process.exitCode = 1;
} finally {
  try { await cleanupOnce(); }
  catch (error) {
    console.error(`Disposable database cleanup failed: ${error?.code ?? error?.name ?? "Error"}`);
    process.exitCode = 1;
  }
  console.log(`Disposable database and synthetic accounts removed: ${cleanupSucceeded}`);
}
if (report) {
  report.environment.cleanupSucceeded = cleanupSucceeded;
  await mkdir("test-results", { recursive: true });
  await writeFile(`test-results/${reportLabel}.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(`Report: test-results/${reportLabel}.json`);
  if (report.stages.some(stage => stage.total.errors)) process.exitCode = 1;
}
