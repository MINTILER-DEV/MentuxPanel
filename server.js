const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const http = require("http");
const { spawn, spawnSync } = require("child_process");

const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const dotenv = require("dotenv");
const express = require("express");
const session = require("express-session");
const pty = require("node-pty");
const { Server } = require("socket.io");

dotenv.config();

const app = express();
const server = http.createServer(app);
const workspaceRoot = __dirname;
const dataDir = path.join(workspaceRoot, "data");
const backupDir = path.join(workspaceRoot, "backups");
const auditLogPath = path.join(dataDir, "audit.log");
const terminalRcPath = path.join(dataDir, "terminal-rc.sh");

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(backupDir, { recursive: true });
ensureTerminalRc();

const port = Number(process.env.PORT || 3000);
const sessionSecret =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const authUsername = process.env.AUTH_USERNAME || "admin";
const authPassword = process.env.AUTH_PASSWORD || "";
const authPasswordHash = process.env.AUTH_PASSWORD_HASH || "";

if (!authPassword && !authPasswordHash) {
  console.error("Set AUTH_PASSWORD or AUTH_PASSWORD_HASH before starting.");
  process.exit(1);
}

const isProduction = process.env.NODE_ENV === "production";
const tmuxAvailable = spawnSync("tmux", ["-V"], { encoding: "utf8" }).status === 0;

app.disable("x-powered-by");
app.use(express.json({ limit: "25mb" }));
app.use(cookieParser());

const sessionMiddleware = session({
  name: "mentux.sid",
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 12
  }
});

app.use(sessionMiddleware);
app.use(express.static(path.join(__dirname, "public")));

const io = new Server(server, {
  cors: false
});

io.engine.use(sessionMiddleware);

const terminals = new Map();
let lastCpuSnapshot = takeCpuSnapshot();
let lastDiskSnapshot = readDiskSnapshot();
let lastCpuAlertAt = 0;
const sudoSessionTtlMs = 1000 * 60 * 15;
const panelStatePath = path.join(dataDir, "panel-state.json");
const defaultPanelState = {
  users: [{ username: authUsername, role: "owner", totpEnabled: false }],
  alerts: {
    email: "",
    discordWebhook: "",
    genericWebhook: "",
    cpuThreshold: 90,
    memoryThreshold: 90,
    diskThreshold: 90,
    serviceOfflineAlerts: true,
    failedLoginAlerts: true
  },
  backups: {
    schedule: "manual",
    retentionCount: 5
  },
  security: {
    allowList: [],
    denyList: [],
    emergencyLockMode: false,
    perUserActionLimits: false
  },
  api: {
    tokens: []
  }
};

function appendAuditEvent(event) {
  const line = JSON.stringify({ at: Date.now(), ...event });
  fs.appendFileSync(auditLogPath, `${line}\n`);
}

function ensureTerminalRc() {
  const content = `#!/usr/bin/env bash
if [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi

tmux() {
  if [ -n "$TMUX" ]; then
    case "$1" in
      attach|attach-session|a)
        shift
        command tmux switch-client "$@" 2>/dev/null && return 0
        ;;
    esac
  fi

  command tmux "$@"
}
`;

  fs.writeFileSync(terminalRcPath, content, { mode: 0o755 });
}

function cloneValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function readPanelState() {
  if (!fs.existsSync(panelStatePath)) {
    writePanelState(defaultPanelState);
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(panelStatePath, "utf8"));
    return {
      ...cloneValue(defaultPanelState),
      ...parsed,
      alerts: { ...defaultPanelState.alerts, ...(parsed.alerts || {}) },
      backups: { ...defaultPanelState.backups, ...(parsed.backups || {}) },
      security: { ...defaultPanelState.security, ...(parsed.security || {}) },
      api: { ...defaultPanelState.api, ...(parsed.api || {}) }
    };
  } catch {
    return cloneValue(defaultPanelState);
  }
}

function writePanelState(nextState) {
  fs.writeFileSync(panelStatePath, JSON.stringify(nextState, null, 2));
}

function safeRun(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    ...options
  });

  return {
    ok: result.status === 0,
    code: result.status,
    error: result.error?.message || "",
    stdout: result.stdout || "",
    stderr: result.stderr || ""
  };
}

function findCommandBinary(command) {
  const result = safeRun("which", [command]);
  return {
    found: result.ok,
    path: (result.stdout || "").trim()
  };
}

function probeCommand(command, args = [], unavailableMessage = `${command} is not installed on this host`) {
  const binary = findCommandBinary(command);
  if (!binary.found) {
    return {
      available: false,
      installed: false,
      path: "",
      detail: "",
      warning: unavailableMessage
    };
  }

  const result = safeRun(command, args);
  return {
    available: true,
    installed: true,
    path: binary.path,
    detail: (result.stdout || result.stderr || result.error || binary.path).trim(),
    warning: result.ok ? "" : `${command} is installed but returned an error for this user/session`
  };
}

function requireAuth(req, res, next) {
  if (!req.session?.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  next();
}

function sanitizeUserLabel(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 32);
}

function terminalNamespace(user) {
  return `mentux-${sanitizeUserLabel(user.username)}-${sanitizeUserLabel(user.id)}`;
}

async function passwordMatches(input) {
  if (authPasswordHash) {
    return bcrypt.compare(input, authPasswordHash);
  }

  return input === authPassword;
}

function pathWithinWorkspace(inputPath = "") {
  const resolved = path.resolve(os.homedir(), `.${path.sep}`, inputPath);
  const homeRoot = path.resolve(os.homedir());

  if (resolved !== homeRoot && !resolved.startsWith(`${homeRoot}${path.sep}`)) {
    throw new Error("Path is outside the allowed workspace");
  }

  return resolved;
}

function listTmuxSessionsForUser(user) {
  if (!tmuxAvailable) {
    return [];
  }

  const prefix = `${terminalNamespace(user)}-`;
  const result = spawnSync(
    "tmux",
    ["list-sessions", "-F", "#{session_name}|#{session_created}|#{session_attached}"],
    { encoding: "utf8" }
  );

  if (result.status !== 0) {
    return [];
  }

  return result.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, createdAt, attached] = line.split("|");
      const createdAtMs = Number(createdAt || 0) * 1000;
      return { name, createdAt: createdAtMs, attached: attached === "1" };
    })
    .filter((sessionInfo) => sessionInfo.name.startsWith(prefix))
    .map((sessionInfo) => ({
      id: sessionInfo.name.slice(prefix.length),
      name: sessionInfo.name,
      createdAt: sessionInfo.createdAt,
      attached: sessionInfo.attached,
      persistent: true,
      privilege: "user"
    }));
}

function verifySudoPassword(password) {
  const sudoCheck = spawnSync("sudo", ["-S", "-k", "-p", "", "-v"], {
    encoding: "utf8",
    input: `${password || ""}\n`
  });

  if (sudoCheck.status !== 0) {
    throw new Error((sudoCheck.stderr || "Sudo authentication failed").trim());
  }
}

function hasActiveSudoTicket() {
  return spawnSync("sudo", ["-n", "-v"], { encoding: "utf8" }).status === 0;
}

function hasRecentSudoSession(req) {
  const validatedAt = Number(req.session?.sudoValidatedAt || 0);
  return validatedAt > 0 && Date.now() - validatedAt < sudoSessionTtlMs;
}

function rememberSudoSession(req) {
  if (req.session) {
    req.session.sudoValidatedAt = Date.now();
  }
}

function ensureSudoAccess(req, password = "") {
  if (process.getuid?.() === 0) {
    rememberSudoSession(req);
    return;
  }

  if (password) {
    verifySudoPassword(password);
    rememberSudoSession(req);
    return;
  }

  if (hasRecentSudoSession(req) && hasActiveSudoTicket()) {
    return;
  }

  throw new Error("Sudo password is required");
}

function runPrivilegedCommand(req, command, args, password = "", options = {}) {
  const env = {
    ...process.env,
    ...(options.env || {})
  };

  if (process.getuid?.() === 0) {
    return safeRun(command, args, { env });
  }

  ensureSudoAccess(req, password);

  if (password) {
    const result = spawnSync("sudo", ["-S", "-k", "-p", "", command, ...args], {
      encoding: "utf8",
      input: `${password}
`,
      env
    });
    return {
      ok: result.status === 0,
      code: result.status,
      error: result.error?.message || "",
      stdout: result.stdout || "",
      stderr: result.stderr || ""
    };
  }

  return safeRun("sudo", ["-n", command, ...args], { env });
}

function getTerminalEnv(overrides = {}) {
  const nextEnv = {
    ...process.env,
    TERM: "xterm-256color",
    ...overrides
  };

  // If the panel itself was launched inside tmux, do not leak that parent
  // session marker into spawned shells or tmux clients.
  delete nextEnv.TMUX;
  delete nextEnv.TMUX_PANE;

  return nextEnv;
}

function getShellLaunchSpec(privilege = "user") {
  if (privilege === "root" && process.getuid?.() !== 0) {
    return {
      command: "sudo",
      args: ["/bin/bash", "--rcfile", terminalRcPath, "-i"]
    };
  }

  return {
    command: "/bin/bash",
    args: ["--rcfile", terminalRcPath, "-i"]
  };
}

function createTerminal(user, options = {}) {
  const {
    existingId,
    privilege = "user",
    sudoPassword = "",
    skipSudoValidation = false,
    attachTmuxSessionName = ""
  } = options;
  const id = existingId || crypto.randomUUID();
  const namespace = terminalNamespace(user);
  const isRootSession = privilege === "root";
  const externalTmuxTarget = String(attachTmuxSessionName || "").trim();
  const tmuxSessionName = isRootSession ? null : externalTmuxTarget || `${namespace}-${id}`;
  const shellSpec = getShellLaunchSpec(privilege);

  if (isRootSession && process.getuid?.() !== 0 && !skipSudoValidation) {
    verifySudoPassword(sudoPassword);
  }

  if (tmuxAvailable && !isRootSession) {
    const hasSession = spawnSync("tmux", ["has-session", "-t", tmuxSessionName], {
      encoding: "utf8",
      env: getTerminalEnv()
    }).status === 0;

    if (!hasSession && externalTmuxTarget) {
      throw new Error(`tmux session "${tmuxSessionName}" was not found`);
    }

    if (!hasSession) {
      const create = spawnSync(
        "tmux",
        ["new-session", "-d", "-s", tmuxSessionName, shellSpec.command, ...shellSpec.args],
        {
          encoding: "utf8",
          env: getTerminalEnv()
        }
      );

      if (create.status !== 0) {
        throw new Error(create.stderr || "Failed to create tmux session");
      }
    }
  }

  const ptyCommand = isRootSession
    ? shellSpec.command
    : tmuxAvailable
      ? "tmux"
      : shellSpec.command;
  const ptyArgs = isRootSession
    ? shellSpec.args
    : tmuxAvailable
      ? ["attach-session", "-t", tmuxSessionName]
      : shellSpec.args;
  const ptyProcess = pty.spawn(ptyCommand, ptyArgs, {
    name: "xterm-256color",
    cols: 120,
    rows: 32,
    cwd: os.homedir(),
    env: getTerminalEnv()
  });

  const record = {
    id,
    ownerId: user.id,
    tmuxSessionName: tmuxAvailable && !isRootSession ? tmuxSessionName : null,
    pty: ptyProcess,
    sockets: new Set(),
    outputBuffer: "",
    createdAt: Date.now(),
    persistent: tmuxAvailable && !isRootSession,
    privilege
  };

  terminals.set(id, record);
  appendAuditEvent({
    actor: user.username,
    action: "terminal:create",
    target: id,
    privilege
  });

  ptyProcess.onData((data) => {
    record.outputBuffer = `${record.outputBuffer}${data}`.slice(-200000);
    for (const socketId of record.sockets) {
      io.to(socketId).emit("terminal:data", { sessionId: id, data });
    }
  });

  ptyProcess.onExit(() => {
    terminals.delete(id);
    for (const socketId of record.sockets) {
      io.to(socketId).emit("terminal:closed", { sessionId: id });
    }
  });

  return serializeTerminal(record);
}

function serializeTerminal(record) {
  return {
    id: record.id,
    label: record.tmuxSessionName || record.id,
    createdAt: record.createdAt,
    persistent: record.persistent,
    tmuxSessionName: record.tmuxSessionName,
    privilege: record.privilege || "user"
  };
}

function listVisibleTmuxSessions(user) {
  if (!tmuxAvailable) {
    return [];
  }

  const prefix = `${terminalNamespace(user)}-`;
  const result = spawnSync(
    "tmux",
    ["list-sessions", "-F", "#{session_name}|#{session_created}|#{session_attached}"],
    { encoding: "utf8", env: getTerminalEnv() }
  );

  if (result.status !== 0) {
    return [];
  }

  return result.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, createdAt, attached] = line.split("|");
      return {
        name,
        createdAt: Number(createdAt || 0) * 1000,
        attached: attached === "1",
        managed: name.startsWith(prefix)
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function getBootstrapStatus() {
  const aptAvailable = safeRun("apt-get", ["--version"]).ok;
  const packages = [
    { tool: "tmux", package: "tmux", label: "tmux" },
    { tool: "zip", package: "zip", label: "zip" },
    { tool: "unzip", package: "unzip", label: "unzip" },
    { tool: "ufw", package: "ufw", label: "ufw" },
    { tool: "nginx", package: "nginx", label: "nginx" },
    { tool: "certbot", package: "certbot", label: "certbot" },
    { tool: "sqlite3", package: "sqlite3", label: "sqlite3" },
    { tool: "docker", package: "docker.io", label: "docker" },
    { tool: "psql", package: "postgresql-client", label: "psql" },
    { tool: "mysql", package: "mysql-client", label: "mysql" },
    { tool: "redis-cli", package: "redis-tools", label: "redis-cli" }
  ];

  const items = packages.map((item) => {
    const binary = findCommandBinary(item.tool);
    return {
      ...item,
      available: binary.found,
      path: binary.path
    };
  });

  return {
    packageManager: aptAvailable ? "apt-get" : "",
    available: aptAvailable,
    warning: aptAvailable ? "" : "apt-get is not installed, so automatic host bootstrap is unavailable",
    items,
    missingPackages: items.filter((item) => !item.available).map((item) => item.package)
  };
}

function getRestartCapability() {
  if (process.env.PANEL_RESTART_CMD) {
    return {
      available: true,
      mode: "custom-command",
      detail: "Uses PANEL_RESTART_CMD",
      warning: ""
    };
  }

  if (typeof process.env.pm_id !== "undefined" && safeRun("pm2", ["ping"]).ok) {
    return {
      available: true,
      mode: "pm2",
      detail: `Managed by PM2 as process ${process.env.pm_id}`,
      warning: ""
    };
  }

  return {
    available: false,
    mode: "unavailable",
    detail: "No supported restart supervisor detected",
    warning: "Panel restart is unavailable unless the server is managed by PM2 or PANEL_RESTART_CMD is set."
  };
}

function requestPanelRestart() {
  const capability = getRestartCapability();

  if (!capability.available) {
    throw new Error(capability.warning || "Panel restart is unavailable");
  }

  if (capability.mode === "custom-command") {
    const child = spawn("bash", ["-lc", process.env.PANEL_RESTART_CMD], {
      detached: true,
      stdio: "ignore"
    });
    child.unref();
    return capability;
  }

  if (capability.mode === "pm2") {
    const child = spawn("pm2", ["restart", String(process.env.pm_id)], {
      detached: true,
      stdio: "ignore"
    });
    child.unref();
    return capability;
  }

  throw new Error("Unsupported restart mode");
}

function attachTerminal(sessionId, socket) {
  const record = terminals.get(sessionId);
  if (!record) {
    throw new Error("Terminal session not found");
  }

  const user = socket.request.session.user;
  if (!user || record.ownerId !== user.id) {
    throw new Error("Forbidden");
  }

  detachSocket(socket);
  record.sockets.add(socket.id);
  return record;
}

function detachSocket(socket) {
  for (const record of terminals.values()) {
    record.sockets.delete(socket.id);
  }
}

function getCpuTimes() {
  return os.cpus().reduce(
    (accumulator, cpu) => {
      accumulator.idle += cpu.times.idle;
      accumulator.total += Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
      return accumulator;
    },
    { idle: 0, total: 0 }
  );
}

function takeCpuSnapshot() {
  return { at: Date.now(), ...getCpuTimes() };
}

function calculateCpuUsage(previous, current) {
  const idleDelta = current.idle - previous.idle;
  const totalDelta = current.total - previous.total;

  if (totalDelta <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(100, (1 - idleDelta / totalDelta) * 100));
}

function readDiskSnapshot() {
  try {
    const text = fs.readFileSync("/proc/diskstats", "utf8");
    const totals = text
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts.length >= 14)
      .filter((parts) => !parts[2].startsWith("loop") && !parts[2].startsWith("ram"))
      .reduce(
        (accumulator, parts) => {
          accumulator.readSectors += Number(parts[5] || 0);
          accumulator.writeSectors += Number(parts[9] || 0);
          return accumulator;
        },
        { readSectors: 0, writeSectors: 0 }
      );

    return { at: Date.now(), ...totals };
  } catch {
    return { at: Date.now(), readSectors: 0, writeSectors: 0 };
  }
}

function calculateDiskIo(previous, current) {
  const seconds = Math.max((current.at - previous.at) / 1000, 1);
  const readBytes = (current.readSectors - previous.readSectors) * 512;
  const writeBytes = (current.writeSectors - previous.writeSectors) * 512;
  return {
    readBytesPerSec: Math.max(0, readBytes / seconds),
    writeBytesPerSec: Math.max(0, writeBytes / seconds)
  };
}

function bytesToMiB(value) {
  return value / 1024 / 1024;
}

function collectNetworkInfo() {
  const interfaces = os.networkInterfaces();
  const ipv4 = [];
  const ipv6 = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      if (entry.internal) {
        continue;
      }
      if (entry.family === "IPv4") {
        ipv4.push({ interface: name, address: entry.address });
      }
      if (entry.family === "IPv6") {
        ipv6.push({ interface: name, address: entry.address });
      }
    }
  }

  const listeningPorts = readListeningPorts();

  return { ipv4, ipv6, listeningPorts };
}

function listServices() {
  const systemctl = spawnSync(
    "systemctl",
    ["list-units", "--type=service", "--all", "--no-pager", "--no-legend"],
    { encoding: "utf8" }
  );

  if (systemctl.status !== 0) {
    return [];
  }

  return systemctl.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => line.trim().split(/\s+/))
    .map((parts) => {
      if (parts.length < 4) {
        return null;
      }

      return {
        name: parts[0],
        load: parts[1],
        active: parts[2],
        sub: parts[3],
        description: parts.slice(4).join(" ")
      };
    })
    .filter(Boolean)
    .slice(0, 80);
}

function runServiceAction(req, serviceName, action, sudoPassword = "") {
  const allowedActions = new Set(["start", "stop", "restart"]);
  if (!allowedActions.has(action)) {
    throw new Error("Unsupported service action");
  }

  if (process.getuid?.() === 0) {
    const result = spawnSync("systemctl", [action, serviceName], { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error((result.stderr || result.stdout || "Service action failed").trim());
    }
    return;
  }

  const result = runPrivilegedCommand(req, "systemctl", [action, serviceName], sudoPassword);

  if (!result.ok) {
    throw new Error((result.stderr || result.stdout || "Service action failed").trim());
  }
}

function listFiles(relativePath = "") {
  const targetPath = pathWithinWorkspace(relativePath);
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });

  return entries
    .map((entry) => {
      const absolutePath = path.join(targetPath, entry.name);
      const stats = fs.statSync(absolutePath);
      return {
        name: entry.name,
        path: path.relative(os.homedir(), absolutePath),
        type: entry.isDirectory() ? "directory" : "file",
        size: stats.size,
        mtimeMs: stats.mtimeMs
      };
    })
    .sort((left, right) => {
      if (left.type !== right.type) {
        return left.type === "directory" ? -1 : 1;
      }
      return left.name.localeCompare(right.name);
    });
}

function createDirectory(relativePath) {
  const targetPath = pathWithinWorkspace(relativePath);
  fs.mkdirSync(targetPath, { recursive: true });
}

function writeUploadedFile(relativeDir, fileName, contentBase64) {
  const directoryPath = pathWithinWorkspace(relativeDir || "");
  const sanitizedName = path.basename(String(fileName || "").trim());

  if (!sanitizedName) {
    throw new Error("File name is required");
  }

  const targetPath = path.join(directoryPath, sanitizedName);
  const buffer = Buffer.from(String(contentBase64 || ""), "base64");
  fs.writeFileSync(targetPath, buffer);
}

function readFileContent(relativePath) {
  const targetPath = pathWithinWorkspace(relativePath);
  const stats = fs.statSync(targetPath);
  if (!stats.isFile()) {
    throw new Error("Path is not a file");
  }

  return fs.readFileSync(targetPath, "utf8");
}

function writeFileContent(relativePath, content) {
  const targetPath = pathWithinWorkspace(relativePath);
  fs.writeFileSync(targetPath, content, "utf8");
}

function readAuditLog(limit = 150) {
  if (!fs.existsSync(auditLogPath)) {
    return [];
  }

  return fs
    .readFileSync(auditLogPath, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .slice(-limit)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .reverse();
}

function readLogs(type, service) {
  if (type === "audit") {
    return readAuditLog();
  }

  if (type === "service" && service) {
    const result = spawnSync(
      "journalctl",
      ["-u", service, "-n", "120", "--no-pager", "--output", "short-iso"],
      { encoding: "utf8" }
    );

    if (result.status !== 0) {
      return [];
    }

    return result.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line, index) => ({ id: index, line }));
  }

  return [];
}

function listBackups() {
  return fs
    .readdirSync(backupDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".tar.gz"))
    .map((entry) => {
      const absolutePath = path.join(backupDir, entry.name);
      const stats = fs.statSync(absolutePath);
      return {
        name: entry.name,
        size: stats.size,
        createdAt: stats.mtimeMs
      };
    })
    .sort((left, right) => right.createdAt - left.createdAt);
}

function readCommandHistory(limit = 120) {
  const historyPath = path.join(os.homedir(), ".bash_history");
  if (!fs.existsSync(historyPath)) {
    return [];
  }

  return fs
    .readFileSync(historyPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .slice(-limit)
    .reverse();
}

function chmodPath(relativePath, mode) {
  const targetPath = pathWithinWorkspace(relativePath);
  fs.chmodSync(targetPath, mode);
}

function archivePath(relativePath, mode) {
  const targetPath = pathWithinWorkspace(relativePath);
  const parent = path.dirname(targetPath);
  const base = path.basename(targetPath);

  if (mode === "zip") {
    const output = `${targetPath}.zip`;
    const result = safeRun("zip", ["-r", output, base], { cwd: parent });
    if (!result.ok) {
      throw new Error((result.stderr || result.stdout || "Zip failed").trim());
    }
    return output;
  }

  if (mode === "unzip") {
    const result = safeRun("unzip", ["-o", base], { cwd: parent });
    if (!result.ok) {
      throw new Error((result.stderr || result.stdout || "Unzip failed").trim());
    }
    return targetPath;
  }

  throw new Error("Unsupported archive mode");
}

function detectDatabaseTools() {
  const candidates = [
    { name: "PostgreSQL", check: ["psql", "--version"] },
    { name: "MySQL", check: ["mysql", "--version"] },
    { name: "MariaDB", check: ["mariadb", "--version"] },
    { name: "SQLite", check: ["sqlite3", "--version"] },
    { name: "Redis CLI", check: ["redis-cli", "--version"] }
  ];

  return candidates.map((item) => {
    const result = safeRun(item.check[0], item.check.slice(1));
    return {
      name: item.name,
      available: result.ok,
      detail: (result.stdout || result.stderr || result.error || "").trim(),
      warning: result.ok ? "" : `${item.name} tooling is not installed`
    };
  });
}

function detectDeploymentFiles() {
  const roots = [workspaceRoot, os.homedir()];
  const matches = [];
  let searchAvailable = false;

  for (const root of roots) {
    const result = safeRun("find", [
      root,
      "-maxdepth",
      "2",
      "-type",
      "f",
      "(",
      "-name",
      ".env",
      "-o",
      "-name",
      ".env*",
      ")",
      "-print"
    ]);

    if (!result.ok) {
      continue;
    }

    searchAvailable = true;

    result.stdout
      .split("\n")
      .filter(Boolean)
      .forEach((item) => matches.push(item));
  }

  return {
    available: searchAvailable,
    warning: searchAvailable ? "" : "find is not installed, so env file discovery is unavailable",
    envFiles: Array.from(new Set(matches)).slice(0, 20)
  };
}

function getFirewallStatus() {
  const result = probeCommand("ufw", ["status"], "ufw is not installed, so firewall status is unavailable");
  return {
    available: result.available,
    warning: result.warning,
    detail: result.available ? result.detail : "Firewall tooling unavailable"
  };
}

function getReverseProxyStatus() {
  const result = safeRun("nginx", ["-t"]);
  return {
    available: result.ok,
    warning: result.ok ? "" : "nginx is not installed or its configuration could not be validated",
    detail: result.ok
      ? "nginx configuration OK"
      : (result.stderr || result.stdout || result.error || "Reverse proxy status unavailable").trim()
  };
}

function getCertificateStatus() {
  const result = safeRun("certbot", ["certificates"]);
  return {
    available: result.ok,
    warning: result.ok ? "" : "certbot is not installed, so certificate inventory is unavailable",
    certificates: result.ok
      ? result.stdout.trim().split("\n").filter(Boolean).slice(0, 24)
      : []
  };
}

function getLoginHistory() {
  const result = safeRun("last", ["-n", "15"]);
  return {
    available: result.ok,
    warning: result.ok ? "" : "last is not installed, so login history is unavailable",
    entries: result.ok ? result.stdout.trim().split("\n").filter(Boolean) : []
  };
}

function getSshKeys() {
  const sshDir = path.join(os.homedir(), ".ssh");
  if (!fs.existsSync(sshDir)) {
    return [];
  }

  return fs
    .readdirSync(sshDir)
    .filter((file) => file.endsWith(".pub"))
    .map((file) => ({ name: file, path: path.join(sshDir, file) }));
}

function getCronJobs() {
  const result = safeRun("crontab", ["-l"]);
  const stderr = (result.stderr || result.error || "").trim();
  const noCrontab = /no crontab for/i.test(stderr);
  return {
    available: result.ok || noCrontab,
    warning: result.ok || noCrontab ? "" : "crontab is not installed, so automation editing is unavailable",
    jobs: result.ok ? result.stdout.split("\n").filter(Boolean) : []
  };
}

function setCronJobs(lines) {
  const tmpPath = path.join(dataDir, "cron.tmp");
  fs.writeFileSync(tmpPath, `${lines.join("\n")}\n`);
  const result = safeRun("crontab", [tmpPath]);
  fs.unlinkSync(tmpPath);
  if (!result.ok) {
    throw new Error((result.stderr || result.stdout || "Unable to update crontab").trim());
  }
}

function getDockerOverview() {
  const dockerBinary = findCommandBinary("docker");
  const containers = safeRun("docker", ["ps", "--format", "{{.Names}}|{{.Status}}|{{.Image}}"]);
  const images = safeRun("docker", ["images", "--format", "{{.Repository}}:{{.Tag}}|{{.Size}}"]);
  const volumes = safeRun("docker", ["volume", "ls", "--format", "{{.Name}}"]);
  const networks = safeRun("docker", ["network", "ls", "--format", "{{.Name}}"]);
  const available = dockerBinary.found;
  const usable = containers.ok || images.ok || volumes.ok || networks.ok;

  return {
    available,
    warning: !available
      ? "docker is not installed on this host"
      : usable
        ? ""
        : "docker is installed but not accessible for this user/session",
    containers: containers.ok ? containers.stdout.trim().split("\n").filter(Boolean) : [],
    images: images.ok ? images.stdout.trim().split("\n").filter(Boolean) : [],
    volumes: volumes.ok ? volumes.stdout.trim().split("\n").filter(Boolean) : [],
    networks: networks.ok ? networks.stdout.trim().split("\n").filter(Boolean) : []
  };
}

function getUpdateOverview() {
  const apt = safeRun("apt", ["list", "--upgradable"]);
  return {
    available: apt.ok,
    warning: apt.ok ? "" : "apt is not installed, so package update visibility is unavailable",
    osUpdates: apt.ok ? apt.stdout.trim().split("\n").filter(Boolean).slice(1, 50) : [],
    panelUpdate: fs.existsSync(path.join(workspaceRoot, ".git"))
      ? "git-backed workspace detected"
      : "panel self-update unavailable in this workspace",
    rollbackSupport: listBackups().length > 0
  };
}

function buildOverviewPayload() {
  const metrics = collectMetrics();
  const services = listServices();
  const panelState = readPanelState();

  return {
    metrics,
    uptimeSeconds: os.uptime(),
    uptimeHuman: `${Math.floor(os.uptime() / 3600)}h ${Math.floor((os.uptime() % 3600) / 60)}m`,
    onlineServices: services.filter((service) => service.active === "active").length,
    totalServices: services.length,
    quickStatus:
      metrics.cpuPercent > panelState.alerts.cpuThreshold ||
      metrics.memoryPercent > panelState.alerts.memoryThreshold
        ? "warning"
        : "healthy",
    recentAlerts: readAuditLog(20)
  };
}

function restoreBackup(fileName) {
  const targetPath = path.join(backupDir, path.basename(fileName));

  if (!fs.existsSync(targetPath)) {
    throw new Error("Backup not found");
  }

  const result = spawnSync("tar", ["-xzf", targetPath, "-C", workspaceRoot], {
    cwd: workspaceRoot,
    encoding: "utf8"
  });

  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "Restore failed").trim());
  }
}

function createBackup(label = "") {
  const safeLabel = String(label || "manual")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 32);
  const fileName = `${new Date().toISOString().replace(/[:.]/g, "-")}-${safeLabel}.tar.gz`;
  const outputPath = path.join(backupDir, fileName);

  const result = spawnSync(
    "tar",
    [
      "-czf",
      outputPath,
      "--exclude=./node_modules",
      "--exclude=./backups",
      "--exclude=./data",
      "."
    ],
    { cwd: workspaceRoot, encoding: "utf8" }
  );

  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || "Backup creation failed").trim());
  }

  return fileName;
}

function readListeningPorts() {
  const ssResult = spawnSync("ss", ["-ltnupH"], { encoding: "utf8" });
  const lines =
    ssResult.status === 0
      ? ssResult.stdout.trim().split("\n").filter(Boolean)
      : [];

  return lines
    .map((line) => line.trim().split(/\s+/))
    .map((parts) => {
      if (parts.length < 5) {
        return null;
      }

      const protocol = (parts[0] || "").toLowerCase();
      const local = parts[4] || "";
      const processInfo = parts.slice(6).join(" ");
      const localMatch = local.match(/^(.*):(\d+|\*)$/);

      if (!localMatch) {
        return null;
      }

      return {
        protocol,
        address: localMatch[1].replace(/^\[|\]$/g, "") || "*",
        port: localMatch[2],
        process: processInfo || "unknown"
      };
    })
    .filter(Boolean)
    .sort((left, right) => Number(left.port) - Number(right.port))
    .slice(0, 40);
}

function collectMetrics() {
  const cpuSnapshot = takeCpuSnapshot();
  const diskSnapshot = readDiskSnapshot();
  const cpuPercent = calculateCpuUsage(lastCpuSnapshot, cpuSnapshot);
  const diskIo = calculateDiskIo(lastDiskSnapshot, diskSnapshot);
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  const usedMemory = totalMemory - freeMemory;

  lastCpuSnapshot = cpuSnapshot;
  lastDiskSnapshot = diskSnapshot;

  return {
    at: Date.now(),
    cpuPercent: Number(cpuPercent.toFixed(2)),
    memoryPercent: Number(((usedMemory / totalMemory) * 100).toFixed(2)),
    memoryUsedMiB: Number(bytesToMiB(usedMemory).toFixed(2)),
    memoryTotalMiB: Number(bytesToMiB(totalMemory).toFixed(2)),
    diskReadMiBPerSec: Number(bytesToMiB(diskIo.readBytesPerSec).toFixed(2)),
    diskWriteMiBPerSec: Number(bytesToMiB(diskIo.writeBytesPerSec).toFixed(2)),
    loadAverage: os.loadavg().map((value) => Number(value.toFixed(2)))
  };
}

function listProcesses(scopeUser, options = {}) {
  const { hideRoot = false } = options;
  const hostUser = scopeUser || os.userInfo().username;
  const result = spawnSync(
    "ps",
    ["-u", hostUser, "-o", "pid=,ppid=,user=,%cpu=,%mem=,etime=,comm=,args="],
    { encoding: "utf8" }
  );

  if (result.status !== 0) {
    return [];
  }

  return result.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => line.trim())
    .map((line) => {
      const match = line.match(/^(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/);
      if (!match) {
        return null;
      }

      return {
        pid: Number(match[1]),
        ppid: Number(match[2]),
        user: match[3],
        cpu: Number(match[4]),
        mem: Number(match[5]),
        elapsed: match[6],
        command: match[7],
        args: match[8]
      };
    })
    .filter(Boolean)
    .filter((processInfo) => !(hideRoot && processInfo.user === "root"))
    .sort((left, right) => {
      const leftTerminalScore = /(tmux|bash|zsh|sh|screen|node|ssh)/i.test(
        `${left.command} ${left.args}`
      )
        ? 1
        : 0;
      const rightTerminalScore = /(tmux|bash|zsh|sh|screen|node|ssh)/i.test(
        `${right.command} ${right.args}`
      )
        ? 1
        : 0;

      if (leftTerminalScore !== rightTerminalScore) {
        return rightTerminalScore - leftTerminalScore;
      }

      return right.cpu - left.cpu;
    })
    .slice(0, 250);
}

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    res.status(400).json({ error: "Username and password are required" });
    return;
  }

  const matchesUsername = username === authUsername;
  const matchesPassword = matchesUsername ? await passwordMatches(password) : false;

  if (!matchesUsername || !matchesPassword) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  req.session.user = {
    id: username,
    username
  };

  req.session.save((error) => {
    if (error) {
      res.status(500).json({ error: "Unable to start session" });
      return;
    }

    appendAuditEvent({ actor: username, action: "auth:login" });
    res.json({ ok: true, user: req.session.user });
  });
});

app.post("/api/logout", requireAuth, (req, res) => {
  appendAuditEvent({ actor: req.session.user.username, action: "auth:logout" });
  req.session.destroy(() => {
    res.clearCookie("mentux.sid");
    res.json({ ok: true });
  });
});

app.get("/api/session", (req, res) => {
  if (!req.session?.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  res.json({ user: req.session.user, tmuxAvailable });
});

app.get("/api/terminals", requireAuth, (req, res) => {
  const inMemory = Array.from(terminals.values())
    .filter((record) => record.ownerId === req.session.user.id)
    .map(serializeTerminal);
  const persistent = listTmuxSessionsForUser(req.session.user);

  const merged = new Map();
  for (const item of persistent) {
    merged.set(item.id, item);
  }
  for (const item of inMemory) {
    merged.set(item.id, item);
  }

  res.json({ terminals: Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt) });
});

app.post("/api/terminals", requireAuth, (req, res) => {
  try {
    const terminal = createTerminal(req.session.user);
    res.status(201).json({ terminal });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/terminals/root", requireAuth, (req, res) => {
  const { sudoPassword } = req.body || {};

  try {
    ensureSudoAccess(req, sudoPassword);
    const terminal = createTerminal(req.session.user, {
      privilege: "root",
      sudoPassword,
      skipSudoValidation: true
    });
    res.status(201).json({ terminal });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/tmux/sessions", requireAuth, (req, res) => {
  res.json({ sessions: listVisibleTmuxSessions(req.session.user) });
});

app.post("/api/terminals/tmux", requireAuth, (req, res) => {
  const sessionName = String(req.body?.sessionName || "").trim();
  if (!sessionName) {
    res.status(400).json({ error: "tmux session name is required" });
    return;
  }

  try {
    const terminal = createTerminal(req.session.user, {
      attachTmuxSessionName: sessionName
    });
    res.status(201).json({ terminal });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/metrics", requireAuth, (req, res) => {
  res.json({ metrics: collectMetrics() });
});

app.get("/api/services", requireAuth, (req, res) => {
  res.json({ services: listServices() });
});

app.get("/api/system/bootstrap", requireAuth, (req, res) => {
  res.json(getBootstrapStatus());
});

app.get("/api/system/restart", requireAuth, (req, res) => {
  res.json(getRestartCapability());
});

app.post("/api/system/bootstrap", requireAuth, (req, res) => {
  const { sudoPassword } = req.body || {};
  const status = getBootstrapStatus();

  if (!status.available) {
    res.status(400).json({ error: status.warning || "Automatic bootstrap is unavailable" });
    return;
  }

  if (!status.missingPackages.length) {
    res.json({ ok: true, installed: [], message: "All bootstrap packages are already installed" });
    return;
  }

  try {
    const aptEnv = { DEBIAN_FRONTEND: "noninteractive" };
    const update = runPrivilegedCommand(req, "apt-get", ["update"], sudoPassword, { env: aptEnv });
    if (!update.ok) {
      throw new Error((update.stderr || update.stdout || "apt-get update failed").trim());
    }

    const install = runPrivilegedCommand(
      req,
      "apt-get",
      ["install", "-y", "-o", "Dpkg::Use-Pty=0", ...status.missingPackages],
      sudoPassword,
      { env: aptEnv }
    );
    if (!install.ok) {
      throw new Error((install.stderr || install.stdout || "apt-get install failed").trim());
    }

    appendAuditEvent({
      actor: req.session.user.username,
      action: "system:bootstrap",
      target: status.missingPackages.join(",")
    });

    res.json({
      ok: true,
      installed: status.missingPackages,
      message: `Installed ${status.missingPackages.length} package(s)`,
      output: `${update.stdout}\n${update.stderr}\n${install.stdout}\n${install.stderr}`.trim()
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/system/restart", requireAuth, (req, res) => {
  try {
    const capability = getRestartCapability();
    if (!capability.available) {
      throw new Error(capability.warning || "Panel restart is unavailable");
    }
    appendAuditEvent({
      actor: req.session.user.username,
      action: "system:restart",
      target: capability.mode
    });

    res.json({
      ok: true,
      mode: capability.mode,
      message: "Panel restart requested"
    });

    setTimeout(() => {
      try {
        requestPanelRestart();
      } catch {
        // Restart request already returned to the client.
      }
    }, 150);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/services/:name/action", requireAuth, (req, res) => {
  const { action, sudoPassword } = req.body || {};

  try {
    runServiceAction(req, req.params.name, action, sudoPassword);
    appendAuditEvent({
      actor: req.session.user.username,
      action: `service:${action}`,
      target: req.params.name
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/processes", requireAuth, (req, res) => {
  const scopeUser = os.userInfo().username;
  const hideRoot = req.query.hideRoot !== "false";
  res.json({ processes: listProcesses(scopeUser, { hideRoot }), scopeUser, hideRoot });
});

app.get("/api/network", requireAuth, (req, res) => {
  res.json(collectNetworkInfo());
});

app.get("/api/files", requireAuth, (req, res) => {
  const relativePath = req.query.path || "";

  try {
    const absolutePath = pathWithinWorkspace(relativePath);
    res.json({
      root: os.homedir(),
      path: path.relative(os.homedir(), absolutePath),
      entries: listFiles(relativePath)
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/files/folder", requireAuth, (req, res) => {
  const { path: relativePath } = req.body || {};

  try {
    createDirectory(relativePath || "");
    appendAuditEvent({
      actor: req.session.user.username,
      action: "file:mkdir",
      target: relativePath
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/files/upload", requireAuth, (req, res) => {
  const { path: relativePath, name, contentBase64 } = req.body || {};

  try {
    writeUploadedFile(relativePath, name, contentBase64);
    appendAuditEvent({
      actor: req.session.user.username,
      action: "file:upload",
      target: path.join(relativePath || "", name || "")
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/files/chmod", requireAuth, (req, res) => {
  const { path: relativePath, mode } = req.body || {};

  try {
    chmodPath(relativePath, mode);
    appendAuditEvent({
      actor: req.session.user.username,
      action: "file:chmod",
      target: relativePath
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/files/archive", requireAuth, (req, res) => {
  const { path: relativePath, mode } = req.body || {};

  try {
    const output = archivePath(relativePath, mode);
    appendAuditEvent({
      actor: req.session.user.username,
      action: `file:${mode}`,
      target: relativePath
    });
    res.json({ ok: true, output: path.relative(os.homedir(), output) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/files/content", requireAuth, (req, res) => {
  try {
    res.json({ content: readFileContent(req.query.path || "") });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/files/download", requireAuth, (req, res) => {
  try {
    const targetPath = pathWithinWorkspace(req.query.path || "");
    res.download(targetPath);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/files/content", requireAuth, (req, res) => {
  const { path: relativePath, content } = req.body || {};

  try {
    writeFileContent(relativePath, String(content ?? ""));
    appendAuditEvent({
      actor: req.session.user.username,
      action: "file:write",
      target: relativePath
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/logs", requireAuth, (req, res) => {
  const type = req.query.type || "audit";
  const service = req.query.service || "";

  res.json({ entries: readLogs(type, service) });
});

app.get("/api/users", requireAuth, (req, res) => {
  const panelState = readPanelState();
  res.json({
    users: panelState.users.map((user) => ({
      ...user,
      hostUser: os.userInfo().username
    })),
    recentActivity: readAuditLog(20)
  });
});

app.post("/api/users", requireAuth, (req, res) => {
  const { username, role, totpEnabled } = req.body || {};
  if (!username || !role) {
    res.status(400).json({ error: "Username and role are required" });
    return;
  }

  const panelState = readPanelState();
  const existingIndex = panelState.users.findIndex((user) => user.username === username);
  const nextUser = { username, role, totpEnabled: Boolean(totpEnabled) };

  if (existingIndex >= 0) {
    panelState.users[existingIndex] = nextUser;
  } else {
    panelState.users.push(nextUser);
  }

  writePanelState(panelState);
  appendAuditEvent({
    actor: req.session.user.username,
    action: "user:upsert",
    target: username
  });
  res.json({ ok: true });
});

app.get("/api/backups", requireAuth, (req, res) => {
  res.json({ backups: listBackups() });
});

app.post("/api/backups", requireAuth, (req, res) => {
  try {
    const fileName = createBackup(req.body?.label);
    appendAuditEvent({
      actor: req.session.user.username,
      action: "backup:create",
      target: fileName
    });
    res.status(201).json({ ok: true, fileName });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/backups/:name/download", requireAuth, (req, res) => {
  const fileName = path.basename(req.params.name);
  const targetPath = path.join(backupDir, fileName);

  if (!fs.existsSync(targetPath)) {
    res.status(404).json({ error: "Backup not found" });
    return;
  }

  res.download(targetPath);
});

app.post("/api/backups/:name/restore", requireAuth, (req, res) => {
  try {
    restoreBackup(req.params.name);
    appendAuditEvent({
      actor: req.session.user.username,
      action: "backup:restore",
      target: req.params.name
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/overview", requireAuth, (req, res) => {
  res.json(buildOverviewPayload());
});

app.get("/api/history", requireAuth, (req, res) => {
  res.json({ commands: readCommandHistory() });
});

app.get("/api/deployment", requireAuth, (req, res) => {
  const envScan = detectDeploymentFiles();
  const tooling = [
    { name: "Node.js", ...probeCommand("node", ["--version"], "node is not installed") },
    { name: "npm", ...probeCommand("npm", ["--version"], "npm is not installed") },
    { name: "git", ...probeCommand("git", ["--version"], "git is not installed") },
    { name: "docker", ...probeCommand("docker", ["--version"], "docker is not installed") },
    { name: "docker compose", ...probeCommand("docker", ["compose", "version"], "docker compose is not installed") },
    { name: "pm2", ...probeCommand("pm2", ["--version"], "pm2 is not installed") }
  ];
  const unavailable = tooling.filter((item) => !item.available).map((item) => item.name);

  res.json({
    templates: ["node-app", "nginx-site", "docker-compose", "postgres-service"],
    envFiles: envScan.envFiles,
    tooling,
    available: envScan.available || tooling.some((item) => item.available),
    warning: unavailable.length
      ? `Some deployment tooling is unavailable: ${unavailable.join(", ")}`
      : envScan.warning
  });
});

app.get("/api/databases", requireAuth, (req, res) => {
  const tools = detectDatabaseTools();
  res.json({
    tools,
    available: tools.some((tool) => tool.available),
    warning: tools.some((tool) => tool.available)
      ? ""
      : "No supported database CLI tooling is installed on this host"
  });
});

app.get("/api/monitoring", requireAuth, (req, res) => {
  res.json({
    settings: readPanelState().alerts,
    overview: buildOverviewPayload(),
    timeline: readAuditLog(50)
  });
});

app.post("/api/monitoring", requireAuth, (req, res) => {
  const panelState = readPanelState();
  panelState.alerts = {
    ...panelState.alerts,
    ...(req.body || {})
  };
  writePanelState(panelState);
  appendAuditEvent({
    actor: req.session.user.username,
    action: "monitoring:update"
  });
  res.json({ ok: true });
});

app.get("/api/security", requireAuth, (req, res) => {
  const panelState = readPanelState();
  const loginHistory = getLoginHistory();
  const firewall = getFirewallStatus();
  const reverseProxy = getReverseProxyStatus();
  const certificates = getCertificateStatus();
  res.json({
    settings: panelState.security,
    sshKeys: getSshKeys(),
    loginHistory: loginHistory.entries,
    firewall,
    reverseProxy,
    certificates,
    capabilities: {
      loginHistory: loginHistory.available,
      firewall: firewall.available,
      reverseProxy: reverseProxy.available,
      certificates: certificates.available
    },
    warning: [loginHistory.warning, firewall.warning, reverseProxy.warning, certificates.warning]
      .filter(Boolean)
      .join(" "),
    sessions: [
      {
        username: req.session.user.username,
        active: true,
        terminals: Array.from(terminals.values()).filter((record) => record.ownerId === req.session.user.id).length
      }
    ]
  });
});

app.post("/api/security", requireAuth, (req, res) => {
  const panelState = readPanelState();
  panelState.security = {
    ...panelState.security,
    ...(req.body || {})
  };
  writePanelState(panelState);
  appendAuditEvent({
    actor: req.session.user.username,
    action: "security:update"
  });
  res.json({ ok: true });
});

app.get("/api/automation", requireAuth, (req, res) => {
  const cron = getCronJobs();
  res.json({
    cronJobs: cron.jobs,
    available: cron.available,
    warning: cron.warning
  });
});

app.post("/api/automation/cron", requireAuth, (req, res) => {
  try {
    setCronJobs(Array.isArray(req.body?.lines) ? req.body.lines : []);
    appendAuditEvent({
      actor: req.session.user.username,
      action: "automation:cron:update"
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/containers", requireAuth, (req, res) => {
  res.json(getDockerOverview());
});

app.get("/api/updates", requireAuth, (req, res) => {
  res.json(getUpdateOverview());
});

app.get("/api/panel-state", requireAuth, (req, res) => {
  res.json(readPanelState());
});

app.post("/api/panel-state/api-token", requireAuth, (req, res) => {
  const panelState = readPanelState();
  const token = crypto.randomBytes(24).toString("hex");
  panelState.api.tokens.push({
    token,
    createdAt: Date.now(),
    label: req.body?.label || "manual"
  });
  writePanelState(panelState);
  appendAuditEvent({
    actor: req.session.user.username,
    action: "api:token:create"
  });
  res.json({ token, tokens: panelState.api.tokens });
});

app.get("/healthz", (req, res) => {
  res.json({
    ok: true,
    uptime: os.uptime(),
    timestamp: Date.now()
  });
});

app.post("/api/processes/:pid/kill", requireAuth, (req, res) => {
  const pid = Number(req.params.pid);
  if (!Number.isInteger(pid) || pid <= 1) {
    res.status(400).json({ error: "Invalid pid" });
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

io.use((socket, next) => {
  const user = socket.request.session?.user;
  if (!user) {
    next(new Error("Unauthorized"));
    return;
  }

  next();
});

io.on("connection", (socket) => {
  socket.emit("session:ready", { user: socket.request.session.user, tmuxAvailable });

  socket.on("terminal:create", () => {
    try {
      const terminal = createTerminal(socket.request.session.user);
      socket.emit("terminal:created", { terminal });
      io.to(socket.id).emit("terminal:list", {
        terminals: listTmuxSessionsForUser(socket.request.session.user)
      });
    } catch (error) {
      socket.emit("terminal:error", { message: error.message });
    }
  });

  socket.on("terminal:attach", ({ sessionId }) => {
    try {
      let record = terminals.get(sessionId);
      if (!record && tmuxAvailable) {
        createTerminal(socket.request.session.user, { existingId: sessionId });
        record = terminals.get(sessionId);
      }

      if (!record) {
        throw new Error("Session not found");
      }

      record = attachTerminal(sessionId, socket);
      socket.emit("terminal:attached", { sessionId });
      // tmux-backed sessions already repaint their own screen on attach.
      // Replaying buffered output for them can re-trigger terminal capability
      // probes and leak device-attribute responses into the prompt.
      if (!record.persistent && record.outputBuffer) {
        socket.emit("terminal:data", { sessionId, data: record.outputBuffer });
      }
    } catch (error) {
      socket.emit("terminal:error", { message: error.message });
    }
  });

  socket.on("terminal:input", ({ sessionId, data }) => {
    const record = terminals.get(sessionId);
    if (!record || record.ownerId !== socket.request.session.user.id) {
      socket.emit("terminal:error", { message: "Forbidden" });
      return;
    }

    record.pty.write(data);
  });

  socket.on("terminal:resize", ({ sessionId, cols, rows }) => {
    const record = terminals.get(sessionId);
    if (!record || record.ownerId !== socket.request.session.user.id) {
      return;
    }

    try {
      record.pty.resize(cols, rows);
    } catch {
      // Ignore transient resize errors from PTY detach races.
    }
  });

  socket.on("disconnect", () => {
    detachSocket(socket);
  });
});

setInterval(() => {
  const metrics = collectMetrics();
  io.emit("metrics:update", metrics);

  if (metrics.cpuPercent > 90 && Date.now() - lastCpuAlertAt > 30000) {
    lastCpuAlertAt = Date.now();
    io.emit("alert", {
      level: "warning",
      message: `CPU usage is ${metrics.cpuPercent}%`
    });
  }
}, 2000);

server.listen(port, () => {
  console.log(`Mentux Panel listening on http://localhost:${port}`);
});
