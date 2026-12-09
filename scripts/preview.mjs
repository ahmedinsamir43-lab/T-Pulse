#!/usr/bin/env node
/**
 * Startet den Produktions-Build so, dass ihn auch andere Geräte im selben Netz erreichen,
 * z. B. ein Handy für die App unter /mobil. Aufruf: npm run preview
 *
 * Der Entwicklungsserver (npm run dev) eignet sich dafür nicht: Next.js liefert seine
 * Entwicklungsressourcen nur an den eigenen Rechner aus.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(root, ".next", "standalone");
const server = join(standalone, "server.js");

if (!existsSync(server)) {
  console.error("Kein Build gefunden. Bitte zuerst 'npm run build' ausführen.");
  process.exit(1);
}

// Der Standalone-Server liefert statische Dateien nur aus seinem eigenen Verzeichnis aus
for (const [from, to] of [
  [join(root, ".next", "static"), join(standalone, ".next", "static")],
  [join(root, "public"), join(standalone, "public")],
]) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

const port = process.env.PORT ?? "3000";
const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((item) => item && item.family === "IPv4" && !item.internal)
  .map((item) => item.address);

console.log(`Leitstelle:  http://localhost:${port}`);
for (const address of addresses) console.log(`Handy-App:   http://${address}:${port}/mobil`);
if (addresses.length === 0) console.log("Keine Netzwerkadresse gefunden; nur lokal erreichbar.");

const child = spawn(process.execPath, [server], {
  cwd: standalone,
  stdio: "inherit",
  env: { ...process.env, PORT: port, HOSTNAME: "0.0.0.0" },
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
