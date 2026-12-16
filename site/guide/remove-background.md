---
description: Cut the subject out of an image and save a transparent PNG with FramesUI.
---

# Remove background

Cuts out the subject and saves a PNG with a transparent background, ready for a layout, a store or a thumbnail.

![A perfume bottle without its background](/media/en/cutout.jpg)

## How to do it

1. Open a result, or a photo of yours.
2. Click **⋯**, then **Remove background**. On a photo of yours, the button is right there.

The squares behind the subject show what is transparent. **Compare** puts the original over it, with a slider you drag.

The first time, it downloads the model: BiRefNet, 410 MB. After that it takes a few seconds at most.

## New background

On a cutout, **New background** puts something behind the subject. The subject keeps its own pixels, edges included: only the background changes.

- **A color**: one of the ready ones (white, off-white, gray, black and soft tones) or any other.
- **Blur the original background**: the photo's own background, softly out of focus, like portrait mode on a phone. The subject is filled out before blurring, so no halo of its color is left around it.
- **Describe a place**: *on a marble counter by a sunny window*, in any language. FLUX.2 Klein, the model of [Edit](./edit), makes the new place around the subject with light and shadows that match. **Variation** makes another one.

## Better cutouts

- A subject that stands out from the background cuts more cleanly.
- If something was left behind, remove it with [Edit](./edit) first, and then cut.
- A subject cut off at the edge of the photo (a lighthouse without its ground, a person cut at the waist) keeps that cut in a new place too.
