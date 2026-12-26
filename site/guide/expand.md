---
description: Add more scene around an image in FramesUI, in a new format like 9:16 or 1:1, keeping the original pixels in the middle.
---

# Expand

Need a vertical version of a wide image, or more room around a subject? **Expand** adds new scene around the image. The original stays in the middle with its own pixels.

## How to do it

1. Open an image, or a photo from your computer.
2. On a result, click **More actions** (the three dots), then **Expand**. On a photo from your computer, click **Expand** under it.
3. Optional: under **In the new area**, write what should appear there, for example *a small village on the left*.
4. Optional: in **Where the original goes**, pick a side or a corner. The new scene grows on the other side; in the middle (the default), it grows all around.
5. Pick the new format:
   - **More space**: the same format, with more scene on all four sides.
   - **Square**, **Landscape**, **Portrait**, **Widescreen** or **Vertical**.

Each button shows the size of the result. A ↓ next to it means the original is scaled down, because the result would pass 50 megapixels. The format your image already has is not in the list; **More space** does that.

## Good to know

- Expand uses FLUX.2 Klein, the same model as [Edit](./edit). If it is not on your computer yet, the menu offers to download it.
- Your image keeps its own size and pixels in the result; a small one is scaled up to about 1 megapixel. The model makes the new area at about 2 megapixels, so around a large image it is enlarged and looks softer than your photo. With Real-ESRGAN on your computer (the **Fast** option of [Upscale](./upscale)), it comes out sharper.
- **Variation** expands the same image again, with the same format and text and another result.
- Expand works best on photos and illustrations with a background. On an image with a transparent background, the new area is not transparent.
