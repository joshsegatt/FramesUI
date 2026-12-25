---
description: How to read the Fits on the card, Will be slow and Does not fit labels in FramesUI, and what to do on cards with 6 to 12 GB.
---

# What runs on your card

FramesUI reads the memory of your card and of your PC and puts a label on every model and workflow. You do not need to do the math.

| Label | What it means |
|---|---|
| **Fits on the card** | Runs well. Larger than the card's memory is fine up to a point: the engine loads one part at a time |
| **Will be slow** | Works, but part of it stays in the PC's memory |
| **Does not fit** | Bigger than the card and the PC together |

The label is an estimate made from the size of the files. Image size, count and the other programs that are open also use memory.

## Image models

| Model | Download | Good to know |
|---|---|---|
| Anima Base v1 | 5.4 GB | Anime and illustration. Non-commercial license |
| Z-Image-Turbo Int8 | 11.3 GB | Fast and photographic. Good first choice |
| Mage-Flow Turbo Int8 | 4.5 GB with the Agent model already on the computer, 13.4 GB without it | Microsoft, MIT license. In our test as good as Z-Image-Turbo, and more than twice as fast (1.1 s against 2.7 s per image on an RTX 5070 Ti). Does not take an input image |
| MOSS-Image | 12.1 GB | Also edits images, as a template |
| FLUX.2 Klein 4B | 15.9 GB | The same family that **Edit** uses |
| Qwen Image 2.1 Turbo | 16.1 GB | Non-commercial license |
| Krea-2 Int8 | 17.8 GB | Commercial use for those earning less than US$ 1 million a year |

## With 6 to 8 GB

- Keep **Resolution** (**Quality** in the Video tab) on **Draft**. FramesUI already starts there.
- Leave the memory mode on **Automatic** in **Settings → Performance**: up to 8 GB, it uses Economy.
- Make one image at a time.
- The first model suggested is FLUX.2 Klein 4B: one download (about 9.4 GB) for images and for every editing tool.
- **Upscale** starts on **Fast** (Real-ESRGAN, 67 MB): it runs on any card. **More detail** (SeedVR2) is still there.
- On an NVIDIA card with up to 8 GB, Z-Image downloads its text reader in 4 bits (3.5 GB instead of 5.6), so more of the model fits on the card. The image comes out as good, with a slightly different composition, as if it were another seed.
- The Agent uses Qwen3-VL 8B in 4 bits (6.3 GB) on 8 GB cards: the same model that checks results on larger cards.
- For Flux, Qwen and Wan, look for GGUF versions, smaller files that the [GGUF extension](./extensions) loads in the node editor.

## With an RTX 50

On GeForce RTX 50 cards, which compute in 4 bits (NVFP4), FramesUI downloads Z-Image Turbo and the Upscale model in that format: in our tests on an RTX 5070 Ti, Z-Image made the same image in 3.9 s with 11.2 GB of video memory, against 5.7 s and 13.4 GB, and Upscale needed 3.8 GB instead of 5.1. Other cards keep the Int8 versions, which are faster for them.

## With 12 GB or more

**Standard** quality and the Int8 models are the place to start. Video in 720p is where 12 GB gets tight. Below that, FramesUI warns you in the panel.

## Text models

The Agent, the Carousel and Studio write with a text model that runs on your computer. The one that comes with the image models works on any card, and in **Settings → Performance → Text models** you can download another:

| Model | Download | Writes for | Card |
| --- | --- | --- | --- |
| Gemma 4 E2B | 4.8 GB | the Carousel | any |
| Qwen3-VL 4B | 4.9 GB | the Agent, the Carousel and Studio | any |
| Gemma 4 E4B | 7.5 GB | the Agent and the Carousel | 12 GB or more |
| Qwen3.8 27B | 13.6 GB | the scripts of Studio and of films made in the Agent | 16 GB, with 32 GB of memory |

With **Automatic**, FramesUI uses the best one on your computer that fits your card, and never downloads one by itself. If you choose a model, it is used wherever it did well in our tests, even on a smaller card, where it runs slower. The line under the list says which one is in use in each place.

**Who improves the image prompt** is a separate choice, for when **Improve prompt** is on. If you have the FLUX 3 Prompt Upsampler in FramesUI's format, it appears there; FramesUI does not offer it as a download yet. Prompts with text between quotes stay with the translation model, which gets the letters right more often.

## Memory mode

In **Settings → Performance**, under **Graphics card memory**:

- **Automatic**: Economy on cards with up to 8 GB, Maximum quality on larger ones.
- **Economy**: the model uses about half the memory, with a small loss of detail.
- **Maximum quality**: the original precision. What does not fit on the card stays in the PC's memory, more slowly.

Changing the mode restarts the engine.

## When you are not generating

After 10 idle minutes, the engine closes and gives the memory back to the card and the PC. It comes back on its own the next time you generate. If you play games on the same computer, you can leave FramesUI open.

## Tested so far

An AMD Radeon RX 9070 and an NVIDIA GeForce RTX 5070 Ti, both with 16 GB. If you have another card, [tell us how it ran](https://github.com/joshsegatt/FramesUI/issues/new?template=tested-on-my-card.yml): it takes two minutes and helps the next person.
