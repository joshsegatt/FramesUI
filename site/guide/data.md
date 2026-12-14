---
description: Where FramesUI keeps images, models and settings, how updates work, and what does and does not leave your computer.
---

# Updates and your data

Your images, videos, texts and models stay on your computer. Here is where, and what the app does on its own.

## Updates

FramesUI looks for a new version when it opens and every few hours. It downloads in the background and shows **Restart and update** at the top. Click when it suits you.

Coming from **Frames**? It is the same app with a new name. Your history, models and settings stay where they were, and so does the `Frames` folder.

## The data folder

It is called `Frames` and sits on the drive that had the most free space when you installed:

| Folder | What is inside |
|---|---|
| `data\output` | Everything you make |
| `data\models` | The models |
| `data\input` | Photos you used as a starting point |
| `data\logs` | The app's log |
| `engine` | The engine. Do not change files here |

To use another place:

1. Close FramesUI and create the new folder, such as `E:\Frames`.
2. Move the `data` folder into it. It has your images and models.
3. Set the Windows environment variable `FRAMES_HOME` to the new folder.
4. Open FramesUI. It installs the engine there again, and your history and models are already in place.

Then you can delete the old folder.

## History

**History** has no limit, and the search finds results by text or by model. **Delete** sends the file to the Recycle Bin.

![The History page](/media/en/history.jpg)

## What uses the internet

- The engine, the first time.
- The models you choose to download.
- The check for new versions, on GitHub.
- Some extension nodes, which download models from Hugging Face. The **Extensions** page says which ones.

Nothing you write or make is sent anywhere. The engine only answers to your own computer.

## Uninstall

Uninstall FramesUI from Windows, like any app. The `Frames` folder stays, with your images and models. Delete it yourself if you want the space back.
