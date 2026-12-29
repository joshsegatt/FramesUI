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

Downloads use several connections and show the speed and the time left. If the internet drops, they go on by themselves when it comes back. Cue is the progress bar of most downloads: where Cue is, is how much has arrived, and a sad Cue means the internet stopped. **Cancel**, next to the progress bar, stops a download. If you cancel or close the app, click **Download** again and it continues from where it stopped.

## Remove

Open **More actions** (the **…** at the end of the row) and click **Remove**. FramesUI tells you which workflows will stop working and asks before deleting. The file does not go to the Recycle Bin: to use it again, you need to download it again.

Files that come from another installation appear in the list, but FramesUI never deletes them.

## Add a model by link

Found a model or a LoRA on Hugging Face or Civitai? Copy the link of its page, or of the file, paste it under **Add a model by link** and click **Look at the link**. Nothing is downloaded yet. FramesUI shows what the site and the file say:

- the size, the license and the model it was made for;
- the activation words, when the author wrote them;
- on Civitai, whether the author allows selling the images;
- the type, read from the file itself. It decides the folder, and you can change it.

If the page has several files, choose one. Then click **Download**. It works like the other downloads: it continues where it stopped, and when the site publishes the file's checksum, FramesUI checks the file against it before using it.

Where to find it afterwards:

| Type | Where it appears |
|---|---|
| Complete model (checkpoint) | Model list of the **Image** tab |
| LoRA | **LoRAs**, in the **Advanced** settings of the **Image** and **Video** tabs |
| Image or video model without the other parts | **Workflow** tab, or the template that asks for that file |
| The others | **Workflow** tab |

A site can also send you here with an **Open in FramesUI** button, which opens `framesui://model?hf=author/model` (add `&file=path/in/the/repo.safetensors` for one file). The app opens this page with the model already looked up. It only accepts Hugging Face, and nothing is downloaded until you click **Download**. Works in the installed app, on Windows and with the `.deb` on Linux.

Some limits:

- Only `.safetensors` files, because the other formats can carry code. Models split into several parts are not supported either.
- Some files are only for people signed in to the site. FramesUI says so and does not ask for your account: click **Open page**, download it in your browser and put it in the folder below.
- A model with a new design may need a newer version of the engine to run.

## Use the models of another program

Already have models in ComfyUI, Forge, AUTOMATIC1111 or another program on this computer? You do not need to download or copy them.

1. At the bottom of the **Models** page, find **Models from another program** and click **Choose folder**.
2. Choose the folder where that program is installed, or its models folder.

The engine restarts and the models show up in the lists, marked as coming from another installation. FramesUI reads them where they are and never changes or deletes them. **Stop using** takes the folder out of the list and leaves the files alone.

A model kept in a folder inside the usual one works in the node editor, but a ready workflow may still ask to download it: it looks for the file directly in the folder of its type.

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

## Can I sell what I make?

It depends on the model. Next to the name, the page says **Commercial use**, **Commercial use with limits** or **Non-commercial**; hover over it to read the condition. LTX-2.3, for example, is free for those earning less than US$ 10 million a year.

The label comes from the file name and from what the maker's page said when we read it. A model without a label is one we have not read: check its page before using the result in paid work.
