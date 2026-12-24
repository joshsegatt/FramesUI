---
description: Frames Engine is the engine FramesUI runs on. What it is, how it relates to ComfyUI, what happens when you update, and how to take part.
---

# Frames Engine

Every image and video in FramesUI is made by **Frames Engine**, the engine that FramesUI installs and starts on your computer. You never open it yourself: the app talks to it, and it only answers to your own computer.

## What it is

Frames Engine is a fork of [ComfyUI](https://github.com/Comfy-Org/ComfyUI), the open-source engine behind many image and video tools. It follows ComfyUI closely, so new models, fixes and speed keep coming in, and adds a small, listed set of its own changes on top:

- **Lighter to install.** It leaves out the ComfyUI web interface and node docs, about 220 MB, because FramesUI has its own interface.
- **Its own nodes.** Save GIF, Layer on Every Frame and Crop by Numbers do inside the engine what FramesUI used to do with several nodes or outside it: the same result, faster and with less memory.
- **The same results.** Before every release, an equality test runs the same requests with the same seeds on ComfyUI and on Frames Engine and checks that they give the same pixels.

Workflows and extensions made for ComfyUI keep working. See [Open a ComfyUI workflow](./comfyui-workflows) and [Extensions](./extensions).

## When you update

New installations start on Frames Engine. If you used FramesUI before version 0.12.0:

1. The first time you open the new version, it still runs on the engine you had, and installs Frames Engine next to it in the background. You can keep generating.
2. The next time you open FramesUI, it runs on Frames Engine. Your history, models and settings stay where they were.
3. If Frames Engine does not start on your computer, FramesUI opens again on your previous engine on its own, and stays on it until a newer version comes out.

Installing next to the previous engine needs about 25 GB free on the drive of the `Frames` folder. With less, FramesUI keeps running on the engine you had and tries again the next time it opens.

The previous engine stays in the `engine` folder for now, in case it is needed. A later version will remove it. See [The data folder](./data#the-data-folder).

## Versions

The engine log starts with the version, such as `Frames Engine version: 1.2.0 (base ComfyUI 0.48.0)`, and **Copy diagnostics** in **Settings** includes it. Each FramesUI version uses one Frames Engine version, and FramesUI updates it for you: the first time you open the new version, it shows **Updating the engine** and the step it is on. Your images, settings and models stay as they are. If the new engine does not start, FramesUI goes back to the previous one by itself.

What changed in each version is in the [releases](https://github.com/joshsegatt/frames-engine/releases), and what comes next is in the [roadmap](https://github.com/joshsegatt/frames-engine/blob/main/ROADMAP.md).

## Take part

Frames Engine is open source, under GPL-3.0, at [joshsegatt/frames-engine](https://github.com/joshsegatt/frames-engine).

- **Questions and ideas:** [Discussions](https://github.com/joshsegatt/frames-engine/discussions).
- **A bug in the engine:** [open an issue](https://github.com/joshsegatt/frames-engine/issues/new/choose) there. A problem with the app itself, such as a screen or a download, goes to [FramesUI](https://github.com/joshsegatt/FramesUI/issues).
- **Code and new nodes:** the [contributing guide](https://github.com/joshsegatt/frames-engine/blob/main/.github/CONTRIBUTING.md) says how to run it, test it and propose a node.

Frames Engine is not affiliated with or endorsed by Comfy Org. "ComfyUI" is their name, used here only to say where the code comes from.
