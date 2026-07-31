# create-react-nest-scaffold

Generates a new **React + NestJS + TypeScript** monorepo from the
[starter template](https://github.com/boydatsmartshore/starter-react-nest).

```bash
npx @boydatsmartshore/create-react-nest-scaffold my-app
cd my-app
yarn install && yarn dev
```

Open http://localhost:3000 — a green dot means the API answered.

Because the package name starts with `create-`, the npm shorthand works too:

```bash
npm create @boydatsmartshore/react-nest-scaffold my-app
```

## What it does

1. Clones the template at `--ref` (default `main`) and strips its git history
2. Renames `@acme` → `@<scope>` and `acme` → `<project-name>` across every text file,
   including `yarn.lock`
3. `git init` + a single "Initial commit"
4. Prints what to run next

It deliberately does **not** install dependencies — that's slow and fails for reasons
unrelated to scaffolding.

## Options

| Flag | Default | Notes |
|---|---|---|
| `--scope <name>` | the project name | npm scope, without the `@` |
| `--template <src>` | `boydatsmartshore/starter-react-nest` | `owner/repo`, a git URL, or a **local path** |
| `--ref <ref>` | `main` | branch or tag |
| `--skip-git` | off | skip init/commit (`--no-git` also accepted) |

```bash
# different scope from the project name
npx @boydatsmartshore/create-react-nest-scaffold clientproj --scope boydatsmartshore
#   → root project "clientproj", packages "@boydatsmartshore/api" etc.

# test template changes before pushing them
npx @boydatsmartshore/create-react-nest-scaffold my-app --template ../starter-react-nest

# pin a known-good template version
npx @boydatsmartshore/create-react-nest-scaffold my-app --ref v1.0.0
```

## Notes

**The first `yarn install` re-sorts `yarn.lock`.** Renaming the workspace packages changes
where their entries sort alphabetically, so a freshly generated project fails
`yarn install --immutable` until you've run a plain `yarn install` once. Verified harmless:
every `version` and `resolution` line is byte-identical, it's purely a reordering, and
`--immutable` passes from then on. Worth knowing if CI runs against the very first commit.

**`main` is production.** The CLI clones the template's `main` by default, so a broken commit
there breaks scaffolding immediately. Use `--ref` to pin a tag, or change `DEFAULT_REF` in
`bin/cli.js` once the template stabilises.

**Docker names are derived from the project name**, so generated projects never collide:
`my-app-dev` image, `my-app_node_modules` volumes, `my-app` compose project.

## Development

No dependencies and no build step — Node 22's `util.parseArgs` covers argument handling, so
`bin/cli.js` runs directly.

```bash
node bin/cli.js my-test --template ../starter-react-nest
npm pack                      # inspect the tarball
npx ./boydatsmartshore-create-react-nest-scaffold-0.1.0.tgz my-test
```

Publishing (scoped packages are private by default; `publishConfig.access` handles that):

```bash
npm login
npm whoami        # must match the package scope
npm publish
```

## Requirements

Node >= 22, and `git` unless you pass a local `--template` path.
