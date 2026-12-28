---
description: Ask Cue, the FramesUI agent, in your own words. Cue looks at your image, plans the steps with a model on your computer, shows them before anything runs and checks the result.
---

# Agent

The **Agent**, called **Cue**, turns a request in your own words into steps in FramesUI. Cue is also its mascot: a little glass TV that follows your mouse, blinks, thinks while the plan is written and is happy (or sorry) at the end; click it and it hops, or drop a photo into an empty chat and it eats it (the photo opens in the chat right away). For example: "make it night, then remove the background", or "a red fox in the snow, 4 options". It plans with a text model on your computer, shows you the plan, and runs it only when you click. When it's done, it looks at the result and tells you how it came out.

## How to do it

1. Click **Agent** in the sidebar.
2. Write what you want, in any of the app's languages, and press **Enter**. Or click one of the cards under the text box (**Create a portrait**, **Animate a scene**, **Edit an image**). **Attach** picks an image from the History, or a photo from this computer; you can also drop or paste a photo into the chat. A photo you give joins the History, without a second copy in your results folder. You don't need to write carefully: typos, slang and mixed languages are fine ("qero 1 imgem d um gato d oculos escuros pro insta" works).
3. Watch it work. Each thing it does gets a line: **Looked at the open image**, **Read "…" on Wikipedia**, **Fixed its plan**. The answer is written as it thinks, and the steps appear one by one.
4. Read the plan. Each step has the icon of its tool, in the color of what it does (blue creates, teal changes, sand finishes), and says where it starts:
   - **from the open image**: the image shown above the text box, under **Working on**;
   - **from step 1**: the result of an earlier step;
   - **from earlier result 2**: one of the images of your previous request ("upscale the second one").
5. Change what you want before it runs: the text of each step can be edited (in your language too, when **Translate to English** is on in **Settings → General**: it is translated before running), and the **×** on a step takes it out. Then click **Run N steps** to start, or **Cancel**.

The steps go to the queue like any other generation. While a step runs, it shows the engine's preview and how many steps are left; each result then appears in the plan. Click a result to open it in the Image tab. **Stop** cancels the step that is running and skips the rest. If a step fails, **Try again** (or **Try again from step N**) runs it again, keeping what the steps before it made.

## While it works

- **Keep writing.** You can send the next request before this one is done, up to five: each waits with **Next** under it and goes by itself. The pencil brings it back to the text field, the **×** takes it out. If you stop, or a step fails, what was waiting goes back to the text field, so nothing runs without you.
- **Stop** with the button or **Esc**, also while it thinks.
- **Ctrl+Enter** runs the plan that is waiting. **↑** in an empty text field brings back your last request.
- Scroll up to read and the chat stays where you are; the arrow above the text field takes you back to the end.

Point at a message for its buttons. **Edit message** puts your words back in the text field, with the image that was open then; sending replaces that message and what came after it. **Answer again** asks for another answer to the last request. **Copy** copies the text. None of them deletes images: those stay in the History.

When it is done, what it did folds into one line, **Worked for 12 s**. Click it to see each thing.

## What it can do

- Generate images (up to 4 at a time, in any format of the Image tab), with the model chosen in the Image tab. It picks the format from what the image is for: an Instagram post is 4:5, a YouTube thumbnail 16:9, reels or a phone wallpaper 9:16, a logo 1:1. "Options" without a number means 4.
- Keep the same person, character or product in a new image ("this product on a marble table"), with [References](./references). This needs FLUX.2 Klein, the Edit model.
- Make a video, or a video that starts from an image. This needs the video model; see [Video](./video).
- [Edit](./edit), [Upscale](./upscale), [Remove background](./remove-background), [Expand](./expand) and [Relight](./relight) an image.
- Write exact words in an image ("write OPEN on the sign"), with the **Text** mode of [Edit](./edit): what came out is read back and tried again when a letter is wrong.
- Put a new background behind the subject, keeping the subject exactly ("white background on this", "put this product on a beach"), with **New background** of [Remove background](./remove-background). It cuts the subject out first when needed.
- Make a GIF or an animated WebP from an open video ("make a GIF of this").
- Undo by asking: "undo", "go back to the original" opens the earlier version of the image again.
- Start an [Instagram carousel](./carousel): "a carousel about 5 tips to sleep better" opens the Carousel page with the topic filled in.
- Use more than one image in a new one: "this person in the style of the second one" keeps the person of the open image and takes the style of an earlier result.
- Chain these: each step can start from the result of the step before. When that step made several images, you choose which one goes on (or click **Let the agent choose**); with **Run plans without asking** on, the Agent picks the best one and says why.
- Answer questions, about the open image ("what is in this image?") or about FramesUI ("what's the difference between upscale and expand?"), without running anything.

It writes the descriptions for the models in English, with more detail than you gave: the subject, the setting, the framing, the light and the style, without adding things you didn't ask for. Names and text in quotes stay as you wrote them.

## Make a film

Ask for a film and Cue leads it from the idea to the finished video: "make a film about a grandma who robs a bank". To be sure, click **Film** under the text box first: your next message becomes a film.

1. **Questions.** Cue asks one or two things that change the story, with answers to click. Write your own answer, or click **Surprise me**.
2. **Script.** Read the story, shot by shot. Under a shot, **Must show** says what makes the scene possible, such as a diver with a mask or someone driving the car. If a shot does not need it, open the film in the Studio, choose the shot and click **Not needed**. **Change the script** rewrites it with what you ask ("swap the bicycle for a white horse") and keeps the changes you asked for before. When two of them disagree, the newest one wins. Then click **Make the cast**.
3. **Characters and places.** Every shot copies these pictures, so redo any that is not right. Then click **Make the storyboard**.
4. **Storyboard.** The first frame of each shot, already checked against the characters, the place and common sense: a diver has a mask, a moving car has a driver. Cue tells you which shots still have a warning, and which ones nothing could check. Redo any frame, then choose who films it:
   - **This computer**: free, and nothing leaves it.
   - A paid model, with your own OpenRouter account ([Paid models](./paid-models)). You see the exact price and nothing is ordered until you accept it. The frame, the pictures of the cast and the text of the shot go to OpenRouter and to the company of the model.
5. **Film the shots.** The film appears on the board when it is ready.

### The film board

As soon as the script exists, the page splits: the chat on the left, the film on the right. The board first shows the shots in words, then fills with the characters, the places, the storyboard, the videos and the film, in the order Cue makes them.

- **The camera follows Cue** to the piece it is making. Drag the board or use the mouse wheel to look around on your own; **Follow Cue** goes back to following, and **See everything** shows the whole board.
- **Click a shot** to see, by the lines, which characters and which place it uses. Click it again to look closer.
- **Change a piece in your words.** With a shot, a character or a place chosen, write what should change: "closer, seen from below", "take the man out", "in a red coat". Cue changes only that, makes again only what depends on it and puts the film together again. You can also name the shot without clicking it: "make shot 2 darker". If the request is not clear, Cue asks.
- **Change the whole film in your words.** Say "all the shots darker", "the whole film at night" or "the whole film in black and white". Cue can change the look, the light, the camera, the lens, the time of day and the weather. Almost everything is made again, so Cue first says what changes and how many frames and videos leave the film, and waits for **Change the whole film**, even with **Run plans without asking**. The versions kept of each shot leave too; the files stay in the History.
- **Every version is kept**, up to six for each shot. The arrows under the shot go back and forth between them, each with its video. The film then waits for you: click it to put it together again with the versions you chose.
- Changing a character or a place makes its picture again and goes back to the storyboard, because every shot copies it.
- The strip at the bottom is the film in time: click a part to go to that shot, or play the film.
- **Before filming, play the storyboard.** In a Cinema film, the play button shows the frames with the time of each shot, so you can feel the rhythm and change it while it costs nothing. A shot that continues the one before has no frame yet: the last frame stays.

With the keyboard, the arrows move between the pieces, **0** shows everything, **F** follows Cue and **Esc** lets go of the piece. The first button at the top of the chat hides the board and brings the film back into the chat.

**Stop** keeps what is done, and **Continue** makes only what is missing, also after closing the app. **Open in the Studio** opens the same film on the desk of the [Studio](./director), where you can change everything: each shot, the camera, the light, the soundtrack.

With **Run plans without asking** on, Cue skips the questions and the stops and goes straight to the film, always on this computer. It stops only when a frame still has a serious problem after four tries: the wrong person, someone extra or missing, another place, or something the shot needs that is not there. Redo the frame, or click **Film the shots** to go on as it is. An extra hand or different clothes do not stop it. When the film is ready, it says which shots have a warning. It never pays for anything without your click.

Good to know:

- A film has up to 30 seconds (a short drama, up to 60), vertical unless you ask for horizontal. Cue makes Cinema, Anime and Short drama films. An ad starts from a photo and a music video from a song: make those in the Studio.
- It needs FLUX.2 Klein for the pictures and the video model of the Studio. The chat offers the download when one is missing.
- An image open in the chat is not used in the film yet.

## It edits only what you name

When you ask to change one thing that is in the image ("make the cup red", "remove the man on the left"), the Agent writes down what that thing is. If the selection model is on your computer (the one **Object** in [Edit](./edit) downloads, SAM 3.1), it finds that thing in the image and paints it before editing, so only it changes, with the same detail as painting it yourself. Without that model, or if it does not find the thing, the edit applies to the whole image, as before. Changes to the whole picture ("make it autumn") use the whole image. If you change the text of an edit step before running, the place it had marked is dropped, and the edit uses the whole image.

## Pins

Click **Pins** next to **Working on**, then click the image to put numbered pins on it. Ask about the numbers: "make 1 red, remove 2". The selection model finds the object under each pin and only it changes. Click a pin to take it out.

## It remembers

Each request knows what came before: after a fox in the snow, "now in watercolor" or "the same, but vertical" keeps the fox. When you give it almost nothing ("make an image"), it asks one short question with answers you can click. When there is a subject, it goes ahead with sensible choices.

Ask it to remember a preference ("remember that my posts are always 4:5", "from now on, watercolor") and it keeps it for the next requests. The bookmark button at the top (**Remembers**) lists what it keeps; the **×** forgets one. These are preferences, not orders: they never change what the Agent is allowed to do.

The conversation is saved on your computer. Closing the app keeps it; the chats button at the top (**Chats**) opens an earlier one, and **New chat** starts another.

In the same list, the trash button deletes a chat, the open one included, and **Delete all chats** clears them all. FramesUI asks before deleting, and a deleted chat does not come back. The images stay in the [History](./data), and what the Agent remembers stays until you forget it with the **×**.

## It sees your images

With Qwen3-VL (8B or 4B), the Agent sees what it works on:

- before planning, it looks at the open image, so "change the cup to red" finds the cup;
- after a plan runs, it looks at the results, tells you whether they came out as asked and suggests what to do next. Click a suggestion to ask for it. When a result did not come out as asked, it offers **Try again** with a request that fixes it; with **Run plans without asking** on, it tries once more by itself.
- with **Run plans without asking** on, it also checks each change before the next step uses it (an edit, a text, a new background) and runs that step once more when it did not come out.

Planning and looking are different skills. If you have Qwen3-VL 8B (it comes with Qwen-Image 2.1) and a card with 12 GB or more, the Agent plans with the 4B and checks the results with the 8B, which saw them more accurately in our tests.

With a model that only reads text, it plans the same way but does not check the results.

## Wikipedia

The Agent can look up real places, people and works it does not know well, like a landmark you want on a poster. This is **off** until you turn it on, with the **Wikipedia** button under the text box or in **Settings → Agent**.

- Only the search words go out, to the English Wikipedia. Your images, your history and what you wrote stay on your computer.
- It looks up at most twice per request, and only when it needs to. The line **Read "…" on Wikipedia** has a **Source** link to the article.
- Without internet, it plans with what it already knows.

## The image it works on

When you open the Agent, it works on the image that was in the Image tab. After a plan runs, it works on the last image it made. Click **×** next to **Working on** to stop using an image. Then it can only make new ones.

## Good to know

- The plan is made on your computer with a text model that comes with the image models, Qwen3-VL 4B, so there is nothing extra to download. Without it, the Agent uses another one you have, like Qwen3-VL 8B (on cards with 12 GB or more) or Qwen 3. With no text model at all, the empty Agent page shows which one fits your card and downloads it in one click. A plan takes about a second.
- On a card with 12 GB or more, you can download **Gemma 4 E4B**, which planned better in our tests (98% of 141 requests right, against 91%). Click the name of the model at the top of the page to download it and to choose who thinks for the Agent: **Automatic**, Gemma 4 E4B or Qwen3-VL 4B. It is the same choice as in **Settings → Performance → Text models**, and it also applies to the Carousel texts. See [Text models for your card](./your-card#text-models).
- **Run plans without asking** (in the **Review before running** menu under the text box, or in **Settings → Agent**) skips the confirmation. Even then, the Agent can only create: it never downloads, deletes or changes settings.
- If you ask for something it can't do, it answers without steps.
- **New chat** starts a new conversation; the old one stays under **Chats**. Results stay in the [History](./data).
- Agents outside the app, like Claude Code, connect through [MCP](./agents).
