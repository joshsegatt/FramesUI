---
description: Format, quality, duration, first frame and sound in FramesUI videos, with Wan 2.2 and LTX 2.3.
---

# Video

Three models: **Wan 2.2 5B** for everyday video, **LTX 2.3** when you want sound or more finish, and **Causal Forcing** for a fast image-to-video draft.

| Model | Download | Good for |
|---|---|---|
| Wan 2.2 5B | 16.9 GB | Text to video and image to video. Lighter |
| LTX 2.3 | 44 GB | Text or image to video, **with sound** |
| Causal Forcing | 12.7 GB | Image to video at 480p, up to 5 seconds, no sound. About twice as fast as LTX 2.3 (24 s against 46 s for 5 seconds on an RTX 5070 Ti), but it follows the description less: good to try a movement before the final video |

Choose it in **Video model**, in **Fine settings**. LTX and Causal Forcing open as a [template](./templates), with their own controls.

## Settings

- **Format**: widescreen, vertical or square.
- **Quality**: **Draft** to try ideas, **Standard** (720p) for the final one.
- **Duration**: 2 to 5 seconds with Wan.
- **First frame**: an image that becomes the start of the video.
- **Avoid**: what you do not want to see.

## From picture to film

The scenes that open the app were made this way, and you can do the same:

1. Make the picture with Z-Image-Turbo, as polished as you can.
2. Take it to LTX 2.3 as the input image.
3. Describe the movement only, in this order: **what the subject does, what the scene does, what the camera does.**

> The dancer lands softly and spins, the long orange silk billows and flows through the beam of light in slow motion, dust particles float in the air, slow orbiting camera

<Clip src="/media/deserto.mp4" poster="/media/deserto.jpg" label="Five seconds, 1280 × 704. About three minutes on an RX 9070." />

In the app, **Recreate** on the opening screen puts these descriptions in the field for you.

## Make a video longer

1. Under the video, open **More actions** (the three dots) and click **Extend**.
2. Write what happens next and choose how many seconds to add, from 2 to 5.
3. Click **Extend**. The new part starts at the last frame, and both come out as one new video in **History**. The original stays.

The new part is made with Wan 2.2 5B, whatever made the first one, and has no sound. You can extend the result again. The new part can come out a little darker, and small things in the background can change. The more times you extend, the more this adds up.

## Continue from the last frame

A video can start where another one ended:

1. Under the video, open **More actions** (the three dots) and click **Save last frame**. It becomes an image in **History**, in the size of the video.
2. On that image, open **More actions** and click **Use as first frame**. The **Video** tab opens with it in place.
3. Describe what happens next and click **Generate video**.

**Use as first frame** works on any image in **History**.

## Make a GIF

To share a video where a video does not play, or loops badly, click **Make GIF** under it:

1. Choose **GIF** or **WebP**.
   - **GIF** opens anywhere. The file is larger and holds up to 256 colors.
   - **WebP** keeps every color in a smaller file, but some places do not take it.
2. Choose the size: **Small** (320 px on the longer side), **Medium** (480 px) or **Large** (720 px). It is never larger than the video.

The animation has no sound and loops forever. It goes to **History** as a new image, next to the video. A GIF takes a few seconds and needs no download.

## What to expect

- Slow, continuous movement comes out best. Fast action and hands are still hard.
- Each second costs time and memory. Two short videos are usually easier than a long one.
