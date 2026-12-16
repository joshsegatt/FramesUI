---
description: Change part of an image by saying what you want in FramesUI, with or without painting the place.
---

# Edit

Open a result or a photo of yours, say what should change, and only that changes.

<Clip src="/media/en/edit.mp4" poster="/media/en/edited.jpg" label="Painting the place and asking for a sign, in real time, on an RX 9070." />

## How to do it

1. Open an image and click **Edit**. For a photo of yours, drag it into the window or paste it with <kbd>Ctrl</kbd> + <kbd>V</kbd>.
2. Paint the place that should change. This is optional. While you have paint on the image, a new photo you paste or drop is not opened: close Edit first, so the painting is not lost.
3. Write the change and click **Edit**.

The result goes to your history as a new image. **Compare** shows it next to the original, and **Variation** tries the same edit again.

## With paint or without

**Paint** when the place matters: adding an object, removing one person out of three, changing one sign. You do not need to be precise, but cover the whole object, including its shadow. Outside the change, the pixels stay exactly as they were.

**Do not paint** when the change is about the whole picture:

> make it night, with a lit lamp

> change the background to a beach at sunset

> turn the whole photo into a 2D cartoon drawing

## What to write

Use a short order, with a verb:

| You want to | Write |
|---|---|
| Remove | remove the bicycle |
| Add | add a sleeping orange cat |
| Change | change the sweater to a red leather jacket |
| Write | change the text on the sign to "OPEN" |

Something stayed behind? Name all of it: *remove the picture **and its frame**, leaving the bare wall*.

## The model

Edit uses **FLUX.2 Klein 4B**, whose license (Apache 2.0) allows commercial use. The first time, it is a 9.3 GB download, or 4.1 GB if you already have Z-Image-Turbo. An edit takes about 10 seconds on a 16 GB card, and longer on large images.

## If nothing changes

FramesUI tells you when the result came out the same. Say it another way, or paint the place.
