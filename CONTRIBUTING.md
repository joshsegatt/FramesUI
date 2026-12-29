# Contributing to FramesUI

Thank you for helping. You do not need a graphics card, and you do not need to write code.

## Ways to help

- **Tell us how it ran on your card.** Two minutes, with the [card form](https://github.com/joshsegatt/FramesUI/issues/new?template=tested-on-my-card.yml).
- **Report a problem** with the [bug form](https://github.com/joshsegatt/FramesUI/issues/new?template=bug.yml). **Copy diagnostics**, in Settings, gathers what we need and leaves out your name and folder.
- **Send a workflow that does not open right** with the [workflow form](https://github.com/joshsegatt/FramesUI/issues/new?template=workflow.yml).
- **Fix a translation.** Each language is one file in [`src/locales`](src/locales). The English text is the key; change only the translation.
- **Improve the guide**, in [`site/guide`](site/guide).
- **Write code.** For anything larger than a small fix, open an issue first, so nobody builds something that will not fit.

## Setting up

You need [Node.js](https://nodejs.org) 26 and Git.

```powershell
npm install
npm start
```

The first start installs the engine in a data folder outside the repository and downloads several GB. The checks below need neither the engine nor a graphics card:

```powershell
npm run typecheck
npm test
npm run build
npm run verify:smoke
```

The last one opens the real app with a stand-in engine, goes through every page and makes one image that is always the same picture. It takes about two minutes and leaves screenshots in `.verify/`.

GitHub runs these four on Windows and Linux for every pull request, together with the `verify*` scripts that need no card (they are listed in `.github/workflows/ci.yml`), and keeps the screenshots for 7 days. The rest of them and the `eval*` ones need the engine, models and a card. **You are not expected to run them:** say in the pull request what you could not test, and the maintainer runs the rest.

## Pull requests

- One subject per pull request, as small as it can be.
- A bug fix comes with a test that fails without it.
- The title is in English: it becomes the line in the release notes.
- A visible change comes with a screenshot.
- New text on the screen is written in English in the code (`tr('Cancel')`) and translated in the seven files of `src/locales`. `npm test` tells you what is missing. If you do not speak a language, say so and we fill it in.
- If a button, a message or a flow changed, its page in `site/guide` changes too.
- No new dependency without talking first.

New here? [`docs/architecture-en.md`](docs/architecture-en.md) shows in two pages how the parts talk and which file to open. The code comments and the full notes, [`docs/architecture.md`](docs/architecture.md), are in Portuguese. Comments in English are welcome.

## Extensions

FramesUI only runs node packs from its reviewed list, each at a fixed commit, because a node pack is code that runs on people's computers. To suggest one, use the [extension form](https://github.com/joshsegatt/FramesUI/issues/new?template=extension.yml). Please do not send a pull request that adds one: the review and the fingerprint are done by the maintainer.

## The engine

Images are made by [Frames Engine](https://github.com/joshsegatt/frames-engine), a fork of ComfyUI in its own repository. A change to a node or to the engine goes there.

## License

FramesUI is [GPL-3.0](LICENSE). By sending a contribution you agree to publish it under the same license, and you confirm that you have the right to do so.
