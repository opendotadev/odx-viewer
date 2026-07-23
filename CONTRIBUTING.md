# Contributing to ODX Viewer

Thanks for your interest! Here's how to get started.

## Development setup

```bash
git clone https://github.com/opendotadev/odx-viewer.git
cd odx-viewer
npm install
npm run dev        # dev server on http://localhost:5173
```

## Before submitting a PR

1. **Type-check** — `npx tsc --noEmit` passes with no errors.
2. **Tests** — `npm test` passes.
3. **Build** — `npm run build` produces a working production bundle.
4. **Keep it focused** — one logical change per PR. Bug fixes, features, and refactors should be
   separate PRs.

## Code style

- TypeScript strict mode is on — no `any` escapes, no unused locals.
- No comments unless the *why* is non-obvious.
- UI text goes through `src/i18n.tsx` — add both `zh` and `en` entries.
- New `TreeNode.type` values need a matching `.badge-…` rule in `src/styles.css`.

## Architecture notes

- **`src/lib/odxtools/`** is the ODX parsing library (TypeScript port). It knows nothing about React
  or the UI. Changes here should be about parsing correctness.
- **`src/lib/odx-web/`** is the bridge: `tree-builder.ts` projects the parsed model into `TreeNode`
  DTOs, `codec-service.ts` handles encode/decode. Changes here should be about what the UI *shows*.
- **`src/worker/`** keeps the database off the main thread. The RPC protocol is typed
  (`WorkerRequest` / `WorkerResponse`).
- **`src/components/`** is the React UI. It only touches `TreeNode` and the codec DTOs — never the
  raw odxtools model.

## Reporting issues

Open an issue on [GitHub](https://github.com/opendotadev/odx-viewer/issues). If it involves a
specific ODX/PDX file, describe the structure that triggers the problem — **do not attach real
vehicle diagnostic data**, as it is typically confidential.

## License

By contributing, you agree that your contributions will be licensed under the same
[Apache 2.0 + Commons Clause](LICENSE) license that covers the project.
