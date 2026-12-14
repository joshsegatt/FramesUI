---
description: See what each model file on your disk is for in FramesUI, download new ones and free up space safely.
---

# Models

Models are large, and their file names say little. The **Models** page shows each one with a readable name, its size, whether it fits on your card and which workflows use it.

![The Models page](/media/en/models.jpg)

## Download

**To download** lists the ones you can get, with size and license notes. You can also do it from the model list on the **Image** tab, or from any [template](./templates).

Downloads use several connections and show the speed and the time left. If the internet drops, they go on by themselves when it comes back. If you cancel or close the app, click **Download** again and it continues from where it stopped.

## Remove

Click **Remove**. FramesUI tells you which workflows will stop working and asks before deleting. The file does not go to the Recycle Bin: to use it again, you need to download it again.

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
