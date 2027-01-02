---
description: The messages FramesUI can show, what each one means and how to get out of it.
---

# Troubleshooting

Find the message you saw. If it is not here, go to [Copy diagnostics](#copy-diagnostics).

## Installing

### Windows protected your PC

The installer is not signed yet. Click **More info**, then **Run anyway**. Only with the file from the [release page](https://github.com/joshsegatt/FramesUI/releases/latest).

### Not enough space to install

The first installation needs about 25 GB free. Free up space on the drive in the message and click **Try again**. To install on another drive, close FramesUI, set the Windows environment variable `FRAMES_HOME` to a folder there, such as `E:\Frames`, and open it again.

### Your graphics card is not supported

FramesUI needs an NVIDIA GeForce RTX or GTX, or an AMD Radeon RX 7000 or 9000. **Install anyway** runs on the processor, which takes minutes per image.

### Update your graphics card driver

The NVIDIA driver is older than the engine needs. Update it in the NVIDIA app or at [nvidia.com/drivers](https://www.nvidia.com/drivers), restart the computer and choose **Try again**. **Install anyway** goes ahead, but the engine only starts after the update.

### The installation stopped halfway

Click **Try again**, or open the app again. It continues from the step that was missing.

## Downloads

### Waiting for the connection

The internet dropped or the server stopped answering. Leave it: FramesUI tries again on its own for 10 minutes. After that, click **Download** and it continues from where it was.

### The file arrived corrupted

The file was damaged and was deleted. Click **Download** to get it again.

### There is not enough disk space

The message says how much is missing. [Remove a model](./models#remove) you do not use.

### Downloads are slow

FramesUI already uses several connections. If the speed stays far below what you pay for, check whether another program is downloading, try a cable instead of Wi-Fi, and test at another time: the servers also have busy hours.

## Generating

### The graphics card ran out of memory

In this order: close games and other programs that use the card, switch **Resolution** (or **Quality**, in the Video tab) to **Draft**, lower **Count** to 1, and choose **Economy** in **Settings → Performance**, under **Graphics card memory**.

### It is very slow

- The first generation after opening is always slower, because the model is loading.
- Check the label of the model. **Will be slow** means part of it is in the PC's memory.
- A game or a video editor sharing the card can make it many times slower.

### The engine stopped responding during the generation

Generate again: FramesUI turns the engine back on. If it happens every time, choose **Economy** and update your card's driver.

### Nothing changed in the image

The result of the edit came out the same. Say it another way, or paint the place. See [Edit](./edit).

### My text was not translated

Translation needs a text model. **Z-Image-Turbo**, **FLUX.2 Klein 4B** and **Krea-2** bring one. With none of them, click **Download the translator** next to the text field (4.9 GB); the button shows when the app is not in English. Then check in **Settings → General** if **Translate to English** is on.

### The workflow has a node the engine does not know

The workflow needs an extension. See [If nodes are missing](./comfyui-workflows#if-nodes-are-missing).

## The engine

### The engine did not start

Click **Try again**. If it repeats:

1. Restart the computer, to close anything stuck on the card.
2. Update your card's driver.
3. Use **Copy diagnostics** on the same screen and open an issue.

### Engine asleep, memory free

Not an error. After 10 idle minutes the engine closes to give the memory back, and it returns when you generate.

### The engine started without an extension

The extension stopped it from starting, so FramesUI turned it off. The notice leads to the reason, on the **Extensions** page. Remove it and install it again.

## The window

### This screen stopped working

Click **Reload**. Your images and chats are saved, and what was being generated continues and shows up in the History. If it happens again, open an issue with [Copy diagnostics](#copy-diagnostics): the error is in there.

## Copy diagnostics

In **Settings**, in the **This computer** card, and on the error screen, **Copy diagnostics** gathers the versions, your card and the latest errors. It leaves out your folder and your name, and nothing is sent: you paste it.

[Open an issue](https://github.com/joshsegatt/FramesUI/issues/new) with it, and say what you were doing when it happened.
