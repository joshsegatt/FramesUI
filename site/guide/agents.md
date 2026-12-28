---
description: Let AI agents on your computer, like Claude Code, Claude Desktop or Cursor, use FramesUI through MCP, with downloads and deletions always asking you first.
---

# Outside agents (MCP)

AI agents that run on your computer, such as Claude Code, Claude Desktop or Cursor, can use FramesUI through MCP (Model Context Protocol). An agent can generate images and videos, edit, upscale, remove backgrounds and make GIFs. It can also look at your results and find them in the history, and write short films for the [Studio](./director).

It is off until you turn it on.

## Turn it on

1. Open **Settings**, tab **MCP integrations**, and find **Outside agents (MCP)**.
2. Tick **Allow outside agents and the command line**. The same switch turns on the [`framesui` command](./cli).
3. Under **Connect an agent**, copy the setup:
   - **Claude Code**: run the line once in a terminal.
   - **Other apps (JSON)**: paste the block into the MCP settings of the app, for example `claude_desktop_config.json` for Claude Desktop or `mcp.json` for Cursor.
4. Start the agent again and ask it for something, for example *make three images of a red paper boat with FramesUI and show me the best one*.

The setup already has the paths of this computer in it. If FramesUI is closed when the agent needs it, it opens by itself.

## What the agent can do and what asks you first

| The agent asks to… | What happens |
|---|---|
| Generate, edit, upscale, remove a background, make a GIF | It runs. The request shows in the **Queue**, and the result goes to **History**, like yours |
| See models, workflows, the history, a result or a film | It runs |
| Write the script of a film | It is saved in the **Studio**, with the films you have. Nothing is drawn yet |
| Make the cast, the storyboard, the videos or the final cut of a film | It joins the queue, like yours, and runs on this computer. A shot you gave to a paid model waits for your click |
| Download a model or install an extension | A card asks you in FramesUI: **Allow** or **Don't allow** |
| Delete a result or a model, remove an extension | A card asks you first |
| Change a setting, like the memory mode | A card asks you first |

If nobody answers the card in 2 minutes, the request is not allowed. Settings that open or change FramesUI itself, like turning agents on, only work from the window.

**What agents did** in Settings lists the latest requests and how each one ended.

## Let the agent write a film

Ask for a film the way you would ask a screenwriter, for example *write a 20 second film about a lighthouse keeper with FramesUI*. The agent reads the rules of the Studio, writes the characters, the places and each shot, and sends the script to FramesUI. A script with a problem is not saved: the agent gets the list of what to fix.

The film then shows in the **Studio**. The agent can then make it, one step at a time: the cast (a sheet for each character and place), the storyboard (the first picture of each shot), the videos and the final cut. The FramesUI window does the work, the same way as when you click the button, even when it is minimized: each result is checked, and the agent sees the warnings and can ask for one picture or one video again. The version from before is kept. One film at a time, and not while you are making the same film or a paid video of it is on its way.

Open the film to see it, change it or carry on. An agent films only on this computer: it never uses a paid model, and a shot you gave to one starts only with your click. It cannot delete a film. **Cinema**, **Anime** and **Short drama** work this way; **Ad** and **Music clip** start from your photo or song, so they start in the window.

## Safety

- Nothing listens on the network. The agent talks to FramesUI through a Windows pipe on this computer.
- Only programs with the key in your Windows user folder can connect. The key never travels through the pipe: both sides prove they know it.
- What an agent reads, such as a result or a script, goes to the service that runs that agent.
- An agent only sees results from your history and your films. It cannot make FramesUI read other files.
- Turning agents off closes every connection and deletes the key. A setup copied before stops working until you turn agents on again.
