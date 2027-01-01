<p align="center">
  <img src="build/icon.png" width="112" alt="FramesUI">
</p>

<h1 align="center">FramesUI</h1>

<p align="center">
  <b>AI images and video on your own computer.</b><br>
  Local by default, no subscription, no server queue: your graphics card does the work.
</p>

<p align="center">
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI-Setup.exe"><img alt="Download for Windows" src="brand/readme/download-windows.svg" height="48"></a>
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI.AppImage"><img alt="Download for Linux (beta)" src="brand/readme/download-linux.svg" height="48"></a>
</p>

<p align="center">
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest"><img alt="Latest beta version" src="https://img.shields.io/github/v/release/joshsegatt/FramesUI?style=flat-square&label=beta&labelColor=26262b&color=26262b"></a>
  <img alt="Windows 10 and 11 · Linux" src="https://img.shields.io/badge/Windows%2010%20and%2011%20%C2%B7%20Linux-26262b?style=flat-square">
  <img alt="NVIDIA and AMD cards" src="https://img.shields.io/badge/NVIDIA%20%C2%B7%20AMD-26262b?style=flat-square">
  <a href="LICENSE"><img alt="GPL-3.0 license" src="https://img.shields.io/badge/GPL--3.0-26262b?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://framesui.org/">Website</a> · <a href="https://joshsegatt.github.io/FramesUI/">Documentation</a> · <b>English</b> · <a href="README.pt-BR.md">Português (Brasil)</a>
</p>

<p align="center">
  <img src="site/public/media/en/home.jpg" alt="FramesUI home screen" width="100%">
</p>

---

## Download

**Documentation:** [joshsegatt.github.io/FramesUI](https://joshsegatt.github.io/FramesUI/)

**[Get the installer from the releases page](https://github.com/joshsegatt/FramesUI/releases/latest)** and open `FramesUI-Setup-<version>.exe`.

**Linux (beta):** the same page has an AppImage (`chmod +x` and open it; it tells you when a new version is out) and a `.deb` for Ubuntu and Debian (`sudo apt install ./FramesUI-<version>-amd64.deb`). See [Install on Linux](https://joshsegatt.github.io/FramesUI/guide/install#linux).

The first time it opens, FramesUI installs everything the engine needs (Python, PyTorch for your card and the libraries) and shows which step it is on. You do not need anything installed beforehand.

**What you need**

- Windows 10 or 11, 64-bit, or Linux on a 64-bit PC (beta).
- An **NVIDIA** (GeForce RTX or GTX) or **AMD** (Radeon RX 7000 or 9000) graphics card.
- About **25 GB free**: the engine takes close to 10 GB, and each image model 6 to 12 GB.

Before downloading anything, FramesUI checks your disk space and your card and tells you if something does not match. It still installs with other cards, but then it runs on the processor: it works, but takes minutes per image.

> **Windows warning during the beta.** The installer is not digitally signed yet, so Windows may show "Windows protected your PC". Click **More info → Run anyway**.

**Languages:** English, Português (Brasil), Español, Français, Deutsch, Русский, 简体中文 and 日本語. FramesUI starts in your Windows language; you can change it in **Settings**.

---

## What you can do

### Write and generate

No model yet? FramesUI suggests one that fits your card: one click downloads it and makes your first image. Downloads use several connections at once, show speed and time left, and pick up where they stopped if the internet drops. Found another one on Hugging Face or Civitai? Paste its link on the **Models** page.

Describe the image, choose the aspect ratio and click **Generate image**. Under each result you see the text and the model that made it; **Variation** generates again with everything the same and a new seed, and **Use settings** brings everything back to the panel. Click **Generate image** as many times as you like: requests wait in the **Queue**, where each one can be canceled. If you go do something else, Windows tells you when the queue is done.

<img src="site/public/media/en/result.jpg" alt="Result with text, model and actions" width="100%">

### Write in your language

The models understand English best, so FramesUI translates what you write before generating. It happens on your computer, with a text model that already comes with Z-Image-Turbo or Krea-2, and takes a few seconds. The result shows your text and the English one; what is between quotes stays as you wrote it. With **Improve prompt** on, the same model also turns a short prompt into a full description in the way each image model reads best (off by default; measured with the image quality test in `npm run eval:image`). With **Best result** on, it makes several options and a local vision model puts first the one closest to your prompt.

Which text model writes for the Agent, the Carousel and Studio depends on your card: **Settings → Performance → Text models** shows each one with its size and what it does, and you can download a lighter or a better one. Automatic uses the best one you have for your card. [How it works](https://joshsegatt.github.io/FramesUI/guide/your-card#text-models).

### Studio styles

Six styles (Editorial, Cinema, Product, Analog, Anime and Monochrome): each brings a ready-made example and adds what the picture needs (light, lens, finish). The pictures on the cards were generated by FramesUI itself.

<img src="site/public/media/en/styles.jpg" alt="Style cards" width="100%">

### Templates

More than 270 workflows from the engine, organized by goal: create image, edit image, video and tools. Each card says whether it **fits on your card**, will be slow or does not fit, and the ones you already have show up first. **Download all** gets the missing models in one go.

<img src="site/public/media/en/templates.jpg" alt="Template gallery" width="100%">

### Any workflow becomes a simple screen

**Use** opens the workflow in simple mode, with only the controls that matter (description, input images, format, duration and seed). The nodes are one click away, in **View nodes**.

<img src="site/public/media/en/simple-mode.jpg" alt="A template in simple mode" width="100%">

### History and favorites

Everything you generate stays in **History**, with no limit, and you find it by a word of the text or by the model. The star button shows only your **Favorites**. **Select** deletes several at once, or everything, to the Recycle Bin, and **Undo** brings them back. **Settings → General → Backup** copies all you made to a folder, to restore here or on another computer.

Each result is also saved, organized, in a folder you choose (by default `Pictures\FramesUI`): images, videos and GIFs in separate folders, one per month, with the date and the start of what you asked in the file name. Turn off automatic saving to keep only what you save with the **Save** button.

### Upscale

**Upscale** enlarges a result, or a photo of yours (drag it in or paste it), 2x or 4x by recreating the detail, and shows the original and the upscaled version side by side. The first time, it downloads the model that does it (3.7 GB). **Fast** uses Real-ESRGAN instead (67 MB): sharp in seconds on any card, the default on cards under 8 GB.

<img src="site/public/media/en/upscale.jpg" alt="Original and upscaled image side by side" width="100%">

### Edit

Open a result or a photo of yours, click **Edit** and say what to change: remove the bicycle, change the jacket to red, write something else on the sign. If you want, paint the place. What is outside the change keeps the exact pixels of the original. It takes about 10 seconds on a 16 GB card and uses FLUX.2 Klein 4B, whose license (Apache 2.0) allows commercial use. The download is 9 GB, or 4 GB if you already have Z-Image.

**Text** writes exact words where you paint (a sign, a shop window, a mug): a vision model reads what came out and tries again when a letter is wrong. **What changed** lights up the area an edit touched, and **Last painting** paints the same place again.

### Remove the background

**Remove background**, in the actions of a result or of a photo of yours, cuts out the subject and saves a transparent PNG. It takes about a second; the first time, it downloads the model (410 MB). **New background** then puts a color, the original background blurred like a phone's portrait mode, or a place you describe behind it, with the subject's own pixels kept.

### Expand and Relight

**Expand** adds more scene around an image, in a new format (square, vertical, widescreen) or with more space, and keeps the original pixels in the middle. **Relight** makes the same image with other lighting: golden hour, night, neon, studio, or one you describe. Both use FLUX.2 Klein, the model of Edit, and take a few seconds.

### Compare models

Under **Compare models**, in the **Image** tab, pick up to three more of your models. **Generate** makes the same prompt in each one, with the same seed, and shows the results side by side with the time each model took. Every result also goes to History.

### References

Add up to four photos under **References**, in the **Image** tab, and say what to keep from each: the person, the style or the product. FLUX.2 Klein generates a new image that keeps them, such as the same person in another scene or your product in an ad.

### Guide from a photo

In the **Image** tab, with Z-Image Turbo, choose a photo under **Guide from a photo** and the new image follows its **Outline**, its **Depth** or the **Pose** of the people in it. The panel shows what the image will follow before you generate.

### Video

Text to video and image to video with Wan 2.2 or, with sound, LTX 2.3, in widescreen, vertical or square; Causal Forcing makes a fast 480p image-to-video draft. A first frame becomes the start of the video. **Make GIF** turns a video into an animated GIF or WebP, without sound, to share anywhere.

<img src="site/public/media/en/video.jpg" alt="Generated video" width="100%">

### Node editor

For those who want to build their own workflow: node search, groups, undo and redo, copy and paste, run up to a node, a queue with thumbnails and the time each node took. It opens ComfyUI `.json` workflows (including the ones inside `.png` images) and saves in the `.frames` format. It stays light even with hundreds of nodes (there is a performance test with 315).

<img src="site/public/media/en/editor.jpg" alt="Node editor" width="100%">

### Your models, without mystery

Everything on your disk, by what it does (create, edit, video, tools), with the mark of the company that made it, a readable name, size, whether it fits on the card and which workflows use each file. Badges from the file name say how the weights are stored (FP8, INT8) and which models are fast versions. Before you remove one, FramesUI tells you what will stop working.

<img src="site/public/media/en/models.jpg" alt="Models page" width="100%">

### Reviewed extensions

Community node packs, only from a curated list and in a reviewed version. FramesUI checks the code every time the engine starts and protects your card's PyTorch during installation.

<img src="site/public/media/en/extensions.jpg" alt="Extensions" width="100%">

### Batch

One tool on every image of a folder: **Upscale**, **Remove background** or the same **Edit** in all of them. Results go to a new folder with the original names, and the originals never change. You see how many are ready and the time left, can stop and continue later (even after closing the app), and an image that fails does not stop the others. [How it works](https://joshsegatt.github.io/FramesUI/guide/batch).

### Paid models

Optional: GPT Image, Gemini, FLUX, Seedream, Veo, Seedance and dozens more, on your own [OpenRouter](https://openrouter.ai) account. You see the price before each request and what each result cost. The key is encrypted by the system and cannot be used by outside agents or the command line, every request asks for providers that do not train on your data, and photos go without their location and camera data. FramesUI charges nothing on top. [How it works](https://joshsegatt.github.io/FramesUI/guide/paid-models).

### Sound

**Talking photo**: a photo and an audio become a video where the person speaks or sings it, with the lips following (LTX-2.3), up to 10 seconds at a time. **Music**: a whole song from a style and your lyrics, or an instrumental, from 10 seconds to 4 minutes (ACE-Step 1.5). Songs go to the History like the rest, and any of them can be sung by a photo. [How it works](https://joshsegatt.github.io/FramesUI/guide/sound).

### Carousel

Instagram posts with up to 20 slides, from a topic to the files you upload, with 9 ready-made templates (quiet luxury, bold poster, Swiss grid, warm paper, vintage newspaper, grainy film, midnight tech, neo-brutalist and agency) or a style picked from the topic. The local text model plans the slides (the hook on the cover, layouts such as list, step by step, big number and comparison, a call to action at the end, a typeface for the topic, the caption and up to 5 hashtags); FLUX.2 Klein makes the pictures, all in the look of the cover you pick from 4 options, or as one continuous panorama across the slides; the local vision model checks each slide against the cover and remakes the one that looks different; and FramesUI writes the text on them with your brand kit (colors, typeface and logo), so the letters are always right and stay editable. You see the post as it shows on a phone, and export `01.jpg`, `02.jpg`… in 1080×1350 with the caption, in a folder or one `.zip`. Any slide can become a short silent video with LTX-2.3, with its text on every frame. Safety rules run on your computer: unsafe topics are declined, a photo of a person needs their consent, and every file carries the "made with AI" mark Instagram reads. [How it works](https://joshsegatt.github.io/FramesUI/guide/carousel).

### Director (beta)

A short film from one idea, shot by shot, on your computer, in **Studio**, the outlined tab at the top with five studios: **Cinema**, **Anime**, **Short drama** (characters who talk, with voice and lips in sync), **Ad** (from one photo of your product) and **Music clip** (your song, with a singer who sings it). The local text model writes the script (characters, places and each shot with its framing, camera move and seconds); FLUX.2 Klein draws a three-view sheet of each character and a picture of each place, which you approve before any video; then the first frame of each shot, with the sheets as references, checked by the local vision model against the cast; Wan 2.2 turns each frame into video with its camera move (LTX-2.3 when the shot has a voice or a song), and a shot that continues starts on the last frame of the one before; FramesUI joins the shots into the film, and in Anime and Short drama it edits them: held drawings, impact frames and sound effects in a fight, cuts on the words, reactions and captions in a drama. Each film opens on a desk where the shots are cards you drag to reorder, link as a cut or a continuation, and edit one by one, with the timeline below. Every character has a locked profile (face, skin, eyes, hair, body, hands, outfit, feet and movement) that goes into every frame, video and check, and you can save characters and places to bring them into other films with @. Pick the look of the whole film by its picture (golden hour, noir, neon night and five more), and the camera move and framing of each shot from a grid of clips the same video model made. Set the camera, the lens and the light of the film, the angle of each shot and what each character feels. If you want, a shot can be filmed by a paid model, such as Muse Video 2, on your own OpenRouter account, with the price before you confirm. Vertical 9:16 or horizontal 16:9, up to 30 seconds (60 in a short drama), with a soundtrack if you want one. [How it works](https://joshsegatt.github.io/FramesUI/guide/director).

### Agent

Ask in your own words: "make it night, then remove the background", or "a red fox in the snow, 4 options". The **Agent** plans the steps with a text model on your computer, shows them to you, and runs them only when you confirm. It can generate, edit, upscale, remove backgrounds, expand, relight and make videos, and chain one step into the next. It understands requests written in a hurry (typos, slang, mixed languages), remembers the conversation ("now in watercolor", "upscale the second one"), picks the format from what the image is for and asks a short question only when you give it nothing to work with. You watch it work: the answer is written live, each step shows the engine's preview, and with Qwen3-VL it looks at your image before planning and checks the results after. It can also look up real places and people on Wikipedia, off until you turn it on; only the search words leave your computer. [How it works](https://joshsegatt.github.io/FramesUI/guide/agent).

### Outside agents (MCP)

AI agents on your computer, like Claude Code, Claude Desktop or Cursor, can generate, edit and look at your results through MCP. It is off until you turn it on in Settings, nothing listens on the network, and downloads, deletions and setting changes always ask you in the window first. [How to connect one](https://joshsegatt.github.io/FramesUI/guide/agents).

### Command line

The `framesui` command uses FramesUI from any terminal, for scripts and batches: `framesui image "a red paper boat on a lake" --count 4 --out boats`, `framesui upscale photo.jpg`, `framesui cutout photo.jpg`, `framesui edit photo.jpg "make it night"`, `framesui history fox --json`. It goes through the same queue, history and limits as the window, shows each step while it works, and installs from Settings with one click. [How to use it](https://joshsegatt.github.io/FramesUI/guide/cli).

---

## Made for your card

- **Memory mode**: Automatic, Economy (fp8 weights, half the memory) or Maximum quality. Cards with up to 8 GB start in Draft and Economy.
- **Fits on the card**: the label on each model and workflow comes from the real memory of your card and your PC.
- **An engine that sleeps**: after 10 idle minutes it closes and gives back the PC's and the card's memory. It returns on its own when you generate.
- **Live footer**: card, video memory in use, queue and free space.

### Help us test your card

FramesUI was tested on an AMD Radeon RX 9070 and on an NVIDIA GeForce RTX 5070 Ti, both with 16 GB. If you have another card, above all one with 8 to 12 GB, **[tell us how it ran](https://github.com/joshsegatt/FramesUI/issues/new?template=tested-on-my-card.yml)**: it takes two minutes.

## Privacy

- Everything runs on your computer. The engine only listens on `127.0.0.1`, and your images, videos and texts stay on the PC. There are three exceptions, all off until you turn them on: **Paid models** (what you write and add goes to OpenRouter and to the company of the model), **Wikipedia** for the Agent (only the search words) and **outside agents** through MCP (the agent can read your History and see previews of the results; if its model runs online, that goes to the company behind it).
- FramesUI uses the internet to download the engine, the models you choose and the updates (checked on GitHub). When you paste a model link, it reads that page on Hugging Face or Civitai. Some extension nodes download models from Hugging Face when you use them; the Extensions page says which ones.
- **Copy diagnostics** (in Settings and on the error screen) gathers versions, card and the latest errors, without your folder or your name. Nothing is sent: you paste it wherever you like.

## Updates

FramesUI checks the versions published here on GitHub, when it opens and every few hours, and tells you when there is a new one. Downloading it is your click, unless you turn on **Update by itself** in Settings; then **Restart and update** installs it. History, models and extensions live in the data folder and are not lost.

## Shortcuts

| Where | Shortcut | What it does |
|---|---|---|
| Image and Video | `Ctrl + Enter` | Generates |
| Image and Video | Drag a photo in, or `Ctrl + V` | Opens the photo (in Video: first frame) |
| Node editor | `Ctrl + Enter` | Runs (again: joins the queue) |
| Node editor | `/` or double-click on the background | Node search |
| Node editor | `Ctrl + Z` / `Ctrl + Y` | Undo / redo |
| Node editor | `Ctrl + C` / `Ctrl + X` / `Ctrl + V` / `Ctrl + D` | Copy, cut, paste, duplicate |
| Node editor | `Ctrl + A` / `Ctrl + G` | Select all / group |
| Node editor | `Shift` + drag on the background | Area selection |
| Node editor | `Ctrl + O` / `Ctrl + S` | Open / save workflow |

## How it works

FramesUI is the shell: an Electron app with its own interface and node editor. The generation is done by **[Frames Engine](https://github.com/joshsegatt/frames-engine)**, FramesUI's own engine: a fork of **[ComfyUI](https://github.com/Comfy-Org/ComfyUI)** that follows its releases, with a few listed changes and its own nodes, at a pinned version. FramesUI installs the engine in a data folder (on the disk with the most space), starts it only on this computer and talks to it through the local API.

## For developers

```powershell
npm install
npm start            # opens the app (installs the engine the first time)
npm test             # tests
npm run typecheck    # types
npm run verify       # opens the real app, generates images and saves screenshots in .verify/
npm run verify:first # first image, large history and notifications, in a separate data folder
npm run verify:lang  # goes through every language in the real app
npm run verify:agent # the Agent in the real app: plan, confirm, run
npm run verify:cloud    # paid models against a fake OpenRouter on this PC: key, price, double click, failures, closing the app
npm run verify:batch    # a folder of images through Upscale, Remove background and Edit, stopping, closing and failing on the way
npm run verify:sound    # a song, a photo that sings it, files from the computer and the refusals, in the real app
npm run verify:montage  # the edit of a fight and of a drama in the real app: cuts, captions, no flashes, and an engine without the editing nodes
npm run verify:studios  # one film in each of the other studios, from the idea to the final sound, in the real app
npm run verify:carousel # brand kit, a 10-slide carousel with the look check, folder and .zip export, and a panorama, in the real app
npm run eval:director # the script of 13 film ideas in 7 languages; --studio all for the other studios; with --film, one whole film through the engine
npm run eval:agent   # how often the local model plans right (150 requests in 8 languages)
npm run eval:lips    # how closely the lips follow the audio, against controls (-- --voices <folder of .wav>)
npm run eval:talk    # the lines of a short drama: heard back, and no words burned into the picture
npm run eval:music   # the songs: time, silence, clipping and how much of the lyrics is heard back
npm run bench        # node editor performance with 315 nodes
npm run dist         # Windows installer in release/ (publishes nothing)
```

How the code is put together: [`docs/architecture-en.md`](docs/architecture-en.md). The full notes and project rules are in Portuguese: [`docs/architecture.md`](docs/architecture.md).

### Translations

The text in the code is English, and each language is one file in [`src/locales`](src/locales). Found a sentence that sounds off in your language? Fix it in that file and open a pull request. `npm test` checks that nothing is missing.

## People who helped

FramesUI is better because of them. Thank you!

| Who | What they did |
|---|---|
| [<img src="https://github.com/AyushPaul26.png?size=80" width="40" alt=""><br>AyushPaul26](https://github.com/AyushPaul26) | Wrote the tests for selecting part of a photo by clicking or describing it. ([#174](https://github.com/joshsegatt/FramesUI/pull/174)) |
| [<img src="https://github.com/sogav21.png?size=80" width="40" alt=""><br>sogav21](https://github.com/sogav21) | Put the keyboard shortcuts on [one page of the guide](https://joshsegatt.github.io/FramesUI/guide/shortcuts). ([#178](https://github.com/joshsegatt/FramesUI/pull/178)) |
| [<img src="https://github.com/epangar.png?size=80" width="40" alt=""><br>epangar](https://github.com/epangar) | Made the project say which version of Node.js it needs. ([#195](https://github.com/joshsegatt/FramesUI/pull/195)) |
| [<img src="https://github.com/Brilliancoder.png?size=80" width="40" alt=""><br>Brilliancoder](https://github.com/Brilliancoder) | Fixed a test that failed at random on busy computers. ([#203](https://github.com/joshsegatt/FramesUI/pull/203)) |
| [<img src="https://github.com/techkayacodes.png?size=80" width="40" alt=""><br>techkayacodes](https://github.com/techkayacodes) | Kept text in German, Russian and Japanese quotation marks from being translated by mistake. ([#251](https://github.com/joshsegatt/FramesUI/pull/251)) |
| [<img src="https://github.com/justahumanbuddy.png?size=80" width="40" alt=""><br>justahumanbuddy](https://github.com/justahumanbuddy) | Added a test that protects the gradients in GIFs. ([#252](https://github.com/joshsegatt/FramesUI/pull/252)) |
| [<img src="https://github.com/surya57596.png?size=80" width="40" alt=""><br>surya57596](https://github.com/surya57596) | Added the Kolors and LongCat icons to the Models page. ([#269](https://github.com/joshsegatt/FramesUI/pull/269)) |

Want to be on this list? Pick one of the [open issues](https://github.com/joshsegatt/FramesUI/issues), most of which need no graphics card, and read [how to contribute](CONTRIBUTING.md).

FramesUI is free. If it is useful to you, you can [support the project](https://github.com/sponsors/joshsegatt).

## License and credits

FramesUI is free software under the **[GPL-3.0](LICENSE)**.

- Engine: [Frames Engine](https://github.com/joshsegatt/frames-engine) (GPL-3.0), a fork of [ComfyUI](https://github.com/Comfy-Org/ComfyUI) (GPL-3.0), by comfyanonymous and contributors.
- Node editor: [React Flow](https://github.com/xyflow/xyflow) (MIT).
- Icons: [Phosphor Icons](https://phosphoricons.com) (MIT).
- Font: [Geist](https://vercel.com/font) (SIL OFL 1.1).

The license covers the code. The FramesUI name and logo are not part of it: a modified version needs a name and a logo of its own.

Full notices in [`NOTICE.md`](NOTICE.md).
