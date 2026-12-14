---
description: Build and run your own workflows in the FramesUI node editor, with search, groups, queue and shortcuts.
---

# Node editor

The **Workflow** tab shows what happens behind a generation: each box is a step, and the lines carry the result from one to the next. You never need it to make images. It is there when you want to change how they are made.

![The node editor with a workflow open](/media/en/editor.jpg)

## Start from something that works

Open any result, click **⋯** and then **Open in Workflow**. You get the exact workflow that made it, with the same text and seed. **Default workflow** brings a simple one.

## Build

- Press <kbd>/</kbd> or double-click the background to search for a node.
- Drag from a dot on the right side of a node to a dot on the left side of another. Only dots of the same type connect, and the colors help.
- Select some nodes and press <kbd>Ctrl</kbd> + <kbd>G</kbd> to group them.

## Run

Press **Run**, or <kbd>Ctrl</kbd> + <kbd>Enter</kbd>. Each node shows how long it took, and the ones that did not change are reused from the previous run. **Run up to here** runs only what a node needs, which saves time while you adjust it.

Run again while one is going and it joins the queue, with a thumbnail of each.

## Save

<kbd>Ctrl</kbd> + <kbd>S</kbd> saves a `.frames` file. You can also open the `.json` files and images of ComfyUI: see [Open a ComfyUI workflow](./comfyui-workflows).

## Shortcuts

| Shortcut | What it does |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | Run, or join the queue |
| <kbd>/</kbd> or double-click | Search for a node |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Y</kbd> | Undo / redo |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> / <kbd>D</kbd> | Copy / cut / paste / duplicate |
| <kbd>Ctrl</kbd> + <kbd>A</kbd> | Select all |
| <kbd>Ctrl</kbd> + <kbd>G</kbd> | Group |
| <kbd>Shift</kbd> + drag | Select an area |
| <kbd>Ctrl</kbd> + <kbd>O</kbd> / <kbd>S</kbd> | Open / save |
