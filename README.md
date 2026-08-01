# create-scaffold

Start a new project from a known-good template. Pick a stack, get a working project.

```bash
npm create @boydatsmartshore/scaffold my-app
# or
npx @boydatsmartshore/create-scaffold my-app
```

```
Select a stack:

  1) React + NestJS
     Vite/React + NestJS API, Yarn workspaces, Turborepo, Docker
  2) Nuxt + Storyblok
     Nuxt 4 + Storyblok CMS, Tailwind 4, Yarn 4, Docker

Stack [1]:
```

Then:

```bash
cd my-app
yarn install && yarn dev
```

Open http://localhost:3000. Every stack's landing page is a status indicator, so the dot
tells you whether the thing it depends on answered.

## Stacks

| id | Stack | npm scope | Template |
|---|---|---|---|
| `react-nest` | React + NestJS | yes | [boyd999/starter-react-nest](https://github.com/boyd999/starter-react-nest) |
| `nuxt-storyblok` | Nuxt + Storyblok | no | [boyd999/starter-nuxt-storyblok](https://github.com/boyd999/starter-nuxt-storyblok) |

Skip the prompt with `--stack <id>`, or see them with `--list`.

`nuxt-storyblok` is a single package with no workspaces, so there's no npm scope in it and
`--scope` does nothing — the CLI warns rather than silently ignoring the flag. Its landing
page starts **amber**: copy `.env.example` to `.env` and add a Storyblok delivery token to
turn it green.

## What it does

1. Clones the stack's template at `--ref` (default `main`) and strips its git history
2. Renames the stack's placeholders across every text file, including `yarn.lock`:
   `@acme` → `@<scope>` (only for stacks that have a scope) and `acme` → `<project-name>`
3. `git init` + a single "Initial commit"
4. Prints what to run next

It deliberately does **not** install dependencies — that's slow and fails for reasons
unrelated to scaffolding.

## Options

| Flag | Default | Notes |
|---|---|---|
| `--stack <id>` | prompt | skip the stack prompt |
| `--list` | — | list available stacks and exit |
| `--scope <name>` | the project name | npm scope, without the `@`. Only used by stacks that have one — see `--list` |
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

`--template` on its own falls back to the **first** stack's tokens and outro, which is
rarely what you want once there's more than one stack. Pass `--stack` alongside it; the CLI
prints which stack it picked either way.

## Notes

**On `react-nest`, the first `yarn install` re-sorts `yarn.lock`.** Renaming the workspace
packages changes where their entries sort alphabetically, so a freshly generated project
fails `yarn install --immutable` until you've run a plain `yarn install` once. Verified
harmless: every `version` and `resolution` line is byte-identical, it's purely a reordering,
and `--immutable` passes from then on. Worth knowing if CI runs against the very first commit.

This does **not** affect `nuxt-storyblok` — one workspace entry can't be re-sorted relative
to anything, and `--immutable` passes on a fresh scaffold (verified).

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
  tokenScope: "@acme",   // optional — omit for a template with no npm scope
  tokenName: "acme",     // whatever bare placeholder that template uses
  outro: "Then open {url} — …",   // {url} is substituted
}
```

Tokens are per-stack, so a new template doesn't have to adopt `@acme`/`acme`. Nothing else
changes — the prompt, `--list`, `--stack` validation, the rename and the closing message all
read from the registry.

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
