/**
 * server.js
 * Web calculator with EJS templating and session-based authentication.
 * Dependencies: express, ejs, express-session, winston
 */

const express  = require("express");
const session  = require("express-session");
const path     = require("path");
const winston  = require("winston");
const ld       = require("@launchdarkly/node-server-sdk");
const { add, addError, subtract, multiply, divide } = require("./calculator");

// ── Logger ────────────────────────────────────────────────────────────────────
const logger = winston.createLogger({
  level: "info",
  format: winston.format.combine(
    winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    winston.format.printf(({ timestamp, level, message }) =>
      `[${timestamp}] ${level.toUpperCase()}: ${message}`
    )
  ),
  transports: [new winston.transports.Console()],
});

// ── Users ─────────────────────────────────────────────────────────────────────
const USERS = {
  admin:    "admin",
  freeuser: "freeuser",
  paiduser: "paiduser",
};

// ── App ───────────────────────────────────────────────────────────────────────
const app  = express();
const PORT = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const LD_FLAG_KEY = "pro-mode";
const LD_FREE_TIER_FLAG_KEY = "freeTeir";

app.use(session({
  secret:            process.env.SESSION_SECRET || "calc-dev-secret",
  resave:            false,
  saveUninitialized: false,
  cookie:            { httpOnly: true, sameSite: "lax" },
}));


// ── Auth middleware ───────────────────────────────────────────────────────────
function requireLogin(req, res, next) {
  if (req.session && req.session.user) return next();
  res.redirect("/login");
}

// ── Login routes (public) ─────────────────────────────────────────────────────
app.get("/login", (req, res) => {
  if (req.session.user) return res.redirect("/");
  res.render("login", {
    appName: "CALC",
    year:    new Date().getFullYear(),
    error:   null,
  });
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;
  if (USERS[username] && USERS[username] === password) {
    req.session.user = username;
    logger.info(`[${username}] Logged in`);
    return res.redirect("/");
  }
  logger.warn(`Failed login attempt for username: "${username}"`);
  res.render("login", {
    appName: "CALC",
    year:    new Date().getFullYear(),
    error:   "Invalid username or password.",
  });
});

// ── Logout route (public) ─────────────────────────────────────────────────────
app.get("/logout", (req, res) => {
  const user = req.session.user || "unknown";
  req.session.destroy(() => {
    logger.info(`[${user}] Logged out`);
    res.redirect("/login");
  });
});

// ── Protected routes ──────────────────────────────────────────────────────────
app.get("/", requireLogin, (req, res) => {
  logger.info(`[${req.session.user}] Loaded calculator UI`);
  res.render("index", {
    ldClientId: process.env.LD_CLIENT_SIDE_ID, // Loaded from an environment variable
    user:    req.session.user,
    appName: "CALC",
    year:    new Date().getFullYear(),
  });
});

// ── LaunchDarkly ─────────────────────────────────────────────────────────────
async function initLaunchDarkly() {
  const sdkKey = String(process.env.LAUNCHDARKLY_SDK_KEY || "").trim();
  if (!sdkKey) {
    logger.warn("LaunchDarkly disabled: LAUNCHDARKLY_SDK_KEY is not set");
    return null;
  }

  const client = ld.init(sdkKey);
  try {
    await client.waitForInitialization({ timeout: 10_000 });
    logger.info("LaunchDarkly client initialized");
    return client;
  } catch (err) {
    logger.error(`LaunchDarkly init failed: ${err.message}`);
    try { await client.close(); } catch (_) {}
    return null;
  }
}

function ldContextFor(req) {
  logger.info("LaunchDarkly username: " + req.session.user);
  const user = req.session.user || "anonymous";
  return { kind: "user", key: user, name: user };
}


app.get("/health", requireLogin, (req, res) => {
  res.json({ status: "ok", user: req.session.user });
});

// ── Helper ────────────────────────────────────────────────────────────────────
function parseOperands(req, res) {
  const a = parseFloat(req.query.a ?? req.body?.a);
  const b = parseFloat(req.query.b ?? req.body?.b);
  if (isNaN(a) || isNaN(b)) {
    res.status(400).json({ error: "Both 'a' and 'b' must be valid numbers." });
    return null;
  }
  return { a, b };
}

// ── API routes ────────────────────────────────────────────────────────────────
app.get("/api/whoami", (req, res) => {
  res.json({ user: req.session.user });
});

app.get("/api/features", async (req, res) => {
  const ldClient = req.app.locals.ldClient;
  if (!ldClient) {
    return res.json({
      user: req.session.user,
      flags: { [LD_FLAG_KEY]: false, [LD_FREE_TIER_FLAG_KEY]: false },
      note: "LaunchDarkly not connected (missing/invalid LAUNCHDARKLY_SDK_KEY)",
    });
  }

  try {
    const [proMode, freeTeir] = await Promise.all([
      ldClient.variation(LD_FLAG_KEY, ldContextFor(req), false),
      ldClient.variation(LD_FREE_TIER_FLAG_KEY, ldContextFor(req), false),
    ]);
    res.json({
      user: req.session.user,
      flags: { [LD_FLAG_KEY]: proMode, [LD_FREE_TIER_FLAG_KEY]: freeTeir },
    });
  } catch (err) {
    logger.error(`[${req.session.user}] LaunchDarkly variation error: ${err.message}`);
    res.status(500).json({ error: "LaunchDarkly evaluation failed" });
  }
});

async function requireAllOperands(req, res) {
  const ldClient = req.app.locals.ldClient;
  if (!ldClient) {
    return res.status(403).json({ error: "This operation is not available on the free tier." });
  }

  try {
    const enabled = await ldClient.variation(LD_FREE_TIER_FLAG_KEY, ldContextFor(req), false);
    if (!enabled) {
      return res.status(403).json({ error: "This operation is not available on the free tier." });
    }
    return null;
  } catch (err) {
    logger.error(`[${req.session.user}] LaunchDarkly variation error: ${err.message}`);
    return res.status(503).json({ error: "Feature flag evaluation unavailable" });
  }
}

app.get("/api/add", requireLogin, async (req, res) => {
  const ops = parseOperands(req, res); if (!ops) return;
  const ldClient = req.app.locals.ldClient;
  const functionName = await ldClient.variation("addFunction", ldContextFor(req), "add");
  const result = eval(`${functionName}(${ops.a}, ${ops.b})`);
  logger.info(`[${req.session.user}] ADD ${ops.a} + ${ops.b} = ${result}`);
  res.json({ operation: "add", a: ops.a, b: ops.b, result });
});

app.get("/api/subtract", requireLogin, async (req, res) => {
  if ( await requireAllOperands(req, res)) return;
  const ops = parseOperands(req, res); if (!ops) return;
  const result = subtract(ops.a, ops.b);
  logger.info(`[${req.session.user}] SUBTRACT ${ops.a} - ${ops.b} = ${result}`);
  res.json({ operation: "subtract", a: ops.a, b: ops.b, result });
});

app.get("/api/multiply", requireLogin, async (req, res) => {
  if ( await requireAllOperands(req, res)) return;
  const ops = parseOperands(req, res); if (!ops) return;
  const result = multiply(ops.a, ops.b);
  logger.info(`[${req.session.user}] MULTIPLY ${ops.a} * ${ops.b} = ${result}`);
  res.json({ operation: "multiply", a: ops.a, b: ops.b, result });
});

app.get("/api/divide", requireLogin, async (req, res) => {
  if ( await requireAllOperands(req, res)) return;
  const ops = parseOperands(req, res); if (!ops) return;
  try {
    const result = divide(ops.a, ops.b);
    logger.info(`[${req.session.user}] DIVIDE ${ops.a} / ${ops.b} = ${result}`);
    res.json({ operation: "divide", a: ops.a, b: ops.b, result });
  } catch (err) {
    logger.error(`[${req.session.user}] DIVIDE error: ${err.message}`);
    res.status(400).json({ error: err.message });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
async function start() {
  app.locals.ldClient = await initLaunchDarkly();

  const server = app.listen(PORT, () => {
    logger.info(`Calculator App listening on http://localhost:${PORT}`);
    logger.info("Users: admin / freeuser / paiduser");
    logger.info(`Feature flag endpoint: http://localhost:${PORT}/api/features`);
  });

  const shutdown = async () => {
    server.close();
    try { await app.locals.ldClient?.close(); } catch (_) {}
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
