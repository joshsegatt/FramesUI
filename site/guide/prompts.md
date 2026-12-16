---
description: How to describe an image so the model understands, how to write text inside pictures, and how translation works in FramesUI.
---

# Write a good prompt

The prompt is the description the model reads. Write it as if you were telling a photographer what to shoot.

## The order that works

**Subject, place, light, look.** You can stop at any of them.

| Step | Example |
|---|---|
| Subject | a red fox |
| + Place | a red fox in a snowy forest |
| + Light | a red fox in a snowy forest, golden hour |
| + Look | a red fox in a snowy forest, golden hour, cinematic, 85mm lens, shallow depth of field |

Say what you want to see. "An empty street" works better than "a street with no people".

## Light changes everything

The same scene with other words for the light is another picture: *golden hour*, *overcast morning*, *hard rim light on a dark background*, *neon reflections on wet asphalt*, *single beam of light from a high window*.

![A scene lit by one beam of light](/media/seda.jpg)

## Text inside the image

Put it between quotes, and it goes in exactly as you wrote it, without being translated:

> a bakery storefront with a wooden sign that says "PADARIA DO JOSH"

Short texts come out best.

## Write in your language

The models understand English best, so FramesUI translates your text before generating. It happens on your computer, with a text model that comes with **Z-Image-Turbo** or **Krea-2**. The result shows both: your text and the one in English.

To turn it off, switch off **Translate prompt** in the panel of the Image tab, or **Translate to English** in **Settings → General**.

## Change one thing at a time

Found something close to what you want? Click **⋯**, then **Use settings**: the text, the size and the seed come back to the panel. The **seed** is the number that starts the drawing. With the same seed and the same text you get the same image, so you can change one word and see what that word does. In **Basic** mode a fixed seed shows as a small chip above the panel (**Fixed seed: …**); click its **×** to go back to a random seed.
