---
description: Upscale, remove the background from or edit every image of a folder at once with FramesUI.
---

# Batch

Runs one tool on every image of a folder: product photos that need a clean background, old pictures to upscale, a set that needs the same change.

## How to do it

1. Click **More** in the sidebar, then **Batch**, and click **Choose folder**. PNG, JPG and WEBP images go in, up to 2,000. Folders inside it are not read.
2. Pick the tool:
   - **Upscale**: 2x or 4x, with **More detail** or **Fast**, as in [Upscale](./upscale).
   - **Remove background**: a transparent PNG of each image, as in [Remove background](./remove-background).
   - **Edit**: write one change, in any language, and it is made in every image, as in [Edit](./edit).
3. Click **Start**. If the tool's model is not on your computer yet, the download button is there instead, with its size.

## Where the results go

To a new folder inside your [results folder](./data#where-your-results-are-saved): `Batches\<folder> - <tool>`. Each result is a PNG with the name of its original.

- Your original images are only read. They never change.
- Results of a batch do not go to the History, so hundreds of photos do not bury the rest.
- Doing the same folder again creates another folder. Nothing is replaced.

## While it runs

You see how many are ready, the current file, the last result and the time left, measured on the images already done. You can use the rest of the app: other requests take turns with the batch in the queue.

- **Stop** keeps what is ready. **Continue** picks up from there, even after you close FramesUI.
- An image that fails does not stop the others. The list at the end says which ones failed and why, and **Try the failed ones again** redoes only those.
- After 5 failures in a row, or with less than 2 GB free on the drive, the batch stops by itself and says why.

Images too large for the tool stay out, and the page says how many before you start: the result of **Upscale** can have up to 50 megapixels. A photo of 12 megapixels fits in 2x, not in 4x.
