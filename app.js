const { readFileSync } = require("node:fs");
const path = require("node:path");

const release = readFileSync(path.join(__dirname, "current-release"), "utf8").trim();
if (!/^release-[0-9a-f]{12}-[a-zA-Z0-9]+$/.test(release)) {
  throw new Error("Invalid cPanel release name");
}

// Passenger takes over the first HTTP listener in this process.
process.env.HOSTNAME = "127.0.0.1";
require(path.join(__dirname, "releases", release, "server.js"));
