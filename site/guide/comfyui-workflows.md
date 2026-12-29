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

Subgraphs open folded, as one node with its own fields, and you can [go inside](./node-editor#subgraphs). Notes, reroutes, Set and Get nodes and skipped or muted nodes open as they were, and so do the names and colors you gave to nodes, collapsed nodes and seeds set to `randomize`.

An update can add, move or remove fields of a node. When the file says which field each value belongs to, as the ones saved by recent ComfyUI versions do, every value goes to its own field, and a field that did not exist yet starts at its default.

A **Custom Combo** node opens with the list its author wrote. Write in the empty field at the end to add an option, or clear a field to remove it.

If the open workflow has changes, the file opens in a new tab.

## If nodes are missing

Some workflows use nodes that do not come with the engine. FramesUI says which ones. When they are in the reviewed list, it offers **See extension**, and you install it from there. See [Extensions](./extensions).

Three nodes of rgthree need no extension. **Seed** opens as a normal number, **Power Lora Loader** as one LoRA node per line (the ones that were off open skipped), and **Any Switch** as **First available**.

The nodes of mxToolkit need no extension either. **Seed** and the **Slider** nodes open as normal numbers (**Slider 2D** as two, X and Y), and **mxReroute** as a reroute. **Stop** becomes a plain connection: FramesUI tells you, and the workflow runs to the end without pausing there.

Use Everywhere needs no extension either. Its nodes send a value to other nodes with no visible wire, and FramesUI draws those connections when it opens the workflow, following the same rules (title, input, group, color and priority). The nodes that only send are gone after that, so a node you add later is connected by hand. When two of them send to the same input with the same priority, nothing is connected, as in the original: FramesUI marks the input as missing when you run.

A node the engine does not have keeps its values and connections. Saving the workflow does not lose them, and they fill in when you install the extension and open the workflow again.

FramesUI does not install packs outside that list, because they are programs that run on your computer. If a workflow needs one, look for a version of it without that node, or swap the node for one from the engine.

## If models are missing

Many workflows carry the address of each model they use. When one of them is not on your computer, FramesUI says how many and their size, and **Download** gets them into the right folder. Then the workflow runs as it is, with nothing to choose by hand.

Only `.safetensors` files from Hugging Face download from here. For the others, FramesUI lists the names: download each one and put it in the [folder of its type](./models#add-a-file-you-already-have), or choose a file you have in the node's list.

## Use the models you already have

If you have another installation with models, you do not need to copy them. On the **Models** page, under **Models from another program**, click **Choose folder** and pick where it is installed. See [Use the models of another program](./models#use-the-models-of-another-program).

For folders with other names, or spread over several disks, create a file called `extra_model_paths.yaml` in the `Frames` folder (the one with `engine-frames` and `data` inside, such as `D:\Frames`), in the same format ComfyUI uses:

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
