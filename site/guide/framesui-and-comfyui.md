---
description: FramesUI and ComfyUI side by side. What each one is for, where ComfyUI is ahead, and how to use both with the same models.
---

# FramesUI and ComfyUI

FramesUI exists because of ComfyUI. Its engine, [Frames Engine](./frames-engine), is a fork of ComfyUI that follows it closely. This page helps you choose, and says where ComfyUI is ahead.

FramesUI is not affiliated with Comfy Org. What this page says about ComfyUI was checked in its own documentation on December 26, 2026.

## The short answer

- **Choose ComfyUI** if you want every custom node, the newest model on the day it comes out, or a Mac.
- **Choose FramesUI** if you want to write what you need and get it, and open the nodes only when you feel like it.
- **Use both** if you like. They can share the same models folder, and workflows open from one to the other.

## Where ComfyUI is ahead

- **Custom nodes.** Its registry lists more than 7,000 packs. FramesUI has 3, each one reviewed and pinned to a version. A workflow that depends on another pack opens in FramesUI and keeps its values, but does not run.
- **Computers.** ComfyUI runs on Windows, Linux and Macs with Apple Silicon, and supports Intel Arc and other cards. FramesUI runs on Windows, and on Linux in beta, with NVIDIA or AMD Radeon RX 7000 and 9000. On Windows, ComfyUI also lists the RX 6000 generation.
- **New models.** Support arrives in ComfyUI first. FramesUI gets it when Frames Engine moves to that version.
- **Subgraphs.** ComfyUI keeps groups of nodes folded into one. FramesUI opens them as normal nodes.
- **Community.** Far more people, tutorials and ready-made workflows.

## What FramesUI does differently

- **You start by writing.** Image, video, editing, sound and films have their own pages. Each ready-made workflow becomes a few simple controls, with **View nodes** one click away.
- **The [Agent](./agent) runs on your computer.** It plans with a text model on your own card and needs no account or credits. ComfyUI also has an agent, [Comfy Agent](https://blog.comfy.org/p/comfy-agent-is-now-available-in-desktop), which uses Comfy Credits.
- **[Studio](./director) makes a film from an idea.** It writes the script, keeps the same characters from shot to shot and checks each frame before you see it.
- **It tells you what fits.** Every model and workflow says whether it [fits your card](./your-card).
- **Extensions start off.** FramesUI turns on only the ones you installed, and only if the code is exactly the one that was reviewed. Fewer packs, less risk.
- **The memory comes back.** After 10 minutes without use, the engine closes and gives the card back to your games.
- **8 languages**, including what you type in the prompt.

## The image is the same

With the same workflow, seed and card, the two engines gave the same pixels in every case of our equality test. FramesUI does not make a model better than it is in ComfyUI. What changes is how you get there. See [Measured, not promised](./measured).

## Move between them

- **From ComfyUI to FramesUI:** drag the `.json` or the `.png` into the **Workflow** tab. See [Open a ComfyUI workflow](./comfyui-workflows).
- **From FramesUI to ComfyUI:** in the node editor, **Export** saves a `.json` that its editor opens.
- **The models:** a small file tells FramesUI where your ComfyUI models are, with no copies. See [Use the models you already have](./comfyui-workflows#use-the-models-you-already-have).
