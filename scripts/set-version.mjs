// Sets the app version everywhere it is written, so a release is a single command.
//
//   node scripts/set-version.mjs 4.1.0
//   node scripts/set-version.mjs 4.1.0 "New overlays and fixes"
//
// Updates package.json, package-lock.json, src-tauri/Cargo.toml, src-tauri/Cargo.lock,
// src-tauri/tauri.conf.json and the appVersion block in FalconsEsportsOverlaysData/launch.json.
// The data repo is its own git repository, so its change still needs committing there.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [version, notes] = process.argv.slice(2);

if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error('Usage: node scripts/set-version.mjs <major.minor.patch> ["update message"]');
  process.exit(1);
}

// Older app versions read `version` and `subVersion` instead of `semver`
const [major, minor] = version.split(".").map(Number);

function replaceOnce(text, pattern, replacement, label) {
  if (!pattern.test(text)) throw new Error(`Could not find ${label}`);
  return text.replace(pattern, replacement);
}

function setJsonVersion(text) {
  const json = JSON.parse(text);
  json.version = version;
  if (json.packages?.[""]) json.packages[""].version = version;
  return JSON.stringify(json, null, 2) + "\n";
}

function setDataLaunchVersion(text) {
  // Only the link's label is replaced when notes are given, so the release URL stays intact
  const message = notes
    ? `<a style='color: black;' href='https://github.com/MADMAN-Modding/FalconsEsportsOverlays/releases/tag/v${version}' target='_blank'>${JSON.stringify(notes).slice(1, -1)}</a>`
    : null;

  return replaceOnce(
    text,
    /"appVersion"\s*:\s*\{[^}]*\}/,
    (block) =>
      block
        .replace(/("version"\s*:\s*)\d+/, (_, key) => key + major)
        .replace(/("subVersion"\s*:\s*)\d+/, (_, key) => key + minor)
        .replace(/("semver"\s*:\s*)"[^"]*"/, (_, key) => `${key}"${version}"`)
        .replace(/"updateMessage"\s*:\s*"[^"]*"/, (match) => {
          if (message) return `"updateMessage" : "${message}"`;
          return match.replace(/(releases\/tag\/v)[\d.]+/, (_, prefix) => prefix + version);
        }),
    "appVersion block",
  );
}

const targets = [
  ["package.json", setJsonVersion],
  ["package-lock.json", setJsonVersion],
  ["src-tauri/tauri.conf.json", setJsonVersion],
  [
    "src-tauri/Cargo.toml",
    (text) => replaceOnce(text, /^version = "[^"]*"/m, `version = "${version}"`, "package version"),
  ],
  [
    "src-tauri/Cargo.lock",
    (text) =>
      replaceOnce(
        text,
        /(name = "falcons_esports_overlays_controller"\nversion = )"[^"]*"/,
        (_, prefix) => `${prefix}"${version}"`,
        "lock file entry",
      ),
  ],
  ["FalconsEsportsOverlaysData/launch.json", setDataLaunchVersion],
];

// Everything is computed before any file is written, so a failure leaves the repo untouched
const updates = targets.map(([path, change]) => {
  const file = resolve(root, path);
  const before = readFileSync(file, "utf8");
  return { path, file, before, after: change(before) };
});

for (const { path, file, before, after } of updates) {
  if (after === before) {
    console.log(`unchanged  ${path}`);
    continue;
  }
  writeFileSync(file, after);
  console.log(`updated    ${path}`);
}

console.log(`\nVersion set to ${version}. Commit FalconsEsportsOverlaysData/launch.json in its own repo.`);
