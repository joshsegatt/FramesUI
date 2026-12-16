---
description: See what each model file on your disk is for in FramesUI, download new ones and free up space safely.
---

# Models

Models are large, and their file names say little. The **Models** page shows each one with a readable name, who made it, its size, whether it fits on your card and which workflows use it.

![The Models page](/media/en/models.jpg)

## Categories

The page groups models by what they do: **Create image**, **Edit image**, **Video** and **Tools**. FramesUI decides this from the ready workflows that use each file, the same goals the [templates](./templates) gallery uses. **Other** holds files that no workflow uses yet. **Components** holds the pieces the models use (text encoders, VAE and LoRAs). They download with the models that need them.

Click a category to see only that one, or search by name, maker or file name.

## Maker and badges

Next to each model is the mark of the company that made it, such as Black Forest Labs, Qwen or Lightricks. A model with no mark is one whose file name does not say who made it.

The badges come from the file name:

- **FP8**, **INT8**, **FP16**, **BF16**, **4-bit** or **GGUF**: how the weights are stored. Smaller formats use less memory, sometimes with a small loss of detail.
- **Turbo** or **Distilled**: a fast version that makes an image in a few steps.

**In use** marks the model the **Image** tab is using now.

## Download

**To download** lists the ones you can get, with size and license notes. You can also do it from the model list on the **Image** tab, or from any [template](./templates).

Downloads use several connections and show the speed and the time left. If the internet drops, they go on by themselves when it comes back. **Cancel**, next to the progress bar, stops a download. If you cancel or close the app, click **Download** again and it continues from where it stopped.

## Remove

Open **More actions** (the **…** at the end of the row) and click **Remove**. FramesUI tells you which workflows will stop working and asks before deleting. The file does not go to the Recycle Bin: to use it again, you need to download it again.

Files that come from another installation appear in the list, but FramesUI never deletes them.

## Add a file you already have

Put it in the folder of its type, inside `data\models`:

| Type | Folder |
|---|---|
| Complete model (checkpoint) | `checkpoints` |
| Image or video model without the other parts | `diffusion_models` |
| Text encoder | `text_encoders` |
| VAE | `vae` |
| LoRA | `loras` |

::: warning Only use files you trust
Prefer `.safetensors`. Older formats, such as `.ckpt` and `.pt`, can carry code.
:::
