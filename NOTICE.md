# Third-party notices

FramesUI is distributed under the GPL-3.0 (see `LICENSE`).

## Engine

FramesUI uses **ComfyUI** (https://github.com/Comfy-Org/ComfyUI), by comfyanonymous and contributors, licensed under the GPL-3.0, as its generation engine. FramesUI downloads the engine's code without modifying it, at the version pinned in `ENGINE_TAG` (`src/engine/install.mjs`), and runs it as a local process. The interface and the node editor belong to FramesUI; the engine only runs the workflows. No engine file is changed.

The engine's copyright notices and license stay intact in the `<FRAMES_HOME>/engine` folder.

## Font

The interface uses the **Geist** font (Vercel, in collaboration with basement.studio), licensed under the SIL Open Font License 1.1. The license ships with the file in `src/renderer/assets/fonts/Geist-OFL.txt`.

## Node editor

The node editor uses **React Flow** (@xyflow/react, xyflow), licensed under the MIT license.

## Icons

The interface uses **Phosphor Icons** (@phosphor-icons/react, Phosphor Icons), licensed under the MIT license.
