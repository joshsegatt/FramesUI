# Security

## Supported versions

Only the [latest version](https://github.com/joshsegatt/FramesUI/releases/latest) gets fixes. The installed app tells you when there is a new one, and you choose when to download it, unless you turn on updating by itself in Settings.

## Reporting a vulnerability

**Please do not describe the problem in a public issue.** Use [Report a vulnerability](https://github.com/joshsegatt/FramesUI/security/advisories/new): only the maintainer sees what you write there.

It helps to have ready: the version, the system, what an attacker could do, and the steps to reproduce it.

FramesUI is made by one person. You will get an answer as soon as possible, and credit in the release notes if you want it.

## What matters most

- Code that runs from an opened workflow, image or model file.
- A node pack that runs without being on the reviewed list, or with code different from the reviewed one.
- Another program or web page reaching the engine, or the tools offered to agents (MCP) and to the command line, without permission.
- The key of a paid-models account leaving the computer or being readable by others.
- A download that is accepted without matching the file that was expected.

A problem in a node or in the engine itself can also exist in [ComfyUI](https://github.com/Comfy-Org/ComfyUI): if it does, please tell them too.
