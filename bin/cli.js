#!/usr/bin/env node
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";

// ---------------------------------------------------------------- config ---

// Adding a stack is appending an entry here — nothing else changes.
// Tokens live per-stack because a template won't necessarily use @acme/acme
// as its placeholders, and `tokenScope` is optional: a single-package template
// has no npm scope to rename.
const STACKS = [
  {
    id: "react-nest",
    label: "React + NestJS",
    hint: "Vite/React + NestJS API, Yarn workspaces, Turborepo, Docker",
    template: "boyd999/starter-react-nest",
    ref: "main",
    tokenScope: "@acme",
    tokenName: "acme",
    outro: "Then open {url} — a green dot means the API answered.",
  },
  {
    id: "nuxt-storyblok",
    label: "Nuxt + Storyblok",
    hint: "Nuxt 4 + Storyblok CMS, Tailwind 4, Yarn 4, Docker",
    template: "boyd999/starter-nuxt-storyblok",
    ref: "main",
    // One package, no workspaces — there is no @scope anywhere in this
    // template, so tokenScope is deliberately absent.
    tokenName: "acme",
    outro:
      "Then open {url}. An amber dot is correct on a fresh clone —\n" +
      "copy .env.example to .env and add your Storyblok delivery token.",
  },
];

// Build output, per stack. Copying these from a local template would drag a
// previous project's artifacts into the new one.
const SKIP = new Set([
  "node_modules",
  ".git",
  "dist",
  ".turbo",
  ".nuxt",
  ".output",
  ".nitro",
  ".data",
  ".cache",
]);

const PKG_NAME = /^[a-z0-9][a-z0-9._-]*$/;

// ----------------------------------------------------------------- utils ---

const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;

function fail(message, hint) {
  console.error(`\n\x1b[31m✖\x1b[0m ${message}`);
  if (hint) console.error(`  ${dim(hint)}`);
  console.error("");
  process.exit(1);
}

function warn(message) {
  console.warn(`\x1b[33m!\x1b[0m ${message}`);
}

function run(cmd, args, cwd) {
  return spawnSync(cmd, args, { cwd, stdio: "pipe", encoding: "utf8" });
}

function hasGit() {
  return run("git", ["--version"]).status === 0;
}

function stackList() {
  return STACKS.map((s) => s.id).join(", ");
}

function usage() {
  return `
${bold("create-scaffold")} — start a new project from a known-good template

  ${bold("npx @boydatsmartshore/create-scaffold")} <project-name> [options]
  ${bold("npm create @boydatsmartshore/scaffold")} <project-name>

Options
  --stack <id>       Skip the prompt. Available: ${stackList()}
  --list             List available stacks and exit.
  --scope <name>     npm scope, without the @. Defaults to <project-name>.
                     Only used by stacks that have one — see --list.
  --template <src>   owner/repo, a git URL, or a local path. Overrides the stack's template.
  --ref <ref>        Branch or tag to clone. Overrides the stack's ref.
  --skip-git         Don't run git init / initial commit. (--no-git also works.)
  -h, --help         Show this.

Examples
  npx @boydatsmartshore/create-scaffold my-app
  npx @boydatsmartshore/create-scaffold my-app --stack react-nest
  npx @boydatsmartshore/create-scaffold my-site --stack nuxt-storyblok
  npx @boydatsmartshore/create-scaffold my-app --scope acme-corp
  npx @boydatsmartshore/create-scaffold my-app --template ../starter-react-nest
`;
}

function listStacks() {
  let out = `\nAvailable stacks\n\n`;
  for (const s of STACKS) {
    const scoped = s.tokenScope ? "uses --scope" : "no npm scope — --scope ignored";
    out += `  ${bold(s.id)}  ${s.label}\n     ${dim(s.hint)}\n     ${dim(`${s.template} @ ${s.ref} · ${scoped}`)}\n\n`;
  }
  return out;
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
      stack: { type: "string" },
      list: { type: "boolean", default: false },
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

if (values.list) {
  console.log(listStacks());
  process.exit(0);
}

if (values.help || positionals.length === 0) {
  console.log(usage());
  process.exit(values.help ? 0 : 1);
}

const name = positionals[0];
const scope = values.scope ?? name;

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

// ----------------------------------------------------------------- stack ---

async function promptStack() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  console.log("\nSelect a stack:\n");
  STACKS.forEach((s, i) => {
    console.log(`  ${bold(String(i + 1))}) ${s.label}`);
    console.log(`     ${dim(s.hint)}`);
  });
  console.log("");

  let answer;
  try {
    answer = (await rl.question("Stack [1]: ")).trim();
  } catch {
    // Ctrl+C or Ctrl+D at the prompt. Exit quietly instead of letting an
    // unhandled AbortError dump a Node stack trace at the user.
    console.log("");
    process.exit(130);
  } finally {
    rl.close();
  }

  if (answer === "") return STACKS[0];

  const index = Number(answer);
  if (Number.isInteger(index) && index >= 1 && index <= STACKS.length) return STACKS[index - 1];

  const byId = STACKS.find((s) => s.id === answer);
  if (byId) return byId;

  fail(`"${answer}" is not one of the options.`, `Pick 1-${STACKS.length}, or pass --stack <id>.`);
}

async function resolveStack() {
  if (values.stack) {
    const found = STACKS.find((s) => s.id === values.stack);
    if (!found) fail(`Unknown stack "${values.stack}".`, `Available: ${stackList()}`);
    return found;
  }

  // An explicit --template means "I know what I want" — don't ask. But the
  // rename tokens and the outro still come from a stack, so say which one got
  // picked: testing a Nuxt template against React+Nest's tokens looks like it
  // worked and quietly renames nothing.
  if (values.template) {
    console.log(`${dim("•")} --template without --stack — using "${STACKS[0].id}" tokens`);
    return STACKS[0];
  }

  // Never prompt without a terminal: piped or CI input would hang forever.
  if (!process.stdin.isTTY) {
    console.log(`${dim("•")} No interactive terminal — using stack "${STACKS[0].id}"`);
    return STACKS[0];
  }

  return promptStack();
}

const stack = await resolveStack();
const templateSrc = values.template ?? stack.template;
const ref = values.ref ?? stack.ref;

if (values.scope && !stack.tokenScope) {
  warn(`Stack "${stack.id}" has no npm scope — --scope has no effect here.`);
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
    // A stack without a tokenScope skips straight to the bare name.
    const scoped = stack.tokenScope ? before.replaceAll(stack.tokenScope, `@${scope}`) : before;
    const after = scoped.replaceAll(stack.tokenName, name);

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
  const renamed = stack.tokenScope ? `@${scope} / ${name}` : name;
  console.log(`${dim("•")} Renamed ${renamed} across ${touched} files`);

  if (!values["skip-git"]) initGit();

  const outro = (stack.outro ?? "").replaceAll("{url}", bold("http://localhost:3000"));

  console.log(`
${bold(`Created ${name}`)} at ${target}
${dim(`stack: ${stack.id} — ${stack.label}`)}

  ${bold("cd")} ${name}

  ${dim("# on your machine")}
  yarn install && yarn dev

  ${dim("# or entirely in Docker")}
  docker compose up

${outro}
`);
} catch (error) {
  if (created) rmSync(target, { recursive: true, force: true });
  fail(error.message ?? String(error));
}
