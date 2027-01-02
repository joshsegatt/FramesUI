---
title: Director
description: Make a short film, an anime, a drama with dialogue, an ad or a music clip in FramesUI from one idea, shot by shot, all on your computer.
---

# Director

A short film from one idea, made shot by shot on your computer. The text model writes the script, FLUX.2 Klein draws the cast and the first frame of each shot, a video model turns each frame into video, and FramesUI joins the shots. Nothing runs before you click, and you approve each step before the next one.

The Director lives in **Studio**, the outlined tab next to **Image**, **Video** and **Workflow** at the top. It is in beta: films up to 30 seconds, and up to 60 seconds in **Short drama**. There are five studios, **Cinema**, **Anime**, **Short drama**, **Ad** and **Music clip**: they share the same steps and the same desk, and each one changes the script, the looks, how the shots are filmed and the sound (see [The studios](#the-studios)).

The Studio page opens with scenes made in FramesUI playing in a fan at the top, the **Cinema** creation bar right under the title, and a card for each studio, each with its own video playing. Videos only play while they are on screen, and with reduced motion turned on in Windows nothing plays: you see still pictures.

## How to do it

1. Click **Studio** at the top. You can write the idea in the bar right there, or click a studio card for its page, which has the same bar and what only that studio asks for.
2. Write what the film is about, for example *a lone astronaut finds a glowing door in the desert and steps through it*. Pick the **Format** (**Vertical 9:16** for reels, **Horizontal 16:9**) and the **Length** (10 to 30 seconds in **Cinema** and **Anime**, 15 to 60 in **Short drama**, 10 to 20 in **Ad**, 15 to 30 in **Music clip**) under the idea, the **Pace** beside them (**Calm** has fewer, longer shots; **Fast** cuts more often; a short drama follows its lines instead), and **Camera and light** and the **Look** above it (see [Looks](#looks) and [Camera and light](#camera-and-light)).
3. Click **Write the script**. The film opens on its desk (see [The desk](#the-desk)): the title, the story in one sentence, the characters and places, and the shots as cards in order. Click a shot to change what happens in it, its **Framing**, **Camera** move, **Place**, **Seconds** and who is in it. The settings of a shot are in three tabs: **Scene**, **Camerawork** and **Who films**. **Framing** and **Camera** open a grid where you pick by looking: the same scene in each framing, and a short video of each camera move.
4. Click **Make the cast** at the top right. Each character gets a sheet with three views (front, three-quarters and side) and each place a picture with nobody in it. Click a character or a place above the shots to see it; if one is not right, change how it looks and click **Redo**. They are the reference of every shot, so this is the moment to get them right.
5. Click **Make the storyboard**. Each shot gets its first frame, with the cast sheets and the place as references. FramesUI checks each frame against the sheets and the place (see [Checking the shots](#checking-the-shots)). Pick a shot and click **Redo the frame** if you do not like it.
6. Click **Film the shots**. Each frame becomes a video with the camera move of its shot, and FramesUI checks that the video ends in the same place. **Redo the video** makes one shot again. If the next shot continues from it, that one has to be filmed again too, because it starts on the last frame of this one. The old videos stay as versions.
7. Click **Assemble the film**. The shots are joined in order into one video, which plays large in the center. **Watch the premiere** shows it big, with its title, like in a theater. The film, every shot, frame and sheet are in the [History](/guide/data), and the film is saved like any video.

Your films are listed under **Your projects** on the Studio page, with a picture of each one and *Film ready* when it is assembled: open one to continue where you stopped. **← Studio**, above the title, takes you back there. A step that is still running when you leave goes on, and what it makes is in the film when you open it again.

## The studios

| Studio | What it makes | It also asks for | Films with | Sound |
|---|---|---|---|---|
| **Cinema** | A short film | | FastPAN2 or Wan 2.2 5B | [Made for the film](#sound-in-cinema), with music, or a soundtrack you add |
| **Anime** | An anime short, drawn from the cast to the last shot | | Wan 2.2 14B or Wan 2.2 5B | Made for the film, with music, or a soundtrack you add |
| **Short drama** | An episode with characters who talk | | LTX-2.3 | The voices and the sound of the place, made with each shot |
| **Ad** | A commercial for your product | One photo of the product | FastPAN2 or Wan 2.2 5B | A soundtrack, if you add one |
| **Music clip** | A video for a song, with a singer who sings it | The song | LTX-2.3 | Your song, whole, without a seam |

**Short drama.** Click **Story** to start from one of ten stories written for FramesUI, from a cleaner humiliated by her new boss to a fisherman who comes back from the fog. It fills in the idea with who is in the scene and four moments, **Hook**, **Rise**, **Turn** and **Ending**, each with its seconds. It is plain text: change any word, or the seconds, before you click **Write the script**. A story you have not changed follows the **Length** you pick, and FramesUI asks before it replaces something you wrote. You can write your own idea the same way, with a line such as *0–5 s · Hook: …* for each moment, in any studio.

The script gives each shot at most one line, said by one character. In the shot panel, **Who speaks** and the field under it hold the exact words, in the language they are spoken; a shot grows when its line needs more time, up to 8 seconds. Each character has a **Voice**, described in words. Changing a line keeps the first frame of the shot and films only its video again. The voice is made for each shot, so the same character can sound a little different from one shot to the next.

**Ad.** Click **Product** and choose one photo with the product whole and sharp. The model that sees describes it once, and the photo is a reference in every frame where **The product is in this shot** is on. Small print on a label can come out wrong: look at the frames before you film. On the desk, the film panel lets you change the photo and correct the description: only the shots with the product are made again.

**Music clip.** Click **Song** and pick one you made in [Sound](/guide/sound), or an audio file, and where the part starts. Each shot gets its own part of the song. In a shot with **Sings to the camera**, the lips follow it. Changing the order or the length of the shots films again only the singing shots that land on another part of the song.

A studio that films with a model you do not have yet says so, with the size and a **Download** button.

## Editing

In **Anime** and **Short drama** the film is edited, not only joined. FramesUI measures the motion and the sound of every shot and cuts from that. In the film panel, **How it is edited** has two choices:

- **With cuts** (the default). The film gets shorter than the sum of its shots.
- **Whole shots** joins them exactly as they were filmed.

**Short drama.** The silence before and after each line goes away, the voice goes on over the face of the person who listens, long shots get a closer framing in the middle, the voices come to the same volume, and the film ends on a beat of black. **Captions** writes the exact words of the script while they are said; turn it off for a clean picture. Under it, pick how they look: **Outline**, **Dark box**, **Yellow** or **Word by word**, each shown on a picture of your film. **Word by word** lights up each word as the line is said; the moment of each word is estimated from where the voice starts and ends. A new style needs the film assembled again; no shot is filmed again.

**Anime.** The drawings are held the way hand-drawn anime holds them. In a fight, each shot can be a **Moment of the fight**, in the shot panel:

| Moment | What the edit does |
|---|---|
| **Charge** | Power builds and the pose freezes for an instant |
| **Strike** | The blow lands on an impact frame, a pause and a shake |
| **Exchange of blows** | Up to three blows in a row, each from a side |
| **Aftermath** | Slow and quiet, with the weight of the blow |

The script picks the moments when your idea is a fight, and you can change them: the shots stay, only the film is assembled again.

**Sound**, in the film panel, chooses how the anime film is heard:

| Sound | What it does |
|---|---|
| **Detailed** | LTX-2.3 watches the film already cut and makes its sound: rain, steps, blows and voices of the fight. Each blow gets an impact of its own. About 7 minutes for 11 seconds of film on an RTX 5070 Ti |
| **Fast** (the default) | The same idea in 8 steps, with less detail. About 3 minutes for the same film |
| **Simple** | Short effects made by FramesUI, with no model |

**Music** adds a score made for the film with ACE-Step 1.5, which turns on the biggest blow. A soundtrack you choose takes its place. **Try another sound** makes the sound again in a different way, and the picture stays the same.

Detailed and Fast need a card with 16 GB, a computer with 32 GB of memory, and the models of **Short drama** and of music. The panel shows how much is left to download, and the film uses Simple until then. No recording is used in any of them.

An impact frame is a quick black and white flash, at most one per second. **No flashes** keeps the pause and the shake without it: use it when people sensitive to flashing lights may watch.

Editing needs Frames Engine 1.2.0 or later. With an older engine the shots are only joined, and the panel says so.

### Captions file and cover

With the film ready, the film panel has these buttons. What they save goes next to the film, in your results folder and with its name:

- **Save captions (.srt)** (Short drama, edited **With cuts**): the words and when each one is said, for YouTube and video editors. It works with **Captions** off too, so the picture stays clean. A film assembled before version 0.31 has to be assembled again first.
- **Make the cover**: a picture of 1080 × 1920 (or 1920 × 1080) from the storyboard, with the title on it. FramesUI starts from the strongest shot: the blow in a fight, or a close face late in the story. Pick another shot, and change or clear the title. The file carries the "made with AI" mark that Instagram and Facebook read.
- **Save for a video editor**: a folder with every shot, the finished film and a timeline with the cuts, for Premiere Pro or DaVinci Resolve. Zooms and effects stay only in the finished film.
- **Show in folder**: opens the folder where the film was saved.
- **Upscale**: opens the film so you can make it larger, up to 4K. **1440p** there gives the exact size of Shorts, Reels and TV. See [Upscale](/guide/upscale).

## How a shot ends (Anime)

In **Anime**, the script also writes the last picture of each shot: **How the shot ends**, in the shot panel. When your computer has the larger Anime model, **Make the storyboard** draws that picture too, from the sheets of the cast, and the shot is filmed from its first frame to it. That keeps clothes, hair and pose from drifting while the body moves fast.

- Change the words and only that ending and the video are made again; the first frame stays.
- **Redo the ending** draws it again with the same words.
- FramesUI checks the drawing like the first frame, up to three times. If none is good, the shot is filmed without it.
- The picture shows one character, even when two are in the shot: with both, the drawing mixed up who did what.
- An ending far from the action can shorten the action. For several blows in one shot, end it on the last one.

## Sound in Cinema

The shots of a Cinema film come out silent. When you assemble the film, LTX-2.3 watches it and makes its sound: wind, waves, engines, steps. Each place keeps its own background. In the film panel, **Sound** has three choices:

| Sound | What it does |
|---|---|
| **Detailed** | The full model. About 7 minutes for 11 seconds of film on an RTX 5070 Ti |
| **Fast** (the default) | The same idea in 8 steps, with less detail. About 3 minutes for the same film |
| **None** | No sound is made: you hear the soundtrack you choose, and the sound your own videos and paid shots already have |

**Music** adds a score made for the film, and a soundtrack you choose takes its place. **Try another sound** makes the sound again in a different way; the shots stay the same. It needs the same computer and the same models as the sound of [Anime](#editing): without them, the film has only your soundtrack.

A film with a shot from a [paid model](/guide/paid-models), or with a [video of yours](#a-photo-or-video-of-yours), starts with **None**, because that shot already has its own sound. Detailed and Fast replace it, including your voice.

## Soundtrack

On the desk, click the total in the timeline to open the film panel, then **Soundtrack**: pick a song from the History or an audio file, and where it starts. It covers the whole film. In a short drama it plays low under the voices. In Cinema and Anime it plays together with the sound made for the film. In an ad, or in Cinema with **Sound** on **None**, it plays low under the sound of a video of yours, and takes the place of the sound of paid shots. Changing it only assembles the film again; the shots stay.

FramesUI cannot tell speech from wind or street noise. If a video of yours has only noise, click its shot, open **Who films** and turn off **Lower the song for the sound of this video**: the song plays over it and the sound of the video stays out. A video with almost no sound never lowers the song.

## Reviewing the shots

Pick a shot on the desk. Under it you can:

- **Approve** or **Reject** it. A mark on the card shows which ones you have reviewed. Nothing is lost when you reject: the button at the top right says which ones to redo, such as **Redo shots 2 and 4**, and makes only those again, with a new seed. A shot filmed by a paid model still asks for the price first.
- **Compare** two versions side by side, with their videos, and click **Use this one**. A version is kept when you redo a shot that was already filmed, when you change the text of one that was already made, and when FramesUI films a shot again because its check did not pass: up to six for each shot, and the ones you approved are the last to go. The other drawings of the first frame are there too.
- Open **How it was made** to see the model, the seed, the time it took, what it cost if it was paid, and the exact text the model received.

When you redo the sheet of a character or a place, the shots that use it are marked **Out of date** instead of being deleted, and the others stay as they are. The next step makes the marked ones again; approve one to keep it as it is.

## The desk

- **Steps** at the top: Cast, Storyboard, Shots and Film, with a check on each one that is done. The button beside them always does the next step.
- **Cast and places** above the shots. Click one to see its sheet and change how it looks. A character also has a [locked profile](#locked-profile).
- **Shots** as cards on a dotted board, each with its first frame or video (videos play on their own while the board is on screen), framing, seconds and what it means in the story. A warning on a card means a check did not pass.
- **The line between two shots** is a cut (dashed) or a continuation (solid orange): the next shot starts on the last frame of this one. Click the line to switch. A shot can only continue into one in the same place.
- **Drag a card** to change the order, or use the arrows in the panel. **Duplicate** copies a shot next to it, and the bin removes it with its other versions, asking first when something was already made (the pictures and videos stay in the History). A film keeps at least 2 shots.
- **The timeline**, under the big picture, shows every shot at its real length, and the total. Click the total to see the film and its look.
- Changing what a shot shows takes its frame and video out of the film, and those of the next shot when it continues from it. Changing only the camera, the seconds, the line, who films it or how it ends keeps the frame and films the video again, unless the shot continues from the one before: then both are made again. Moving shots takes out the frame and video of a shot that now continues from another one. A photo or video of yours stays.
- What comes out is kept as a version: click **Compare**, or **Bring back the last version** when the shot is empty. The assembled film is cleared on every change, so the film always matches the shots.
- While a step runs, the order of the shots and their settings are locked.

## Trim a shot

Click a filmed shot. Under the big picture, **The part that goes in the film** has two handles: drag them to choose where the shot starts and where it ends. Only the film is assembled again, and the video itself does not change, so **Use the whole shot** brings all of it back.

When two shots continue one into the other, trimming the side where they meet makes the picture jump. A music clip has no trimming, because each shot follows its part of the song.

## A photo or video of yours

Click a shot, open **Who films** and click **Use a photo or video of mine**.

- **A photo** (PNG, JPG or WEBP) becomes the first frame, and the shot is filmed from it.
- **A video** (MP4 or MOV, up to 500 MB) is the shot, with its own sound. No model changes it. Up to 20 seconds go in, from the point you choose, and you can trim it afterwards.

If the shape is different from the film, choose what stays in the picture. Then check **Everyone who appears in it agreed to be in the film.** and click **Use in this shot**. **Take it out** goes back to a shot made by the model. A music clip takes photos only.

## Quality and film grain

Both are in the film panel (click the total in the timeline).

- **Quality of the videos**: **Good** films each shot once. **Best** films each shot three times and keeps the first video that passes the check. The other two stay as versions, in **Compare**. It takes about three times as long. Shots already filmed stay as they are, and paid shots are still filmed once.
- **Film grain**, in **Cinema**, **Ad** and **Music clip**: a light, moving texture over the whole film, like on film stock. The file gets a few times larger.

## How the shots stay together

- **The cast comes first.** Every character and place is described once, with every detail that must stay the same (face, hair, clothes; objects, time of day). Each frame gets the sheets of the people in it as references, and the place picture for the colors and light.
- **One look for the whole film.** The **Look** is repeated in every picture and every video, so the shots share one film stock, palette and light.
- **Shots that continue.** When the script says a shot continues into the next one (same place, the action goes on), the next shot starts on the last frame of the previous video instead of a new picture. You see *Starts where shot N ends* on it until the shots are filmed.
- **Framing and camera in film words.** Wide, medium, close-up, extreme close-up and over the shoulder; a still camera, push in, pull out, pans, tilts, tracking, orbit and handheld. Each becomes the words the image and video models understand. In **Cinema** and **Ad**, with the larger video model, **Tracking** goes to the left when the action says so (*she runs to the left*); otherwise it goes to the right.

## Looks

The **Look** is the one visual style of the whole film: the medium, the colors and the light. Click **Look** in the creation bar to pick one by its picture: **Golden hour**, **Noir**, **Neon night**, **Desert epic**, **Cold thriller**, **Pastel dream**, **70s film** or **Moonlit tale**. **Anime** has its own (**Endless skies**, **Storybook**, **90s cyber city**, **Battle**), and so does **Ad** (**Clean studio**, **Dark luxury**, **Fresh morning**, **City street**). Each one shows a frame of the same scene in that look, made in FramesUI, with the strip of its colors under it. **Auto** lets the script choose the look that fits the story.

On the desk, the film panel shows the look of the film. Changing it there makes the cast, the storyboard and the shots again, because they were made in the old look, so FramesUI asks first (**Change the look**); what was made stays in the History. A character from **My elements** keeps its sheet; a place is drawn again in the new look. While the script is being written, the look can no longer change.

## Camera and light

**Camera and light** sets the gear of the whole film, by its pictures: the camera (Super 8, black and white film), the lens (blurred background, anamorphic, vintage, red glow, fisheye) and the light (backlight, hard spotlight, window blinds, light beams). Every picture is the same scene, made by the model that draws your storyboard, and only the options that really change it are listed. **Auto** leaves the choice to the look.

You can change it on the desk too, in the film panel. The places, the storyboard and the shots are made again; the sheets of the characters stay.

## Camera and framing

Each camera move in the **Camera** grid is a real clip made by Wan 2.2 5B from the same picture. The larger models follow the same moves in their own way. The **Framing** grid shows the same scene in wide, medium, close-up, extreme close-up and over the shoulder.

**Angle** is where the camera looks from: eye level, from below, from above or tilted. **What … feels** sets the face of each character in the shot (joy, hope, surprise, fear, sadness or anger). The script fills both, and you can change them in the shot panel.

## Film a shot with a paid model

By default your graphics card films every shot, for free. If you have an OpenRouter account connected in [Paid models](/guide/paid-models), a shot can be filmed by a paid model instead, such as Meta's Muse Video 2, Wan 3.0 or Veo.

1. Click a shot, open **Who films** and click **Filmed by**. Each model shows how long it films and its price for that shot. In the film panel, the same choice applies to every shot that is not filmed yet.
2. Click **Film the shots**. FramesUI shows the price of each paid shot and the total, and asks for nothing until you click **Film and pay**.
3. The video arrives in its shot when it is ready. Keep FramesUI open while the shot says it is sending the request. Once it says **Already accepted**, you can close the app: the video comes when you open it again. **Stop waiting** frees the shot, but an accepted video is still charged and still goes to the History.

**Cost of the film**, in the film panel, shows what the film has spent on paid models, what is on the way and what is still to film. Type an amount in **Spending limit (USD)** and no paid shot that would pass it is filmed, whoever asks for it. There is no limit until you set one, and FramesUI still asks for the price each time. Deleting a video from the History does not give the amount back. The limit covers this film on this computer only: it does not go into the backup, and videos you make in the Paid models page do not count.

::: warning What leaves your computer
For a paid shot, its first frame and its text go to OpenRouter and to the company of the model. A model that takes no first frame, like Muse Video 2, also gets the sheets of the cast in the shot, the photo of the product and the picture of the place, as references. It can start a little different from the frame.

If the shot starts from a photo of yours, or continues from a video of yours, that picture goes too.
:::

- Some models have a minimum length: a 3-second shot in Muse Video 2 comes with 4 seconds. The film uses all of it, except in a music clip, where the extra is cut so the lips stay with the song.
- FramesUI never films a paid shot again on its own. If a check does not pass, you decide.
- Paid videos come with sound. In a film whose other shots are silent, only those shots have it, unless you add a soundtrack or, in Cinema, choose **Fast** or **Detailed** in **Sound**.
- In a music clip, the shots with someone singing are always filmed on your computer, so the lips follow your song.

## Locked profile

Each character comes with a profile of the things that must stay the same in every shot: **Face**, **Skin**, **Eyes**, **Hair**, **Body**, **Hands**, **Outfit**, **Feet** and **Movement**. The script writes it in exact words (a precise skin tone, eye color, hair color, length and style, the exact clothes and shoes), and you can change any field in the panel; the five marked *empty* when missing are the ones that matter most.

- The sheet is drawn from the profile.
- Every frame repeats the profile of the people in it, with a line for natural hands and feet.
- The video of each shot repeats their hair, clothes and way of moving.
- The check compares the frame with the sheet item by item and says which one is wrong, for example *Mara: long hair, the sheet has a short bob*.

Films made before the profile keep working with their description.

### A character from a photo

Click a character, then **Use a photo**, to make that character look like a real person.

1. Choose a PNG, JPG or WEBP photo with one person and the face clearly visible.
2. Check **The person in this photo agreed to appear in the film.** FramesUI does not use the photo without it.
3. Click **Use this photo**. The text model that sees images fills in who the character is, the face, skin, eyes, hair and body. The clothes stay the ones in the script.
4. Click **Make**, or **Make the cast**, to draw the sheet from the photo.

Medium shots and close-ups with only this person also use the face in the photo, so they look more like the person. **Anime** uses the sheet alone.

Choose a photo that fits the story: the actions in the script do not change with it. **Remove the photo** stops using it and keeps the text, so edit the profile if you want someone else.

The photo stays on your computer, in the input folder of your [data folder](/guide/data), also after you remove it from the character, because another film or element may use it. It goes into a backup, like the rest of your films. A shot filmed by a [paid model](/guide/paid-models) never sends this photo. It sends the first frame and, for some models, the character sheet, both showing the person as drawn, and a written description of the person, such as age and hair.

## A series

A short drama can go on. On the desk, open the film panel (click the total in the timeline) and click **Next episode**, at any step of the film. The creation bar opens with *Episode 2, after "the title"*:

- Write what happens next, or leave the idea empty and the script decides.
- The new script knows what happened in the episodes before, up to the last six, and starts where the last one ended.
- The characters and places that come back keep their description, profile, voice and picture, so the cast step only draws who is new. The look, the camera and the light stay too. Pick another **Look** or **Camera and light** for the episode and its places are drawn again.

The **✕** next to the episode starts a new story instead. Each episode is a film of its own on the Studio page. The local text model writes the story: read it before making the cast, and change what does not follow.

## My elements

Click **Save to my elements** on a character or a place to keep it, with its sheet and profile, for other films. Saved elements are listed under **My elements** on the Studio page.

- Click one to start a Cinema film with it.
- Or type **@** in the idea and pick it from the list: *@Mara goes back to the desert at night*.

The element comes into the new film with the same name, description, profile and sheet, so the cast step does not draw it again. A saved place is drawn again when you pick a **Look** for the film. In a short drama it also keeps its **Voice** description. An element saved before this version has no voice: save it again from the film. Deleting an element keeps its picture in the History.

## Checking the shots

With a model that sees on your computer (Qwen3-VL or Gemma 4 12B), FramesUI checks every shot:

- **The first frame** against the sheets of the characters in it and the picture of the place. When a character clearly is not the same person (another face, hair or clothes), is missing, the frame is a collage, or the frame is clearly somewhere else than the place, the frame is drawn again with another seed and checked again, up to four drawings in all. If none passes, the best one stays, with a warning.
- **The last frame of the video** against the picture of the place. A video model can wander off during a move (a walk toward a door that ends inside a room the place does not have). When the video ends somewhere else, it is made once more with another seed, and both are kept: click **Compare** to choose. The next shot that continues from it starts on a new frame instead of that last frame, so the mistake does not carry on.
- **The object that comes back**, such as a bus or a suitcase seen in several shots: FramesUI writes once how it looks and uses the same words in every picture that shows it. To change it, choose one of those shots and edit **The same in every shot**. Pictures already made with the old words are marked as outdated, and nothing is deleted.
- **The product**, in an ad: the frame must show it once, and it must be the one in your photo.
- **Who is on screen**, in a short drama or a music clip: the video must not end with an empty picture.

If a check still does not pass, the shot shows **Check this shot** with the reason, and you decide. When nothing could check a shot (no model that sees on your computer, or an answer FramesUI could not read), it says **This shot was not checked**. Click **Approve** when it looks right to you. The price question repeats both warnings before you pay for a shot.

## What it uses

| Step | Model | Size |
|---|---|---|
| Script | the local [text model](/guide/your-card#text-models) | one comes with FLUX.2 Klein 4B |
| Cast and storyboard | FLUX.2 Klein 4B, the model of [Edit](/guide/edit) | downloaded once |
| Shots in Cinema, Anime and Ad | Wan 2.2 5B, the model of the [Video](/guide/video) tab, at 720p | downloaded once |
| Shots in Cinema and Ad, on a card with 16 GB and a computer with 32 GB of memory | FastPAN2, at 720p: faces, clothes and places stay the same for the whole shot | up to 38.6 GB, once |
| Shots in Anime, on a card with 16 GB and a computer with 32 GB of memory | Wan 2.2 14B, enlarged with RelayVSR, about 3 minutes per 3-second shot on an RTX 5070 Ti. A blow is filmed in two halves, before and after the hit | up to 42.1 GB, once |
| Finish of the drawings in Anime | Z-Image Turbo, a second pass over each frame | used only when it is already on your computer |
| Shots in Short drama and Music clip | LTX-2.3, the model of [Sound](/guide/sound) | downloaded once |
| Checking | Qwen3-VL, the model that sees, or Gemma 4 12B for the frames | not included: download it in **Settings → Performance → Text models**. Without one, the shots are not checked |

FLUX.2 Klein, Wan 2.2 and Qwen3-VL are free to use commercially. LTX-2.3 is free for people and companies with under US$10 million in yearly revenue; above that, Lightricks asks for a license. Each shot is 2 to 5 seconds long, up to 8 in Short drama and Music clip.

## Limits of the beta

- Ad has no sound of its own: add a soundtrack. On a computer that cannot make the sound of the film, Cinema is silent too, and Anime has only the effects of a fight.
- The sound of a film is made by a model that only watches it: a noise can miss its moment or not fit the picture. No one speaks in Cinema and Anime.
- In a short drama, one person speaks per shot, and now and then a word comes out wrong or someone walks out of the picture: film that shot again.
- Up to 3 characters in the film and 2 in one shot. With more people in the same frame, faces drift.
- The checking looks at the first and the last frame of each shot, not at every frame: a face can still change in the middle of a long move.
