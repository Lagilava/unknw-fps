// The game's own room server: finds the two players for each other, and hands out logins for the relay next to it (coturn).
// The game itself never runs here. Caddy stands in front of it and does the https.
import express from "express";
import { ExpressPeerServer } from "peer";
import { createHmac } from "node:crypto";

const { SECRET = "", HOST = "localhost", TURN = HOST + ":3478", PORT = "9000", PROXIED = "1" } = process.env;
const ORIGINS = (process.env.ORIGINS || "").split(/[\s,]+/).filter(Boolean);
const HOURS = 6;            // How long a login works. A game that is running keeps its link after that.
const ASKS_A_MINUTE = 30;
if (SECRET.length < 16) { console.error("SECRET is missing: run setup.sh"); process.exit(1); }

const app = express(), asked = new Map();
app.disable("x-powered-by");
if (PROXIED === "1") app.set("trust proxy", 1);
setInterval(() => asked.clear(), 60_000).unref();

app.get("/health", (_, res) => res.type("text").send("ok"));

// The name is the second it runs out, the password is signed with the secret coturn also knows. Nothing to look up, nothing to steal for long.
app.get("/relay", (req, res) => {
  const from = req.get("origin") || "";
  if (!ORIGINS.includes(from)) return res.status(403).end();
  res.set({ "access-control-allow-origin": from, vary: "origin", "cache-control": "no-store" });
  const count = (asked.get(req.ip) || 0) + 1;
  asked.set(req.ip, count);
  if (count > ASKS_A_MINUTE) return res.status(429).end();
  const username = Math.floor(Date.now() / 1000 + HOURS * 3600) + ":player";
  const credential = createHmac("sha1", SECRET).update(username).digest("base64");
  res.json({
    iceServers: [{ urls: [`stun:${TURN}`, `turn:${TURN}?transport=udp`, `turn:${TURN}?transport=tcp`], username, credential }],
    broker: true, // "the rooms are here too"
  });
});

const server = app.listen(Number(PORT), () => console.log("rooms on " + PORT));
app.use("/peerjs", ExpressPeerServer(server, { path: "/", proxied: PROXIED === "1", allow_discovery: false, concurrent_limit: 2000 }));
for (const sign of ["SIGTERM", "SIGINT"]) process.on(sign, () => process.exit(0));
