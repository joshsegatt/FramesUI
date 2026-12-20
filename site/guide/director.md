---
title: Director
description: Make a short film in FramesUI from one idea, with a script in shots, a fixed cast, a storyboard you approve and one video per shot, all on your computer.
---

# Director

A short film from one idea, made shot by shot on your computer. The text model writes the script, FLUX.2 Klein draws the cast and the first frame of each shot, Wan 2.2 turns each frame into video, and FramesUI joins the shots. Nothing runs before you click, and you approve each step before the next one.

The Director lives in **Studio**, the outlined tab next to **Image**, **Video** and **Workflow** at the top. It is in beta: films up to 30 seconds, without sound. **Cinema** is the studio ready today; **Anime**, **Short drama** and **Ad** show *Coming soon*.

## How to do it

1. Click **Studio** at the top, then the **Cinema** card.
2. Write what the film is about, for example *a lone astronaut finds a glowing door in the desert and steps through it*. Pick the **Format** (**Vertical 9:16** for reels, **Horizontal 16:9**) and the **Length** (10, 15, 20 or 30 seconds).
3. Click **Write the script**. You get the title, the story in one sentence, the **Look** of the whole film (film stock, colors, light, era), the characters, the places and the shots. Each shot has its **Framing**, **Camera** move, **Seconds** and what happens in it. Change anything you want, or remove a shot.
4. Click **Make the cast**. Each character gets a sheet with three views (front, three-quarters and side) and each place a picture with nobody in it. If one is not right, change how it looks and click **Redo**. They are the reference of every shot, so this is the moment to get them right.
5. Click **Make the storyboard**. Each shot gets its first frame, with the cast sheets and the place as references. FramesUI checks each frame against the sheets (see [Checking the cast](#checking-the-cast)). Click **Redo the frame** on any shot you do not like.
6. Click **Film the shots**. Each frame becomes a video with the camera move of its shot. **Redo the video** makes one shot again without touching the others.
7. Click **Assemble the film**. The shots are joined in order into one video. The film, every shot, frame and sheet are in the [History](/guide/data), and the film is saved like any video.

Your films are listed under **Your projects** on the Studio page, with a picture of each one and *Film ready* when it is assembled: open one to continue where you stopped. **← Studio**, above the title, takes you back there.

## How the shots stay together

- **The cast comes first.** Every character and place is described once, with every detail that must stay the same (face, hair, clothes; objects, time of day). Each frame gets the sheets of the people in it as references, and the place picture for the colors and light.
- **One look for the whole film.** The **Look** is repeated in every picture and every video, so the shots share one film stock, palette and light.
- **Shots that continue.** When the script says a shot continues into the next one (same place, the action goes on), the next shot starts on the last frame of the previous video instead of a new picture. You see *Starts where shot N ends* on it until the shots are filmed.
- **Framing and camera in film words.** Wide, medium, close-up, extreme close-up and over the shoulder; a still camera, push in, pull out, pans, tilts, tracking, orbit and handheld. Each becomes the words the image and video models understand.

## Checking the cast

With a model that sees on your computer (Qwen3-VL), FramesUI compares each new frame with the sheets of the characters in it. When a character clearly is not the same person (another face, hair or clothes), is missing, or the frame is a collage, the frame is made once more with another seed and checked again. If it still does not match, the shot shows **Check this frame** with the reason, and you decide.

## What it uses

| Step | Model | Size |
|---|---|---|
| Script | the local text model of the [Agent](/guide/agent) | already on your computer |
| Cast and storyboard | FLUX.2 Klein 4B, the model of [Edit](/guide/edit) | downloaded once |
| Shots | Wan 2.2 5B, the model of the [Video](/guide/video) tab, at 720p | downloaded once |
| Checking | Qwen3-VL, the model that sees | already on your computer |

All of them are free to use commercially. Each shot is 2 to 5 seconds long; a 15-second film has 4 or 5 shots.

## Limits of the beta

- No sound yet: no dialogue, music or effects.
- Up to 3 characters in the film and 2 in one shot. With more people in the same frame, faces drift.
- The checking looks at the first frame of each shot, not at the whole video: a face can still change during a long move.
