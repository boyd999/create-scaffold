# create-scaffold

Start a new project from a known-good template. Pick a stack, get a working monorepo.

```bash
npm create @boydatsmartshore/scaffold my-app
# or
npx @boydatsmartshore/create-scaffold my-app
```

```
Select a stack:

  1) React + NestJS
     Vite/React + NestJS API, Yarn workspaces, Turborepo, Docker

Stack [1]:
```

Then:

```bash
cd my-app
yarn install && yarn dev
```

Open http://localhost:3000 — a green dot means the API answered.

## Stacks

| id | Stack | Template |
|---|---|---|
| `react-nest` | React + NestJS | [boyd999/starter-react-nest](https://github.com/boyd999/starter-react-nest) |

More to come. Skip the prompt with `--stack <id>`, or see them with `--list`.

## What it does

1. Clones the stack's template at `--ref` (default `main`) and strips its git history
2. Renames `@acme` → `@<scope>` and `acme` → `<project-name>` across every text file,
   including `yarn.lock`
3. `git init` + a single "Initial commit"
4. Prints what to run next

It deliberately does **not** install dependencies — that's slow and fails for reasons
unrelated to scaffolding.

## Options

| Flag | Default | Notes |
|---|---|---|
| `--stack <id>` | prompt | skip the stack prompt |
| `--list` | — | list available stacks and exit |
| `--scope <name>` | the project name | npm scope, without the `@` |
| `--template <src>` | the stack's template | `owner/repo`, a git URL, or a **local path** |
| `--ref <ref>` | the stack's ref | branch or tag |
| `--skip-git` | off | skip init/commit (`--no-git` also accepted) |

```bash
# scope differing from the project name
npx @boydatsmartshore/create-scaffold clientproj --scope boydatsmartshore
#   → root project "clientproj", packages "@boydatsmartshore/api" etc.

# test template changes before pushing them
npx @boydatsmartshore/create-scaffold my-app --template ../starter-react-nest

# pin a known-good template version
npx @boydatsmartshore/create-scaffold my-app --ref v1.0.0
```

The prompt is skipped when `--stack` or `--template` is given, and when stdin isn't a
terminal — so CI and piped input pick the first stack rather than hanging.

## Notes

**The first `yarn install` re-sorts `yarn.lock`.** Renaming the workspace packages changes
where their entries sort alphabetically, so a freshly generated project fails
`yarn install --immutable` until you've run a plain `yarn install` once. Verified harmless:
every `version` and `resolution` line is byte-identical, it's purely a reordering, and
`--immutable` passes from then on. Worth knowing if CI runs against the very first commit.

**`main` is production.** The CLI clones each stack's `main` by default, so a broken commit
in a template breaks scaffolding immediately. Use `--ref` to pin a tag, or change the stack's
`ref` in `bin/cli.js` once a template stabilises.

**Docker names derive from the project name**, so generated projects never collide:
`my-app-dev` image, `my-app_node_modules` volumes, `my-app` compose project.

## Adding a stack

Append an entry to `STACKS` in `bin/cli.js`:

```js
{
  id: "next-fastify",
  label: "Next.js + Fastify",
  hint: "…",
  template: "owner/repo",
  ref: "main",
  tokenScope: "@acme",   // whatever placeholders that template uses
  tokenName: "acme",
}
```

Tokens are per-stack, so a new template doesn't have to adopt `@acme`/`acme`.

## Development

No dependencies and no build step — Node 22's `util.parseArgs` and `node:readline/promises`
cover everything, so `bin/cli.js` runs directly.

```bash
node bin/cli.js my-test --template ../starter-react-nest
npm pack --dry-run
```

Publishing (scoped packages are private by default; `publishConfig.access` handles that):

```bash
npm login
npm whoami        # must match the package scope
npm publish       # add --otp=<code> if 2FA is on for writes
```

## Requirements

Node >= 22, and `git` unless you pass a local `--template` path.
