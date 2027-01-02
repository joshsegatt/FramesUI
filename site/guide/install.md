---
description: What you need to run FramesUI, how to install it on Windows or Linux, and what happens the first time it opens.
---

# Install

FramesUI installs like any app on Windows, and on Linux as an AppImage or a .deb package. The first time it opens, it also sets up the engine that makes the images, with no steps for you to follow.

## What you need

- **Windows 10 or 11**, 64-bit, or **Linux** on a 64-bit PC (see [Linux](#linux) below).
- A graphics card: **NVIDIA** GeForce RTX or GTX, or **AMD** Radeon RX 7000 or 9000. On NVIDIA, the driver must be version 580 or newer (525 for the GTX 900 and 1000 series). We have not been able to test on a GTX 900 or 1000 yet.
- About **25 GB of free space**. The engine takes close to 10 GB, and each image model takes 5 to 20 GB more.

You do not need Python, Git or anything else. FramesUI brings what it uses.

::: tip No supported card?
You can still click **Install anyway**. The engine then runs on the processor: it works, but takes minutes per image.
:::

## Install the app

1. Download `FramesUI-Setup` from the [latest release](https://github.com/joshsegatt/FramesUI/releases/latest).
2. Open it and follow the steps.

::: warning Windows protected your PC
The installer is not digitally signed yet, so Windows may show this screen. Click **More info**, then **Run anyway**. Only do this with a file you downloaded from the release page above.
:::

## Linux

Linux support is new (beta). Two packages come with each version:

- **AppImage**: download `FramesUI-<version>-x86_64.AppImage`, make it executable (`chmod +x FramesUI-*.AppImage`) and open it. It tells you when a new version is out, like on Windows, and updates when you click **Update**.
- **.deb** (Ubuntu, Debian, Mint, Pop!_OS): download it and install with `sudo apt install ./FramesUI-*.deb`. FramesUI appears in the app menu, and the `framesui` command is ready in the terminal. Updates come from the next `.deb`.

What the card needs on Linux:

- **NVIDIA**: the proprietary driver, so that `nvidia-smi` works in a terminal.
- **AMD** Radeon RX 7000 or 9000: the driver that comes with the system. FramesUI installs PyTorch with ROCm for you.

Without a supported card, the engine runs on the processor, and the top bar shows **Processor** instead of the card.

The engine, the models and everything you make go to `~/Frames`. To use another place, set `FRAMES_HOME` before opening FramesUI.

## The first time it opens

FramesUI checks your disk space and your card before downloading anything, and tells you if something does not match. Then it goes through four steps:

1. **Downloading the engine**
2. **Preparing Python**
3. **Installing PyTorch for your graphics card**, the largest one: up to 2 GB
4. **Installing the engine's libraries**

The screen shows how much is done, in GB and by step, and says when it is downloading and when it is writing to the disk. A scene made in FramesUI takes shape while you wait.

If the internet drops, it waits and goes on by itself. If you close the app in the middle, open it again and it continues from there.

## Where things are kept

The app goes to the folder you choose in the installer. The engine, the models and everything you make go to a folder called `Frames` on the drive with the most free space, such as `D:\Frames`. Updating or reinstalling the app does not touch it.

## Next

You have no model yet, and that is fine: [your first image](./first-image) takes care of it.
