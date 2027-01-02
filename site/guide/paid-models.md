---
description: Use GPT Image, Gemini, FLUX, Veo, Seedance and other paid models in FramesUI with your own OpenRouter account, with the price before each request.
---

# Paid models

FramesUI is free and runs on your computer. This page is optional: it uses the paid models of other companies, on **your own** [OpenRouter](https://openrouter.ai) account. You pay OpenRouter directly, at its prices. FramesUI charges nothing on top.

::: warning Here your data leaves your computer
The text you write and the photos or video you add on this page go to OpenRouter and to the company of the model you pick. The same happens to a [Studio shot you choose to film with a paid model](/guide/director#film-a-shot-with-a-paid-model). For the rest of the app, see [What can leave your computer](./data#what-can-leave-your-computer).
:::

## Connect

1. Click **More** in the sidebar, then **Paid models**, and click **Connect with OpenRouter**. Your browser opens on the OpenRouter page.
2. Sign in to your own account there and allow the connection. OpenRouter may email you a 6-digit code: type it on its page, never in FramesUI. Its page calls the app `localhost` and a number, which is FramesUI on this computer. The page suggests a spending limit of US$ 10 for this key; change it to what you want.
3. Go back to FramesUI. The top of the page shows what you spent this month and how much is left in the limit.

If you already have a key, open **I already have a key** and paste it. FramesUI only keeps it after OpenRouter accepts it.

## Make an image or video

1. Pick **Image** or **Video** and the model. Click the model to open the list, with a search.
2. Write the description. Models that accept photos show **Add photo**: references for an image, the first frame for a video. For an image you can pick several files at once, up to what the model takes: 3 to 16 in most of them, and the counter shows how many.
3. Read the price under the description and click the button.

### Follow a video of yours

With a **Gemini Omni** model, **Add video** sends an MP4 of up to 10 seconds and 20 MB as a reference. Say in the description what the new video should follow: the movement, the camera or the style. It takes the place of the first frame.

The other models on OpenRouter only take a video from a public web address. FramesUI does not put your video on the internet, so it does not offer it for them.

The price comes from OpenRouter's list:

- **Up to** or **About** a value: what the request should cost, from that list. With a reference video it may cost more, because the list has no price for sending one.
- **Charged by use**: the cost cannot be known before. If you used the model before, you see what your last one cost; the exact cost shows with the result.

Results go to the History like any other, with what each one cost. A video takes minutes: once accepted, you can close FramesUI, and it arrives when you open the app again.

A request that fails is never repeated by itself, so you are not charged twice without knowing. **Stop waiting** gives up on an image, but the provider may still charge for it. If the connection drops while a video request is being sent, sending the same request again within 24 hours does not order a second video. After that, FramesUI warns you first: check the activity of your OpenRouter account before you ask again.

Closing the window asks first when a paid image is on the way, or when a paid video is still being requested or saved, because you could pay for it and not receive it.

## How your key and data are protected

- The key is encrypted by the system (Windows DPAPI, or the keyring on Linux) and stays outside the folder of the backup. If the system has no safe place for it, FramesUI uses it only until you close the app.
- It is sent only to OpenRouter. It does not go to the screen, the log or **Copy diagnostics**.
- Every request asks OpenRouter for providers that do not train on your data. If none can run the model, the request is refused.
- Photos are redrawn before they leave, at up to 2048 pixels. The location, the camera and anything else saved in the file stay behind.
- A reference video leaves with only its picture and sound: the location, the dates, the device and the prompt saved in the file are erased from the copy that is sent, including what some cameras write between the frames. A video with a data track, like the GPS of an action camera, or that is not H.264 or H.265, is refused.
- Agents connected through MCP and the command line cannot use this page or spend from your account. In a film made with the built-in Agent, a paid model is used only if you choose it and accept the price.

**Disconnect** erases the key from this computer. To cancel it for good, also delete it on the [keys page of OpenRouter](https://openrouter.ai/settings/keys).
