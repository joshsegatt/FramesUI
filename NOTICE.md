# Third-party notices

FramesUI is distributed under the GPL-3.0 (see `LICENSE`).

## Name and logo

The GPL-3.0 covers the code of FramesUI. It does not give permission to use the FramesUI name, the logo in `brand/` or the Cue character as the identity of another product (GPL-3.0, section 7(e)). You may say that a project is based on FramesUI. If you distribute a modified version, give it another name, logo and icon, so people know who made it.

## Engine

FramesUI's generation engine is **Frames Engine** (https://github.com/joshsegatt/frames-engine), a fork of **ComfyUI** (https://github.com/Comfy-Org/ComfyUI), by comfyanonymous and contributors, licensed under the GPL-3.0. Frames Engine follows ComfyUI's releases with a few listed changes (its `PATCHES.md`) and its own nodes in `frames_nodes/`, and is licensed under the GPL-3.0 too. FramesUI downloads it at the version pinned in `ENGINES` (`src/engine/install.mjs`) and runs it as a local process. The interface and the node editor belong to FramesUI; the engine only runs the workflows.

Installations from before Frames Engine keep the unmodified ComfyUI, at the version pinned in `ENGINE_TAG`, as a fallback. The copyright notices and licenses stay intact in the `<FRAMES_HOME>/engine-frames` and `<FRAMES_HOME>/engine` folders.

## Font

The interface uses the **Inter** font (Rasmus Andersson), licensed under the SIL Open Font License 1.1. The license ships with the file in `src/renderer/assets/fonts/Inter-OFL.txt`.

Carousel slides can use the **Geist** font (Vercel, in collaboration with basement.studio), licensed under the SIL Open Font License 1.1. The license ships with the file in `src/renderer/assets/fonts/Geist-OFL.txt`.

Carousel slides can also use the **Anton** font (The Anton Project Authors) and the **Instrument Serif** font (The Instrument Serif Project Authors), both from Google Fonts and licensed under the SIL Open Font License 1.1. The licenses ship with the files in `src/renderer/assets/fonts/Anton-OFL.txt` and `src/renderer/assets/fonts/InstrumentSerif-OFL.txt`.

Carousel templates also use the **Caveat** font (The Caveat Project Authors) and the **JetBrains Mono** font (The JetBrains Mono Project Authors), both from Google Fonts and licensed under the SIL Open Font License 1.1. The licenses ship with the files in `src/renderer/assets/fonts/Caveat-OFL.txt` and `src/renderer/assets/fonts/JetBrainsMono-OFL.txt`.

## Node editor

The node editor uses **React Flow** (@xyflow/react, xyflow), licensed under the MIT license.

## Icons

The interface uses **Phosphor Icons** (@phosphor-icons/react, Phosphor Icons), licensed under the MIT license.

## Model makers' marks

The Models page shows each model maker's mark, in the one-color versions from **Lobe Icons** (@lobehub/icons-static-svg 1.107.0, LobeHub), licensed under the MIT license; the license ships with the files in `src/renderer/makers/LICENSE`. The marks themselves belong to their companies (Black Forest Labs, Alibaba, Qwen, Lightricks, Meta, Krea, Stability AI, Tencent, ByteDance, Google, Bria, NVIDIA, Ideogram, OpenAI, Microsoft, StepFun, DeepSeek, Zhipu AI, Mistral AI, Kuaishou, Meituan) and are shown only to say who made each model. FramesUI is not affiliated with or endorsed by them.

## Object selection in Edit

**Click to select an object** in Edit uses **SAM 3.1** (Segment Anything, Meta), downloaded the first time from Hugging Face (`Comfy-Org/sam3.1`) and run by the engine's own `SAM3_Detect` node. FramesUI does not ship the model. It is licensed under the **SAM License** (Meta), which allows commercial use and asks that its text go along with the model; the full text is in `licenses/SAM-LICENSE.txt`. Under that license, SAM may not be used for activities subject to ITAR or for end uses prohibited by trade controls, including military or warfare purposes, nuclear applications, espionage, or weapons, and not by anyone who is the target of sanctions.

**Select subject** and **Select background** use **BiRefNet**, the same model as Remove background.

## Image quality test prompts

`test/image-evals/prompts.json`, used only by the `eval:image` test script and not shipped with the app, includes 84 prompts from **PartiPrompts** (Google Research, github.com/google-research/parti), licensed under the Apache License 2.0. The checks next to each prompt were written for FramesUI.

## Sound

**Talking photo** and the sound of anime films use **LTX-2.3** (Lightricks), under the LTX-2 Community License Agreement: free for entities under US$ 10 million of yearly revenue; above that, a license from Lightricks is needed. **Music**, also the score of anime films, uses **ACE-Step 1.5** (ACE Studio and StepFun), licensed under the MIT license, from the engine-format files in `Comfy-Org/ace_step_1.5_ComfyUI_files` on Hugging Face. FramesUI does not ship either of them: each is downloaded the first time, when the person asks for it.

## Text models and the prompt upsampler

**Settings → Performance → Text models** can download **Gemma 4 E2B** and **Gemma 4 E4B** (Google), licensed under the Apache License 2.0, from the engine-format files in `Comfy-Org/gemma-4` on Hugging Face. FramesUI does not ship them.

When the file is on the computer, **Improve prompt** can use the **FLUX 3 Image Klein Prompt Upsampler** (Black Forest Labs, `black-forest-labs/flux-3-image-klein-pup`), licensed under the Apache License 2.0. FramesUI does not ship the model. Its text-to-image system prompt is included unchanged in `src/engine/upsampler.mjs`, under the same license, followed by one rule of our own about lettering.
