---
description: What we measure in FramesUI before a model or a feature gets in, with the scores, the method, the limits and the commands to repeat it.
---

# Measured, not promised

A model or a method gets into FramesUI after it passes a test, and the tests are in the [repository](https://github.com/joshsegatt/FramesUI/tree/main/test). This page has the scores, how each one was made, and what they do not say.

The numbers below come from an RTX 5070 Ti with 16 GB, in December 2026, unless the line says otherwise.

## Image quality

**What we do.** 120 prompts, each with a fixed seed: 84 from Google's PartiPrompts and 36 of our own, about text, hands, faces, counting, position and style. A vision model that runs on the same computer answers yes or no to a list of items written before the image existed. Text between quotes is read back and compared letter by letter. The score goes from 1 to 5.

| Model | Score | Time per image |
|---|---|---|
| Z-Image Turbo | 4.62 | 2.7 s |
| Mage-Flow Turbo | 4.64 | 1.1 s |

The difference between the two scores is smaller than the margin of error (0.06): call it a tie. Both are weakest at counting and at wordplay.

**Who checks the judge.** We labeled 69 images by looking at each one. The judge caught 11 of the 15 wrong items and accepted 207 of the 209 right ones. So it misses about one mistake in four, and a score is good for comparing two versions, not for saying an image is perfect.

## Options that change the image

| Option | Change in the score |
|---|---|
| **Best result**, 4 images per prompt | +0.14 (± 0.04) |
| **Improve prompt**, with the text model that comes with the image model | +0.09 (± 0.05) |

**Best result** takes about four times as long. **Improve prompt** sometimes adds a detail you did not ask for. That is why both start off.

## The Agent

**What we do.** 136 requests in 8 languages, with conversation history, an open image, pins and requests the Agent should refuse or ask about. The plan has to choose the right tools with the right settings. A model needs 85% to be on the list.

| Model | Right plans | Time per plan |
|---|---|---|
| Gemma 4 E4B | 98% | 1.2 s |
| Qwen3-VL 4B | 91% | about 1 s |

## Studio checking its own work

Before you see a shot, a vision model compares it with the character sheet and with the place. We labeled frames by looking at each one, to know how much to trust it:

| Check | Mistakes caught | Good frames accepted |
|---|---|---|
| Is this the right place? | 14 of 16 | 27 of 28 |
| Is this the same character? | 12 of 13 | 16 of 17 |

A shot that fails is made once more. If it fails again, you see a warning.

## Sound

- **A photo that speaks or sings.** In 30 videos, the mouth moved 0.4 frame after the sound on average. A synthetic voice with no intonation hardly moves the mouth.
- **Songs with lyrics.** This is the weak one. We play the song to a model that writes down what it hears. In English, 44% to 82% of the words were understood, depending on the seed. In Portuguese, 6% to 58%. In Spanish, 15% to 41%.

## The same pixels as ComfyUI

[Frames Engine](./frames-engine) is a fork of ComfyUI. Before each version, the same requests run with the same seeds on both, and the results have to match pixel by pixel.

## What these numbers do not say

- They come from one card. Another card gives other times, and with the same seed it can give another image.
- An image score made by a model is not a person's opinion.
- The labeled sets are small: 30 to 69 images each.
- We ran these tests ourselves. Nobody outside the project has repeated them yet.

## Repeat them

You need the [source code](https://github.com/joshsegatt/FramesUI), the models, a free graphics card and FramesUI closed.

```powershell
npm run eval:image
npm run eval:agent
npm run eval:director -- --only gold
npm run eval:music
npm run eval:lips -- --voices C:\voices
```

`eval:lips` needs a folder with two or more voice recordings of your own, in mono 16-bit `.wav`. `eval:music` needs [ffmpeg](https://ffmpeg.org).

If your numbers are different, [open an issue](https://github.com/joshsegatt/FramesUI/issues): that is useful to us.
