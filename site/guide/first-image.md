---
description: Download a model with one click, write what you want to see and generate your first image in FramesUI.
---

# Your first image

Write what you want to see and click **Generate image**. The only thing missing the first time is a model, and FramesUI suggests one that fits your card.

<Clip src="/media/en/generate.mp4" poster="/media/en/result.jpg" label="From the text to the image, in real time, on an RTX 5070 Ti." />

## 1. Get a model

A model is the file that knows how to draw. With none on your computer, **Home** shows a suggestion under the opening scene. Click **Download and generate**: it downloads once, and your first image starts on its own when it finishes. You can change the text until then.

The suggestion is usually **Z-Image-Turbo**: an 11.3 GB download, fast, and free for commercial use. On cards with up to 8 GB it is **FLUX.2 Klein 4B** (about 9.4 GB): the same files then serve Edit, Expand, Relight, Text and the Carousel, with no other download.

## 2. Write

Click the field and describe the picture: who or what, where, and the light.

> a red fox in a snowy forest, golden hour, cinematic

You can write in your own language. FramesUI translates it on your computer before generating. More about that in [Write a good prompt](./prompts).

With the field empty, **Use this idea** fills it with the idea of the scene on screen. **Fine settings**, next to it, opens the model, the resolution and everything else; the aspect ratio is right there, in the field.

## 3. Generate

Click **Generate image**, or press <kbd>Ctrl</kbd> + <kbd>Enter</kbd>. Four stages show what the engine is doing:

| Stage | What happens |
|---|---|
| **Prepare** | Opens the files and reads your description |
| **Load** | Puts the model on the card. Slower the first time |
| **Create** | Draws, step by step. The preview appears here |
| **Finish** | Turns the result into an image file |

The first image after opening the app takes longer, because of **Load**. The next ones start almost at once.

## 4. Keep going

![A result with its text, model and actions](/media/en/result.jpg)

Under the image you have the text, the model, the size, the steps, the seed, how long it took and **Saved** (click it to see the file in its folder). The **Fine settings** panel on the right is for the next image, not the one on screen: **Use the settings from this result** brings this image's settings back to it. From there:

- **Variation** makes another one with everything the same and a new seed.
- **Edit** changes a part of it. See [Edit](./edit).
- **Upscale** makes it larger. See [Upscale](./upscale).
- **Favorite** marks it with a star. Find it again with the **Favorites** filter in the **History**.
- The **⋯** button has the rest: **Remove background**, **Use settings**, **Open in Workflow**, **Copy image**, **Copy link**, **Show in folder** and **Delete**.

## Asking for several

Click **Generate image** as many times as you like, with different texts. One runs and the others wait in the **Queue**, at the top, where each one can be canceled. The one running says what the engine is doing (opening the model files, reading your description, the steps, decoding, saving). Its row fills up as the engine finishes its work, and the orange line under it follows the steps. The **Queue** button has the same line while something runs. If you go do something else, Windows tells you when the queue is done.

To see the same prompt in several of your models, side by side, see [Compare models](./compare).

To keep a person, a style or a product from your own photos, see [References](./references). To follow the outline, the depth or the pose of a photo, see [Guide from a photo](./guide-photo).
