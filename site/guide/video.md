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

In the app, with the field empty, **Use this idea** puts the description of the scene on screen in the field for you.

## Make a video longer

1. Under the video, open **More actions** (the three dots) and click **Extend**.
2. Write what happens next and choose how many seconds to add, from 2 to 5.
3. Click **Extend**. The new part starts at the last frame, and both come out as one new video in **History**. The original stays.

The new part is made with Wan 2.2 5B, whatever made the first one, and has no sound. You can extend the result again. The new part can come out a little darker, and small things in the background can change. The more times you extend, the more this adds up.

## Make the motion smoother

1. Under the video, open **More actions** (the three dots) and click **Smoother motion**. The **Video** tab opens the ready-made workflow with your video in place.
2. The first time, click **Download all** (69 MB).
3. Click **Generate video**. A frame is made between every two, so the video has twice as many per second, the same length and its sound. The original stays.

The new frames are guesses between two real ones: fast motion can look smeared. In a video with cuts, the frame made at each cut mixes the two scenes for an instant, so the finished films of **Studio** do not have this action: use it on each shot instead. The engine opens every frame in your PC's memory, so FramesUI tells you when a video is too long for it.

## Copy the movement of a video

The person in a photo does what the person in a video does.

1. Open **Templates**, search for **Wan Animate 2** and click **Use**. The first time, click **Download all** (25 GB).
2. In **Who moves**, choose the photo. In **Video with the movement**, choose an MP4 or MOV file.
3. Describe who is in the photo and where the scene happens, then click **Generate video**.

It copies the first 81 frames: about 3 seconds of most videos, and half that in one recorded at 60 frames per second. The result keeps the sound and the direction of the video, upright or sideways, at 480 × 832. It works best with one person, no cuts, and the whole body in the video and in the photo. Leave space above the head: a raised hand can be cut off at the top. On an RTX 5070 Ti, a copy takes a little over 3 minutes. Use photos and videos of people who agreed to it.

## Put another person in a video

The person in a photo takes the place of the person in your video. The movement, the place and the sound stay.

1. Open **Templates**, search for **SCAIL-2 Int8** and click **Use**. The first time, click **Download all** (about 36 GB).
2. In **Who takes the place**, choose the photo. In **Video to change**, choose an MP4 or MOV file.
3. Describe who is in the photo, where they are and what they do in the video, then click **Generate video**.

It uses the first 157 frames: 5 to 6 seconds of most videos. It works best with one person in front and no cuts. A full body video needs a full body photo, and a close-up needs a close-up photo. With several people in the video, only the largest one changes.

## Change the place of a video

The person stays, with the same clothes, movement and sound, and what is around them comes from your text.

1. Open **Templates**, search for **Change the place of a video** and click **Use**. The first time, click **Download all** (about 45 GB).
2. In **Video to change**, choose an MP4 or MOV file.
3. In **The new place**, write only the place, such as *a snowy pine forest at dusk, snow on the ground*. Then click **Generate video**.

It uses the first 73 frames: about 3 seconds of most videos. On an RTX 5070 Ti it takes about 5 minutes. The light on the person stays too, so a place at the same time of day fits best.

::: warning Only with their permission
Use photos and videos of adults who agreed to it. Before either change, a model on your computer looks at the video and the text, and at the photo when you put another person in. FramesUI refuses when someone may be under 18, and when the scene is nude or sexual.
:::

## Compare with your video

A video made from another one, by copying a movement or by changing the person or the place, has **Compare** under it: your video and the new one play side by side, in step.

## Continue from the last frame

A video can start where another one ended:

1. Under the video, open **More actions** (the three dots) and click **Save last frame**. It becomes an image in **History**, in the size of the video.
2. On that image, click **Animate**. The **Video** tab opens with it in place.
3. Describe what happens next and click **Generate video**.

**Animate** works on any image in **History**.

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
