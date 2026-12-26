---
description: Install reviewed node packs in FramesUI, turn them on and off, and understand how they are checked.
---

# Extensions

Extensions are packs of nodes made by the community. You only need one when a workflow asks for it.

![The Extensions page](/media/en/extensions.jpg)

## The list

| Extension | What for |
|---|---|
| **GGUF** | Loads compressed models, in versions that fit on 6 to 8 GB cards |
| **KJNodes** | More than 250 utility nodes, used in many community workflows |
| **Video Helper Suite** | Loads, cuts and joins videos and image sequences |
| **Custom Scripts** | Math and text nodes: show, join and save text |
| **Inpaint Crop and Stitch** | Redoes only the masked part of an image, at the size you choose |
| **Detail Daemon** | More or less fine detail in the image, in workflows with a custom sampler |

Click **Install**. The engine restarts, and the new nodes appear in the editor. **Turn off** keeps the files without loading them, and **Remove** puts the engine's libraries back to how they were.

## Why so few

An extension is a program, and it runs with your permissions. So FramesUI only installs the ones on this list, each in a version whose code was reviewed, and:

- checks the code every time the engine starts, and does not load it if something changed;
- does not let the installation change your card's PyTorch;
- undoes everything if a step fails.

If the engine does not start with an extension, FramesUI starts without it and tells you.

Missing one? [Open an issue](https://github.com/joshsegatt/FramesUI/issues) with the link to the pack and the workflow that needs it.
