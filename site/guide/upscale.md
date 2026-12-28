---
description: Make an image 2x or 4x larger in FramesUI, recreating detail, and compare it with the original.
---

# Upscale

**Upscale** makes an image 2 or 4 times larger by recreating the detail, instead of just stretching it.

![Original and upscaled image side by side](/media/en/upscale.jpg)

## How to do it

1. Open a result, or a photo of yours.
2. Click **Upscale**, choose the model at the top of the menu and then the size:
   - **More detail**: SeedVR2 3B recreates detail as it enlarges. The best quality; it needs a card with 8 GB or more to be comfortable.
   - **Fast**: Real-ESRGAN enlarges with sharp edges in seconds, on any card, but does not invent new detail. It comes first on cards with less than 8 GB.

The result opens next to the original, both at real size. Drag one and the other follows, so you look at the same spot in the two. **Compare** turns this view on and off.

The first time, FramesUI downloads the model you chose: SeedVR2 3B (3.7 GB) or Real-ESRGAN (67 MB).

## Upscale a video

Open a video from **History** and click **Upscale**. The models are the same, and the sound stays.

- The video is an MP4 of up to 60 seconds, and the result goes up to 4K.
- **1440p** gives exactly 1440×2560, or 2560×1440 for a wide video: the size of Shorts, Reels and TV. It shows for videos close to that shape. The video models work in slightly different sizes, so a thin strip of the edge is cut.
- FramesUI works on it in short parts and joins them, so a long video does not fill the memory. The queue shows the progress of the whole video.
- It takes a while with either model. On an RTX 5070 Ti, a 4.5 second video made 2x larger took about 2 minutes and 30 seconds with **Fast** and 2 minutes and 10 seconds with **More detail**.
- **More detail** can add texture that was not in the video, and that texture may flicker a little. **Fast** makes skin smoother and stays closer to the original from one frame to the next.

## Good to know

- 4x is two passes of 2x, so it takes longer.
- A size that would be too large for your image is turned off in the menu.
- **More detail** recreates detail, so small text and faces far away may come out different. Compare before using the image for something important. **Fast** keeps them as they were, only bigger.
- Upscale last. Edit first, at the normal size, where it is faster.
