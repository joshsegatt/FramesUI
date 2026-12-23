---
description: Use FramesUI from any terminal with the framesui command, for scripts and batches, through the same queue and history as the window.
---

# Command line (CLI)

The `framesui` command uses FramesUI from any terminal. It can generate images and videos, upscale, remove backgrounds, edit and find results, which is useful for scripts and batches. Everything goes through the same queue, history and limits as the window: what you make in the terminal shows in the **Queue** and goes to **History**.

## Install it

1. Open **Settings**, tab **MCP integrations**.
2. Tick **Allow outside agents and the command line**.
3. Under **Command line**, click **Install the framesui command**.
4. Open a new terminal (PowerShell, Command Prompt or Windows Terminal) and type `framesui --help`.

The command goes into a folder that Windows already searches, so you do not need administrator rights. **Remove the command** takes it away, and uninstalling FramesUI removes it too.

If FramesUI is closed when you run a command, it opens by itself and the command waits for it.

## Commands

| Command | What it does |
|---|---|
| `framesui image "prompt"` | Generates images with an installed Image model |
| `framesui video "prompt"` | Generates a video with the Video tab model |
| `framesui upscale <file>` | Upscales 2x or 4x |
| `framesui cutout <file>` | Removes the background (transparent PNG) |
| `framesui edit <file> "change"` | Edits by saying what to change |
| `framesui history [text]` | Finds results, newest first |
| `framesui models` | Lists the Image models and what is missing |
| `framesui loras` | Lists your LoRAs; `*` marks the ones made for the model (`--model`) |
| `framesui status` | Engine state, video memory, queue and free disk |

`<file>` is an image on your computer (PNG, JPG or WEBP) or the name of a FramesUI result, like `Frames_00748_.png`.

### Options

| Option | Commands | What it does |
|---|---|---|
| `--model <name>` | image | The model, by name or part of it (`framesui models` lists them). Without it, the first one installed |
| `--lora <name[:strength]>` | image | A LoRA, by name or part of it, with a strength from 0 to 2 (1 without it). Repeat it to use several |
| `--format <ratio>` | image, video | `16:9`, `1:1`, `4:5`, `9:16` or `4:3` |
| `--count <1-4>` | image | How many images |
| `--seed <number>` | image, video | The same seed gives the same image again |
| `--draft` | image | Faster, lower quality |
| `--best` | image | Best result: makes 2 or 4 options and lists first the one a local vision model finds closest to the prompt (see [Best result](./prompts#best-result)) |
| `--negative "text"` | image, video | What to avoid |
| `--image <file>` | image, video | Start from an image (the first frame, for a video) |
| `--seconds <2-5>` | video | Length of the video |
| `--factor <2\|4>` | upscale | How much bigger |
| `--fast` | upscale | Real-ESRGAN: fast and light, instead of SeedVR2 |
| `--limit`, `--favorites`, `--kind image\|video\|audio` | history | Filter the search |
| `--out <folder>` | all | Copy the results to this folder |
| `--json` | all | Print JSON, for scripts |

## Examples

```powershell
framesui image "a red paper boat on a calm lake at dawn" --count 4 --format 4:5 --out boats
framesui upscale photo.jpg --factor 4
framesui cutout product.png --out cutouts
framesui edit portrait.jpg "make it night, with warm street lights"
framesui history "paper boat" --limit 5
```

In a script, `--json` gives each result with its path, model, size, seed and time:

```powershell
framesui image "a fox in the snow" --json | ConvertFrom-Json | ForEach-Object { $_.path }
```

While a command works, the terminal shows each step (waiting in the queue, loading the model, step 3 of 8). **Ctrl+C** cancels the request in FramesUI too, and the command ends with code 130.

### Text that comes from elsewhere

Use `-` in place of the prompt to read it from standard input:

```powershell
Get-Content prompt.txt | framesui image - --count 2
```

Do this when a script passes text it did not write, like a prompt from a file, a page or another program. Windows reads a `&` inside the command line of any `.cmd` command as the start of another command, even between quotes, and standard input never goes through that line.

## When something goes wrong

The command ends with a code a script can check:

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | FramesUI could not do it (the message says why, for example a model that is not installed) |
| 2 | The command was written wrong (the message says what) |
| 3 | No connection: the switch is off in Settings, or FramesUI did not open |

## What it does not do

The command never downloads, deletes or changes settings. Download models in FramesUI, and use the [outside agents](./agents) if you want an AI agent to ask for those, with a card in the window that you allow or not.

## Safety

The command talks to FramesUI the same way as the [outside agents](./agents): through a Windows pipe on this computer, with the key in your Windows user folder, and nothing listens on the network. Turning the switch off deletes the key, and the command stops working until you turn it on again.
