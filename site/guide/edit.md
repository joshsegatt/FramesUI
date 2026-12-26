---
description: Change part of an image by saying what you want in FramesUI, with or without painting the place.
---

# Edit

Open a result or a photo of yours, say what should change, and only that changes.

<Clip src="/media/en/edit.mp4" poster="/media/en/edited.jpg" label="Painting the place and asking for a scarf, in real time, on an RTX 5070 Ti." />

## How to do it

1. Open an image and click **Edit**. For a photo of yours, drag it into the window or paste it with <kbd>Ctrl</kbd> + <kbd>V</kbd>.
2. Paint the place that should change. This is optional. While you have paint on the image, a new photo you paste or drop is not opened: close Edit first, so the painting is not lost.
3. Write the change and click **Edit**. Next to the button, **1**, **2** or **4** makes that many versions at once, each with another seed.

The result goes to your history as a new image. **Compare** puts it over the original with a slider you drag (or move with the arrow keys), and holding <kbd>\\</kbd> shows the original for as long as you hold it. **What changed** lights up the area the edit touched and dims the rest. **Variation** tries the same edit again.

## Mark the place

- **Brush** (<kbd>B</kbd>) paints; **Eraser** takes paint away. <kbd>[</kbd> and <kbd>]</kbd> change its size.
- **Lasso** (<kbd>L</kbd>): draw around the place. **Rectangle** (<kbd>M</kbd>): drag a box. Hold <kbd>Alt</kbd> to take an area away instead.
- **Subject** selects the main subject of the image; **Background** selects everything else. They use the Remove background model.
- **Object**: click an object and it is selected whole. The first time, FramesUI downloads the selection model, SAM 3.1 (1.75 GB). <kbd>Alt</kbd>-click takes an object away. If the click lands between things, FramesUI says so instead of painting noise: click closer to the middle of the object.
- **Invert** swaps the painted area and the rest: paint what should stay, invert, and edit everything else.
- **Last painting** paints the same place as your last edit, on an image of the same shape: handy to try another change in the same spot.
- <kbd>Ctrl</kbd> + <kbd>Z</kbd> undoes the last mark.

## Versions

Each edit remembers which image it came from. Under the result, a strip shows the versions: the original, each edit after it and the versions made from the one that is open. Click one to open it. With Edit closed, <kbd>Ctrl</kbd> + <kbd>Z</kbd> goes back one version and <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> goes to the newest one made from it.

## With paint or without

**Paint** when the place matters: adding an object, removing one person out of three, changing one sign. You do not need to be precise, but cover the whole object, including its shadow. Outside the change, the pixels stay exactly as they were.

Without paint, the model redraws the whole image at about 1 megapixel and FramesUI brings it back to its size. The fine detail of a large photo returns when the drawing is still the same, as in a black and white version. When the model draws the scene again (a painting, an anime, snow everywhere), or the image has transparency, the result looks softer than your photo. Paint the place to keep the rest exactly as it was.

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
| Write | use **Text** (above) for exact words |

Something stayed behind? Name all of it: *remove the picture **and its frame**, leaving the bare wall*.

## Text

To write a word or a short phrase in the image (a sign, a shop window, a T-shirt, a cover):

1. Click **Text** next to the Edit button.
2. Paint where the text goes. Choose a place where text makes sense: a wall, a sign, a board, a shirt.
3. In the top field, type the exact text, up to 60 characters. It is written as you type it, with its accents and capitals, never translated.
4. Optional: in the field below, say how it looks: *neon sign*, *chalk on a blackboard*, *carved in wood*.

Image models often get letters wrong. If you have a text model that sees images (Qwen3-VL), FramesUI reads what came out and, when a letter is wrong, tries again with another seed, up to three times, and keeps the closest one. Under the result it tells you what it read. Without such a model, the text is written once and not checked.

If the text does not come out where you painted (a wooden sign in the middle of the sky, for example), FramesUI says so instead of returning the image unchanged.

## The model

Edit uses **FLUX.2 Klein 4B**, whose license (Apache 2.0) allows commercial use. The first time, it is a 9.3 GB download, or 4.1 GB if you already have Z-Image-Turbo. An edit takes about 10 seconds on a 16 GB card, and longer on large images.

## If nothing changes

FramesUI tells you when the result came out the same. Say it another way, or paint the place.
