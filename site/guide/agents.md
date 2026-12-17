---
description: Let AI agents on your computer, like Claude Code, Claude Desktop or Cursor, use FramesUI through MCP, with downloads and deletions always asking you first.
---

# Outside agents (MCP)

AI agents that run on your computer, such as Claude Code, Claude Desktop or Cursor, can use FramesUI through MCP (Model Context Protocol). An agent can generate images and videos, edit, upscale, remove backgrounds and make GIFs. It can also look at your results and find them in the history.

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
| See models, workflows, the history or a result | It runs |
| Download a model or install an extension | A card asks you in FramesUI: **Allow** or **Don't allow** |
| Delete a result or a model, remove an extension | A card asks you first |
| Change a setting, like the memory mode | A card asks you first |

If nobody answers the card in 2 minutes, the request is not allowed. Settings that open or change FramesUI itself, like turning agents on, only work from the window.

**What agents did** in Settings lists the latest requests and how each one ended.

## Safety

- Nothing listens on the network. The agent talks to FramesUI through a Windows pipe on this computer.
- Only programs with the key in your Windows user folder can connect. The key never travels through the pipe: both sides prove they know it.
- An agent only sees results from your history. It cannot make FramesUI read other files.
- Turning agents off closes every connection and deletes the key. A setup copied before stops working until you turn agents on again.
