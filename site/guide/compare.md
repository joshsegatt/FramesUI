---
description: Generate the same prompt in two to four of your models, with the same seed, and see the results side by side in FramesUI.
---

# Compare models

Not sure which model suits an idea? Compare them. FramesUI generates the same prompt in each model, with the same seed, and shows the results side by side.

## How to do it

1. In the **Image** tab, under **Basic**, choose the first model in **Model**.
2. Click **Compare models**, then the other models you want. You can pick up to 4 models in all.
3. Write the prompt and click **Generate in 2 models** (or 3, or 4).

The models run one after the other, in the **Queue**. Each one shows its progress, and its result appears as soon as it is ready. The time under each image is how long that model took.

## After that

- Click an image to open it on its own, with its **Variation**, **Edit**, **Upscale** and the rest. **Back to comparison** brings the side-by-side view back.
- **Close comparison** returns to the normal stage.
- Every result also goes to **History**, like any other image.
- To generate in one model again, click the chosen models under **Compare with** to turn them off.

## Good to know

- Only models already on your computer can be compared. Download first in **Model** or in [Models](./models).
- The prompt, style, format, quality and seed are the same for all. Each model keeps its own way of drawing, so the steps and other settings it uses can differ.
- Each model makes one image, even with **Count** set higher. A LoRA is left out, because it belongs to one model.
- Large models take turns on the card, so comparing four takes about as long as generating four images.
