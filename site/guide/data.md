---
description: Where FramesUI keeps images, models and settings, how updates work, and what does and does not leave your computer.
---

# Updates and your data

Your images, videos, texts and models stay on your computer, unless you turn on one of [three options](#what-can-leave-your-computer). Here is where, and what the app does on its own.

## Updates

FramesUI looks for a new version when it opens and every few hours, and tells you at the top when one is out. Click that notice to open **Settings**, and there **Update** to download it, **What's new** to read about it, or **Skip this version**. Once downloaded, it installs when you close the app, or right away if you click **Restart and update**.

To have it done for you, turn on **Update by itself** in **Settings → General → Updates**. If an update breaks something for you, **Go back** in the same place returns to the version before, and FramesUI stops updating by itself. Your results and settings stay.

Coming from **Frames**? It is the same app with a new name. Your history, models and settings stay where they were, and so does the `Frames` folder.

## Where your results are saved

Besides the History, every result goes to a folder of yours, organized:

- **Images**, **Videos** and **GIFs** in separate folders, and inside each one a folder per month (2026-12).
- Each file is named with the date, the time and the start of what you asked: `2026-12-16 14-03-22 a red fox in the snow.png`.
- By default the folder is `Pictures\FramesUI`. In **Settings → Where your results are saved**, **Change folder** picks another one, on any disk; **Open folder** opens it.
- **Save every result automatically** is on by default. Turn it off to keep only what you choose: then each result has a **Save** button. A saved result shows **Saved** next to its details (click it to see the file in its folder).
- **One folder per month** can be turned off, to keep each type in a single folder.
- Results from before go to the folder at once with **Save the N results from before**.
- A saved result is a copy, so it takes space of its own. The exception is a video with no prompt inside, when this folder is on the same disk as the [data folder](#the-data-folder). The copy has no prompt or nodes inside, so you can share it; the one in the History keeps them. Its name still starts with the first words of what you asked: rename it if you do not want that seen.
- To take the prompt and the nodes along, turn on **Keep the prompt and the nodes inside the copies**. With it on, no video takes extra space on that same disk.
- Deleting a result from the History does not delete it from your folder: that file is yours. When you delete several at once, you can choose to delete the copies too.
- A [batch](./batch) saves its results to `Batches`, inside the same folder.
- Carousels are exported to `Carousels`, inside the same folder, each one in a folder with its title.

## The data folder

It is called `Frames` and sits on the drive that had the most free space when you installed. It stays there, even if another drive later has more free space:

| Folder | What is inside |
|---|---|
| `data\output` | Everything you make, as FramesUI uses it (History, thumbnails, tools) |
| `data\models` | The models |
| `data\input` | Photos you used as a starting point |
| `data\logs` | The app's log |
| `engine-frames` | The engine ([Frames Engine](./frames-engine)). Do not change files here |
| `engine` | Only if you updated from a version before Frames Engine: the previous engine, kept in case Frames Engine does not start on your computer. Do not change files here |

To use another place:

1. Close FramesUI and create the new folder, such as `E:\Frames`.
2. Move the `data` folder into it. It has your images and models.
3. Set the Windows environment variable `FRAMES_HOME` to the new folder.
4. Open FramesUI. It installs the engine there again, and your history and models are already in place.

Then you can delete the old folder.

## History

**History** has no limit, and the search finds results by text or by model. Next to it, two filters narrow the list by type (images, videos, GIFs, edits) and by date.

**Delete** sends the file to the Recycle Bin, with the starting photo if nothing else uses it. For about 15 seconds after that, **Undo** brings it back to the History, in the same place.

To delete several, click **Select** in the History:

1. Click the images you want. **Shift**+click selects everything in between, and **Select all** takes everything the search found, or the whole History when there is no search.
2. Click **Delete**. FramesUI tells you how many there are, how many are favorites and how many are used in a carousel or film.
3. The copies in your results folder stay, unless you turn on **Also delete the copies in my results folder**.

Once the **Undo** message is gone, you can still restore the files from the Recycle Bin, but they do not come back to the History. A file that is open in another program stays, and FramesUI tells you.

![The History page](/media/en/history.jpg)

## Backup

In **Settings → General → Backup**:

- **Back up** copies what you made to a folder you choose, such as one on an external drive: the History with its images and videos, Agent chats, carousels, films, saved elements, your brand kit and settings. It creates a normal folder named `FramesUI backup` with the date, and you can open the files in it.
- **Restore…** asks for that folder, tells you what is in it and adds it to what is already on this computer. Nothing is replaced or deleted, and restoring the same backup twice does not duplicate anything. FramesUI keeps up to 20 Agent chats: the ones already here stay, and the newest from the backup fill the remaining places. The language and writing settings become the ones in the backup.

Use it to move to a new computer: back up on the old one, install FramesUI on the new one and restore.

Models and the engine are not included, because they can be downloaded again. Workflows open in the editor are not included either: save them to a file.

## What uses the internet

- The engine, the first time.
- The models you choose to download. When you paste a model link, FramesUI reads that page on Hugging Face or Civitai.
- The check for new versions, on GitHub.
- Some extension nodes, which download models from Hugging Face. The **Extensions** page says which ones.

None of these sends what you write or make. The engine only answers to your own computer.

## What can leave your computer

Three options send something out. All three are off until you turn them on:

- **[Paid models](./paid-models)**: the text you write and the pictures or video you add for a paid image or video go to OpenRouter and to the company of the model. The same happens to a [Studio shot you film with a paid model](./director#film-a-shot-with-a-paid-model).
- **[Wikipedia](./agent#wikipedia)**, for the Agent: only the search words go out, to the English Wikipedia.
- **[Outside agents](./agents)**, such as Claude Code or Cursor: the agent can search your History, read what you wrote there and see a preview of a result. If its model runs online, what it reads and sees goes to the company behind it.

## Uninstall

Uninstall FramesUI from Windows, like any app. The `Frames` folder stays, with your images and models. Delete it yourself if you want the space back.
