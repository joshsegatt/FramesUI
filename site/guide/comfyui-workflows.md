---
description: Open ComfyUI .json workflows and .png images in FramesUI, and use the models you already have from another installation.
---

# Open a ComfyUI workflow

FramesUI runs on [Frames Engine](./frames-engine), its own engine built on ComfyUI and kept in step with it. The workflows you already have, or find on the internet, open here.

## Open the file

Drag it into the **Workflow** tab, or press <kbd>Ctrl</kbd> + <kbd>O</kbd>. These work:

- the `.json` saved by the ComfyUI editor;
- the `.json` in API format;
- a `.png` image made in ComfyUI, with the workflow inside;
- a `.frames` file.

Subgraphs open as normal nodes, and nodes that were turned off stay out.

## If nodes are missing

Some workflows use nodes that do not come with the engine. FramesUI says which ones. When they are in the reviewed list, it offers **See extension**, and you install it from there. See [Extensions](./extensions).

FramesUI does not install packs outside that list, because they are programs that run on your computer. If a workflow needs one, look for a version of it without that node, or swap the node for one from the engine.

## If models are missing

Choose a file you have in the node's list, or download the one the workflow asks for and put it in the [folder of its type](./models#add-a-file-you-already-have).

## Use the models you already have

If you have another installation with models, you do not need to copy them. Create a file called `extra_model_paths.yaml` in the `Frames` folder (the one with `engine-frames` and `data` inside, such as `D:\Frames`), in the same format ComfyUI uses:

```yaml
my_models:
  base_path: E:\ComfyUI\models
  checkpoints: checkpoints
  diffusion_models: diffusion_models
  loras: loras
  text_encoders: text_encoders
  vae: vae
```

Open FramesUI again. The models show up in the lists, marked as coming from another installation, and FramesUI never deletes them.
