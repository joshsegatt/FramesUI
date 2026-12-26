---
description: FramesUI on AMD Radeon. Which cards work on Windows and Linux, the times on an RX 9070, and what has not been tested yet.
---

# On an AMD card

FramesUI is made on two computers, and one of them has a Radeon RX 9070. AMD support was there from the first version, not added later.

## Which cards

| Card | Windows | Linux (beta) |
|---|---|---|
| Radeon RX 9000 | Yes, tested on an RX 9070 | Should work, not tested on a real card |
| Radeon RX 7000 | Should work, not tested by us | Should work, not tested on a real card |
| Radeon RX 6000 and older | No | No |

FramesUI downloads the PyTorch with ROCm made for your card. You install only the normal AMD driver.

If you have a card we have not tested, [tell us how it ran](https://github.com/joshsegatt/FramesUI/issues/new?template=tested-on-my-card.yml). It takes two minutes, and it is how this table grows.

## Times on an RX 9070

An RX 9070 with 16 GB, on Windows, on December 19, 2026, with FramesUI 0.11. Each time is one run in the real app, and some include loading the model.

| What | Size | Time |
|---|---|---|
| Image, Z-Image Turbo, 8 steps | 1344×768 | 13 to 17 s |
| Image with a reference, FLUX.2 Klein 4B, 4 steps | 1344×768 | 5 to 11 s |
| Image, Juggernaut XL (SDXL), 25 steps | 1344×768 | 12 s |
| Video of 2 s, Wan 2.2 5B, 20 steps | 832×480 | 66 s |
| Upscale, SeedVR2 | up to 8064×6048 | 2 min 47 s |

The upscale was measured on another day.

## What FramesUI does for AMD

- **It leaves room on the card.** On Windows, the engine cannot see the memory that other programs use. It fills the card, and the rest spills into the PC's memory, which is much slower. FramesUI keeps part of the card free. On the RX 9070, an image went from between 24 and 43 seconds to 8.5.
- **It turns on MIOpen,** AMD's library for this kind of math. Without it, putting an LTX video together asked for about 26 GB and brought the engine down. With it, 6 to 12 GB.
- **It picks lighter files** where the result was the same in our test, such as the text reader of Wan video.

## What to know before you start

- The first generation after the engine starts takes about 8 seconds longer, while MIOpen loads. The first time you use each image size also takes longer.
- NVIDIA is faster at this. On an RTX 5070 Ti, also with 16 GB, the Z-Image Turbo image takes about 3 seconds.
- The newest parts, such as singing photos and the Studio cameras, were measured on an RTX 5070 Ti. They may be slower on AMD or need more memory.
- In that December run, every test in the real app passed. The Agent's planning test missed its goal, and we have not repeated it on the AMD card since.
- The 4-bit files (NVFP4) are only for GeForce RTX 50.

## If something goes wrong

Update the AMD driver first. Then see [Troubleshooting](./troubleshooting). When you open an issue, paste the text of **Copy diagnostics**, in **Settings**: it says which card and which engine you have, without your name.
