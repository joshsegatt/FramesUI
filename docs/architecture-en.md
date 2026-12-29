# How FramesUI is put together

A short map for someone opening the code for the first time. The full notes, with the reason behind each choice, are in [`architecture.md`](architecture.md), in Portuguese.

## Three programs

1. **The main process** (`src/main.mjs` and `src/engine/`): Electron in Node. It installs and starts the engine, reads and writes files, keeps the history and decides what each request to the engine looks like.
2. **The interface** (`src/renderer/`): React, built with Vite. It has no access to the disk or to the engine.
3. **The engine**: [Frames Engine](https://github.com/joshsegatt/frames-engine), a fork of ComfyUI in Python. It loads the models and makes the pictures. It lives in the person's data folder, not in this repository, and only listens on `127.0.0.1`.

The path of one request, from a click to a picture:

```
button (src/renderer/*.tsx)
  -> window.api.edit(...)              src/preload.cjs, the only bridge
  -> action 'frames:edit'              src/main.mjs, or a src/engine/*host.mjs
  -> the graph for the engine          src/engine/edit.mjs, plain functions with tests
  -> HTTP and WebSocket                src/engine/client.mjs
  -> the engine makes the file
  -> history, then back to the screen  src/engine/history.mjs, frames://output/<file>
```

**Actions.** Whatever the app can do is an action with a name, an input format and a risk (`src/engine/actions.mjs`). The window, outside agents (MCP), the command line and the built-in Agent all call the same actions. An action that outside agents must not use is marked `ui: true`.

## Where things are

| Looking for | Open |
| --- | --- |
| The page around everything: tabs, state, results | `src/renderer/App.tsx` |
| The top bar and the queue | `src/renderer/TopBar.tsx`, `queue.ts` |
| The panels on the left of Edit, Video and ready workflows | `src/renderer/Panels.tsx` |
| Settings, history, models, batch, sound | `Settings.tsx`, `Gallery.tsx`, `Models.tsx`, `Batch.tsx`, `Sound.tsx` |
| The node editor | `src/renderer/flow/` (`FlowEditor.tsx` is the screen, `graph.mjs` the conversion) |
| The Studio (films) | `Studio.tsx` and `Director.tsx`, with `src/engine/director.mjs` |
| The Agent | `AgentChat.tsx`, with `src/engine/agent.mjs` |
| Image and video requests | `src/engine/image.mjs`, `video.mjs` |
| Installing and starting the engine | `src/engine/install.mjs`, `run.mjs` |
| Outside agents and the command line | `src/mcp/`, `src/cli/` |
| Text on the screen | `tr('English text')` in the code, translated in `src/locales/*.json` |

Names without a folder are in `src/renderer/`.

## An example: a new button in Edit

- **A drawing tool** next to the brush and the lasso: `src/renderer/Editor.tsx`.
- **An option in the panel on the left**: `EditPanel` in `src/renderer/Panels.tsx`. Its state lives in `App.tsx`.
- **Something new for the engine to do**: the graph in `src/engine/edit.mjs`, and the action `frames:edit` in `src/engine/toolhost.mjs`.
- **A new action**: define it with `action(...)`, or `createAction(...)` when it makes a picture and has to wait in the queue. Then add one line to `src/preload.cjs` and its type to `src/renderer/frames.d.ts`.

Then: the text in the seven files of `src/locales`, the page in `site/guide/edit.md`, and a screenshot in the pull request.

## Where new code goes

- **Logic that can be tested without a screen** (a calculation, a graph, reading an answer): a plain module in `src/engine/` with its test in `test/`.
- **A new area with its own actions**: a `src/engine/<area>host.mjs` that receives what it needs from `main.mjs`. `trashhost.mjs` is a small one to copy from. `main.mjs` is being split, so please do not make it grow.
- **A new part of the screen**: its own file in `src/renderer/`. `App.tsx` is being split too.
- **A change to a node**: in the Frames Engine repository.

A file outside `src/engine`, `src/mcp`, `src/cli` and `src/locales` that the main process imports also goes in `build.files` of `package.json`, or the installed app does not open.

## The tests

| Command | What it covers | Needs a graphics card |
| --- | --- | --- |
| `npm test` | The plain modules, the translations, the style files, what goes in the package | No |
| `npm run typecheck` | Types; the `.mjs` files have them in comments (`// @ts-check`) | No |
| `npm run verify:smoke` | The real app with a stand-in engine, every page, one picture | No |
| `npm run verify:<area>` | One area in the real app, in a separate data folder | Most of them |
| `npm run eval:<area>` | How good the answers or the pictures are, against a goal | Yes |

GitHub runs the first three, the build and the `verify:` proofs that need no card on every pull request. The maintainer runs the rest.

Before touching something that looks odd, search for it in [`pitfalls.md`](pitfalls.md) (in Portuguese): it may be there for a reason.
