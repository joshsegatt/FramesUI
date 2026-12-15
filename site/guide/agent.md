---
description: Ask FramesUI in your own words. The Agent plans the steps with a model on your computer and shows them before anything runs.
---

# Agent

The **Agent** turns a request in your own words into steps in FramesUI. For example: "make it night, then remove the background", or "a red fox in the snow, 4 options". It plans with a text model on your computer, shows you the plan, and runs it only when you click.

## How to do it

1. Click **Agent** in the sidebar.
2. Write what you want, in any of the app's languages, and press **Enter**.
3. Read the plan. Each step says what it does and where it starts:
   - **from the open image**: the image shown above the text box, under **Working on**;
   - **from step 1**: the result of an earlier step.
4. Click **Run** to start, or **Cancel**.

The steps go to the queue like any other generation, and each result appears in the plan. Click a result to open it in the Image tab.

## What it can do

- Generate images (up to 4 at a time, in any format of the Image tab), with the model chosen in the Image tab.
- Make a video, or a video that starts from an image. This needs the video model; see [Video](./video).
- [Edit](./edit), [Upscale](./upscale), [Remove background](./remove-background), [Expand](./expand) and [Relight](./relight) an image.
- Chain these: each step can start from the result of the step before.

It writes the descriptions for the models in English, with more detail than you gave. Text in quotes stays as you wrote it.

## The image it works on

When you open the Agent, it works on the image that was in the Image tab. After a plan runs, it works on the last image it made. Click **×** next to **Working on** to stop using an image. Then it can only make new ones.

## Good to know

- The plan is made on your computer with a text model that comes with the image models (Qwen3-VL 4B or Qwen 3 4B). There is nothing to download, and nothing leaves your computer.
- A plan takes about a second to make.
- **Run plans without asking** skips the confirmation. Even then, the Agent can only create: it never downloads, deletes or changes settings.
- If you ask for something it can't do, it answers without steps.
- The conversation stays while the app is open, and closing the app clears it. Results stay in the [History](./data).
- Agents outside the app, like Claude Code, connect through [MCP](./agents).
