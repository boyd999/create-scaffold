#!/usr/bin/env node
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

// ---------------------------------------------------------------- config ---

// Accepts owner/repo shorthand or any full git URL.
const DEFAULT_TEMPLATE = "boyd999/starter-react-nest";
const DEFAULT_REF = "main";

// The two tokens the template is written around. Order matters when they're
// replaced — see renameTokens().
const TOKEN_SCOPE = "@acme";
const TOKEN_NAME = "acme";

const SKIP = new Set(["node_modules", ".git", "dist", ".turbo"]);

const PKG_NAME = /^[a-z0-9][a-z0-9._-]*$/;

// ----------------------------------------------------------------- utils ---

const bold = (s) => `[1m${s}[0m`;
const dim = (s) => `[2m${s}[0m`;

function fail(message, hint) {
  console.error(`\n[31m✖[0m ${message}`);
  if (hint) console.error(`  ${dim(hint)}`);
  console.error("");
  process.exit(1);
}

function warn(message) {
  console.warn(`[33m![0m ${message}`);
}

function run(cmd, args, cwd) {
  return spawnSync(cmd, args, { cwd, stdio: "pipe", encoding: "utf8" });
}

function hasGit() {
  return run("git", ["--version"]).status === 0;
}

function usage() {
  return `
${bold("create-react-nest-scaffold")} — new React + NestJS monorepo from the starter

  ${bold("npx @boydatsmartshore/create-react-nest-scaffold")} <project-name> [options]

Options
  --scope <name>     npm scope, without the @. Defaults to <project-name>.
  --template <src>   owner/repo, a git URL, or a local path.
                     Default: ${DEFAULT_TEMPLATE}
  --ref <ref>        Branch or tag to clone. Default: ${DEFAULT_REF}
  --skip-git         Don't run git init / initial commit. (--no-git also works.)
  -h, --help         Show this.

Examples
  npx @boydatsmartshore/create-react-nest-scaffold my-app
  npx @boydatsmartshore/create-react-nest-scaffold my-app --scope acme-corp
  npx @boydatsmartshore/create-react-nest-scaffold my-app --template ../starter-react-nest
`;
}

// ------------------------------------------------------------------ args ---

// parseArgs has no --no-<flag> negation, so normalise it to --skip-git.
const argv = process.argv.slice(2).map((a) => (a === "--no-git" ? "--skip-git" : a));

let parsed;
try {
  parsed = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      scope: { type: "string" },
      template: { type: "string" },
      ref: { type: "string" },
      "skip-git": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(error.message, "Run with --help to see the available options.");
}

const { values, positionals } = parsed;

if (values.help || positionals.length === 0) {
  console.log(usage());
  process.exit(values.help ? 0 : 1);
}

const name = positionals[0];
const scope = values.scope ?? name;
const templateSrc = values.template ?? DEFAULT_TEMPLATE;
const ref = values.ref ?? DEFAULT_REF;

if (positionals.length > 1) {
  fail(`Unexpected extra argument: ${positionals[1]}`, "Only one project name is accepted.");
}
if (!PKG_NAME.test(name) || name.length > 214) {
  fail(
    `"${name}" is not a valid package name.`,
    "Use lowercase letters, digits, dots, hyphens or underscores, starting with a letter or digit.",
  );
}
if (!PKG_NAME.test(scope) || scope.length > 214) {
  fail(`"${scope}" is not a valid npm scope.`, "Pass --scope without the leading @.");
}

const target = resolve(process.cwd(), name);
if (existsSync(target)) {
  fail(`${target} already exists.`, "Choose another name, or remove the directory first.");
}

// -------------------------------------------------------------- template ---

function looksLocal(src) {
  if (src.startsWith(".") || src.startsWith("/") || src.startsWith("~")) return true;
  // Bare `owner/repo` could collide with a real directory; prefer the directory.
  try {
    return statSync(resolve(process.cwd(), src)).isDirectory();
  } catch {
    return false;
  }
}

function toGitUrl(src) {
  if (/^(https?:\/\/|git@|ssh:\/\/|git:\/\/)/.test(src)) return src;
  if (/^[\w.-]+\/[\w.-]+$/.test(src)) return `https://github.com/${src}.git`;
  fail(`Can't interpret --template "${src}".`, "Expected owner/repo, a git URL, or a path to a local directory.");
}

function copyLocal(src) {
  const from = resolve(process.cwd(), src.replace(/^~/, process.env.HOME ?? "~"));
  if (!existsSync(from)) fail(`Template directory not found: ${from}`);
  if (!statSync(from).isDirectory()) fail(`Template path is not a directory: ${from}`);

  console.log(`${dim("•")} Copying template from ${from}`);
  cpSync(from, target, {
    recursive: true,
    filter: (s) => !SKIP.has(basename(s)),
  });
}

function cloneRemote(src) {
  if (!hasGit()) fail("git is not on PATH.", "Install git, or pass --template with a local path.");

  const url = toGitUrl(src);
  console.log(`${dim("•")} Cloning ${url} (${ref})`);

  const res = run("git", ["clone", "--depth", "1", "--branch", ref, url, target]);
  if (res.status !== 0) {
    const detail = (res.stderr || "").trim().split("\n").slice(-2).join(" ");
    fail(
      `git clone failed for ${url}`,
      `ref "${ref}" — check the repo exists and is public, or pass --template/--ref. ${detail}`,
    );
  }
  rmSync(join(target, ".git"), { recursive: true, force: true });
}

// ---------------------------------------------------------------- rename ---

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

function isBinary(buf) {
  const limit = Math.min(buf.length, 8000);
  for (let i = 0; i < limit; i++) if (buf[i] === 0) return true;
  return false;
}

function renameTokens() {
  let touched = 0;

  for (const file of walk(target)) {
    const buf = readFileSync(file);
    if (isBinary(buf)) continue;

    const before = buf.toString("utf8");
    // Scope FIRST. Reversed, `@acme/shared` becomes `@<name>/shared` and the
    // --scope flag is silently ignored. replaceAll on a string is a literal
    // replacement, so a scope containing regex metacharacters is safe.
    const after = before.replaceAll(TOKEN_SCOPE, `@${scope}`).replaceAll(TOKEN_NAME, name);

    if (after !== before) {
      writeFileSync(file, after);
      touched++;
    }
  }

  return touched;
}

// ------------------------------------------------------------------- git ---

function initGit() {
  if (!hasGit()) {
    warn("git not found — skipping repository initialisation.");
    return;
  }
  const steps = [
    ["init", "-q"],
    ["add", "-A"],
    ["commit", "-q", "-m", "Initial commit"],
  ];
  for (const args of steps) {
    const res = run("git", args, target);
    if (res.status !== 0) {
      // Most likely no user.name/user.email configured. Not worth discarding
      // a perfectly good scaffold over.
      warn(`git ${args[0]} failed — the project is fine, just not committed yet.`);
      const detail = (res.stderr || "").trim().split("\n")[0];
      if (detail) console.warn(`  ${dim(detail)}`);
      return;
    }
  }
}

// ------------------------------------------------------------------ main ---

let created = false;
try {
  if (looksLocal(templateSrc)) copyLocal(templateSrc);
  else cloneRemote(templateSrc);
  created = true;

  const touched = renameTokens();
  console.log(`${dim("•")} Renamed @${scope} / ${name} across ${touched} files`);

  if (!values["skip-git"]) initGit();

  console.log(`
${bold(`Created ${name}`)} at ${target}

  ${bold("cd")} ${name}

  ${dim("# on your machine")}
  yarn install && yarn dev

  ${dim("# or entirely in Docker")}
  docker compose up

Then open ${bold("http://localhost:3000")} — a green dot means the API answered.
`);
} catch (error) {
  if (created) rmSync(target, { recursive: true, force: true });
  fail(error.message ?? String(error));
}
