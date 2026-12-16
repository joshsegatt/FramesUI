---
title: Carousel
description: Make an Instagram carousel in FramesUI, from the topic to the finished slides, with the text drawn by the app and every picture in the same look.
---

# Carousel

A post with several slides for Instagram, from a topic to the files you upload. The text model on your computer plans the slides, FLUX.2 Klein makes the pictures, and FramesUI writes the text on them, so the letters are always right and you can change them at any time.

## How to do it

1. Click **Carousel** in the sidebar.
2. Write what the carousel is about, for example *5 tips to water plants in summer, for a garden shop*. Pick how many **Slides** (3 to 10) and the **Format**:
   - **4:5** (1080×1350), the feed format most posts use.
   - **1:1** (1080×1080).
   - **3:4** (1080×1440), only when you post from the Instagram app.
3. Optional: under **Same person or product in every slide**, add a photo and say what to keep from it: the person, the product or the style. For a person, tick **The person in this photo agreed to appear in the carousel** first.
4. Click **Plan the slides**. In a few seconds you get the slides with their role (cover, point, quote, call to action), a title and a smaller text for each, the caption, up to 5 hashtags and the **Look of every picture** (medium, colors, light and mood). Change anything you want.
5. Click **Make the cover (4 options)** and pick one. Its look goes to every slide.
6. Click **Make N slides in the cover style**. Each slide is a new picture with the cover as its style reference.
7. Click **Export the carousel** and choose a folder. You get `01.jpg`, `02.jpg`… in order, ready to upload, and a text file with the caption and the hashtags.

## How the pictures stay together

Every picture is asked for the same way: what is in it, the **Look of every picture**, which slide it is, where the empty space goes (where the text will be), and no letters, logos or watermarks. The slides after the cover get the cover as a style reference (its colors, light and technique, not its layout), so each one is a new scene in the same look.

## The text

- The text is drawn by FramesUI, not by the image model, which gets letters wrong. Change a title, and the preview and the export change with it.
- **Where the text goes**: at the top, in the middle or at the bottom of each slide. FramesUI picks light or dark text from the picture under it and adds a soft gradient when the picture is busy.
- A text that does not fit gets smaller, down to a limit; long words in German or Russian break with a hyphen.
- The cover's title stays inside the 3:4 area that your profile grid shows.
- **Font**: **Modern** (Geist) or **Classic** (a serif). **Account name** appears small on the cover and in the preview.

## Each slide

- **Picture of this slide** shows what was asked for that picture. Change one thing at a time (in any language) and click **↻**.
- **↻** makes that picture again with another seed. On the cover, it brings back the 4 options.
- **↑ ↓** change the order. The cover always stays first.
- The bin takes the slide out (a carousel keeps at least 3).
- Quote and call-to-action slides can have no picture of their own: their background is the cover, blurred and darkened, so the text stands out.

## Preview

On the right, the post as it shows in a phone: slide sideways to go through the slides, with the caption cut after 125 characters, as in the app.

## Safety

Everything runs on your computer, so the rules are in FramesUI itself, not on a server:

- The text model declines topics that do not belong in a public feed (sexual content, anything suggestive with children, hate, graphic violence, self-harm, extremism, fake screenshots, documents or news, made-up scenes with real public figures) and tells you why.
- A picture description with nudity, gore or hate symbols, or with children in private situations, is not sent to the image model, whether the text model wrote it or you did.
- A photo of a person is used only after you confirm that the person agreed.
- Every exported JPEG carries a "made with AI" mark in its metadata (IPTC Digital Source Type), the signal Instagram and Facebook read for their AI label. **Say in the caption that the pictures were made with AI** adds a visible line too; it is on by default. You can also turn on Instagram's own AI label when you post.

## Good to know

- The carousel uses FLUX.2 Klein, the model of [Edit](./edit). If it is not on your computer yet, the page offers to download it.
- Every slide picture also goes to your **History** as a normal image, so you can edit, upscale or use it anywhere.
- Your carousels are saved as you work. **Your carousels**, on the first screen, opens them again. Deleting one keeps its pictures in the History.
- One main subject works best: with two or more people, or very different poses, the model may change faces between slides. Make that slide again, or use the photo of the person under **Same person or product**.
