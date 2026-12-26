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

## Let FramesUI write the details

Short prompts work, but the models follow a full description better: the subject and what it does, the setting, the light, the style. Switch on **Improve prompt** in the panel of the Image tab (or in **Settings → General**) and the same text model rewrites your prompt in the way the chosen model reads best, already in English. Text between quotes stays exactly as you wrote it. The result shows the prompt that was used, under **Improved prompt**.

It is off until you turn it on. It adds about a second, appears with Z-Image-Turbo and FLUX.2 Klein (the models where it was measured to help), and helps most with prompts that count things or play with words ("a shoe rack without any shoes"). Sometimes it adds a detail you did not ask for: if a result goes the wrong way, switch it off and write that detail yourself.

Which model rewrites your prompt is in **Settings → Performance → Text models**, under **Who improves the image prompt**. See [Text models for your card](./your-card#text-models).

## Best result

Switch on **Best result** in the panel of the Image tab and FramesUI makes several options of the same prompt (4 on cards with 12 GB or more, 2 on smaller ones) and puts first the one that follows your prompt best. The others stay in **Recent**, in case you like one of them more.

The choice is made on your computer by the vision model that also checks the Agent's work. Before it looks at the options, it writes down what your prompt asks for: the subject, the count, the colors, the positions, the words between quotes. Then it checks each option against that list and reads the words back from the image. Under the result you see how many items the chosen one passed (**Best of 4: 5 of 6 checks passed**); hold the mouse over that line to see each item.

It takes longer: the options are made together, and then the vision model looks at each one. The **Count** field is hidden while it is on. The switch appears when a vision model is on your computer.

How much it helps, measured with the image quality test (120 prompts, Z-Image Turbo, seed 1, on an RTX 5070 Ti): with 4 options, the chosen one scored 4.73 out of 5 against 4.59 for the first option. It changed the result in 24 prompts: 12 got better and none got worse. Looking at the images, the clear wins were a word written in the scene, an object that was missing, the right pose and the right shape; when every option misses the prompt (a wrong count in all four, for example), choosing does not fix it. Each prompt took about 10 seconds instead of under 3.

## Change one thing at a time

Found something close to what you want? Click **⋯**, then **Use settings**: the text, the size, the seed and the **Improve prompt** switch come back to the panel. The **seed** is the number that starts the drawing. With the same seed and the same text you get the same image, so you can change one word and see what that word does. In **Basic** mode a fixed seed shows as a small chip above the panel (**Fixed seed: …**); click its **×** to go back to a random seed.

## Share the settings with a link

Click **⋯**, then **Copy link**. The link carries the description, the model, the size, the seed and the other settings of that image. It does not carry the image. Whoever opens it sees a page with the description and the **Open in FramesUI** button.

- The app shows the settings and asks before using them. Nothing is downloaded or generated until you ask.
- The settings travel after the `#` of the address, which browsers do not send to the site. Anyone with the link can read them, so do not share a description with something private.
- With the same model and settings the image comes out the same or very close. Another graphics card can change it.
- If the image came from **Best result**, the link asks for 4 images: yours is one of them.
- If the description was translated or improved, the link carries the English text the model read.

**Copy link** appears on images made only from text with one of the current models. An image that used a photo, a LoRA or your own checkpoint depends on files the other person does not have. To share a whole workflow, send the `.png` itself: it opens in the **Workflow** tab.

Opening links works in FramesUI installed on Windows and in the Linux `.deb`.
