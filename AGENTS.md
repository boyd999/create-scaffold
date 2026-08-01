# AGENTS.md

Conventions for working on `@boydatsmartshore/create-scaffold`. Read before changing anything.

## What this is

A dependency-free CLI that clones a template repo, renames its placeholder tokens to the new
project's identity, and initialises fresh git history. One file: `bin/cli.js`.

```bash
node bin/cli.js my-app --template ../starter-react-nest
```

## Hard constraints

**Zero dependencies. Keep it that way.** Node 22 covers everything used here — `util.parseArgs` for
arguments, `node:readline/promises` for the prompt, `node:fs` for the copy and rewrite. A tool run
through `npx` pays install cost on every invocation; adding a prompt library or `chalk` would make
it measurably slower for no real gain.

**No build step.** Plain ESM JavaScript, published and run as-is. Do not introduce TypeScript, a
bundler, or a `prepare` script.

**Exactly one entry in `bin`.** npm's rule is that a package with a single `bin` entry runs that
command when invoked as `npx <package>`. Add a second and `npx @boydatsmartshore/create-scaffold`
stops resolving.

## Adding a stack

This is the main extension point. Append an object to `STACKS` in `bin/cli.js`:

```js
{
  id: "next-fastify",           // --stack value; kebab-case
  label: "Next.js + Fastify",   // shown in the prompt
  hint: "one line describing what you get",
  template: "owner/repo",       // or a full git URL
  ref: "main",                  // branch or tag
  tokenScope: "@acme",          // OPTIONAL — the scope placeholder THAT template uses
  tokenName: "acme",            // the bare-name placeholder
  outro: "Then open {url} — …", // closing line; {url} → the bolded localhost URL
}
```

Nothing else changes. The prompt, `--list`, `--stack` validation, the rename and the closing
message all read from the registry.

**Tokens are per-stack on purpose.** A new template does not have to adopt `@acme`/`acme` — it
declares whatever placeholders it actually uses. Pick tokens that are greppable and won't collide
with real content.

**`tokenScope` is optional.** A single-package template has no npm scope to rename; omit the field
and the CLI skips that replacement entirely, warns if the user passed `--scope` anyway, and drops the
`@scope /` half of the "Renamed …" line. `nuxt-storyblok` is the worked example.

**Give every stack an `outro`.** Without one the run ends on the bare `docker compose up` block,
which reads as truncated. It's also the only place a stack can say something stack-specific — the
Nuxt one explains that an amber dot is the correct fresh-clone state, which otherwise looks broken.

**Check `SKIP` when adding a stack.** It's the ignore list for both the local-directory copy and the
rename walk. Build output that a new stack produces (`.nuxt`, `.output`, `.turbo`, `dist`…) must be
in there, or scaffolding from a local path drags the previous project's artifacts into the new one.

## The one thing that must not break

The rename applies **scope first, then bare name**:

```js
const scoped = stack.tokenScope ? before.replaceAll(stack.tokenScope, `@${scope}`) : before;
const after = scoped.replaceAll(stack.tokenName, name);
```

Reversed, `@acme/shared` becomes `@<name>/shared` and the `--scope` flag is silently ignored — the
output looks plausible and is wrong. Always use literal `replaceAll` on strings, never a regex: a
scope or project name containing regex metacharacters would otherwise corrupt the output.

## Prompt behaviour

Resolution order in `resolveStack()`:

1. `--stack <id>` → use it, fail on unknown id
2. `--template <src>` → skip the prompt (explicit template means "I know what I want"), falling back
   to the **first** stack for tokens and outro. With more than one stack that's a trap — testing a
   Nuxt template against React+Nest's tokens renames almost nothing and still looks successful — so
   the CLI now prints which stack it picked. Pass `--stack` alongside `--template`.
3. **stdin is not a TTY** → auto-select the first stack. Without this the CLI hangs forever in CI
4. otherwise → prompt

The `rl.question()` call is wrapped in try/catch because Ctrl+C and Ctrl+D reject with an
`AbortError`, which otherwise dumps a raw Node stack trace at the user.

## Testing changes

Always test against a local template first — it's faster and doesn't depend on a push:

```bash
node bin/cli.js test-app --stack react-nest --template ../starter-react-nest --skip-git
```

Pass `--stack` explicitly — `--template` alone silently uses the first stack's tokens.

Checklist that has already caught real bugs:

- **Non-TTY doesn't hang**: `node bin/cli.js x < /dev/null` completes and reports the auto-selected
  stack. `timeout` isn't available on macOS — background the process and poll instead.
- **The prompt renders and accepts input**: `{ printf '2\n'; sleep 8; } | script -q /dev/null node bin/cli.js x`
  — `script` allocates a pty so `isTTY` is true. The `sleep` keeps stdin open long enough for
  readline to consume the line. Note that passing `--template` here would *skip* the prompt and
  silently test nothing. Answer with a number past 1 so you're testing selection, not the default.
- **Replacement order**: scaffold `react-nest` with `--scope other` and confirm `@other/api` alongside
  a root package name that is still the project name.
- **Scopeless stacks**: scaffold `nuxt-storyblok` with `--scope whatever` — it must warn, and the
  root package name must still become the project name.
- **No leftover tokens**: `grep -ri acme <generated>` returns nothing, `yarn.lock` included.
- **No build output copied**: after scaffolding from a local path, `.nuxt`, `.output`, `dist`,
  `.turbo` and `node_modules` must all be absent from the generated project.
- **Every stack's generated project actually runs.** Both, not just the one you changed:
  - `react-nest`: `yarn install && yarn build && yarn typecheck`, then `curl localhost:3001/health`
  - `nuxt-storyblok`: `yarn install && yarn build && yarn typecheck`, then `yarn dev` and confirm
    `curl localhost:3000` returns the **amber** "No access token configured" state — that's the
    correct fresh-clone output, not a failure

## Publishing

```bash
npm version patch
git push --follow-tags
npm publish          # --otp=<code> if 2FA is on for writes
```

Versions are immutable — never reuse one. `publishConfig.access: "public"` is required because
scoped packages default to private.

Template changes do **not** need a republish: the CLI clones each stack's `ref` at runtime, so
pushing to a template repo reaches users immediately. Only changes to this CLI need publishing.

## Intentionally absent

Do not add these unless asked: interactive prompts beyond stack selection, running `yarn install`
after scaffolding, a remote stack manifest, telemetry, update checks.
