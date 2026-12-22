---
description: Make a new image follow the outline, the depth or the pose of a photo (ControlNet) with Z-Image Turbo in FramesUI.
---

# Guide from a photo

Like the pose in a photo, the shape of a building or the layout of a room? Use the photo as a guide: FramesUI makes a new image of whatever you describe, with the same composition. This is what other apps call ControlNet.

## How to do it

1. In the **Image** tab, choose **Z-Image Turbo** in **Model**.
2. Under **Guide from a photo**, click **Choose a photo**.
3. Choose what to follow:
   - **Outline**: the lines of the photo. Good for buildings, products and drawings.
   - **Depth**: what is near and far. Shapes and surfaces are free, so it changes more.
   - **Pose**: only the position of the people, hands included.
4. The first time, click **Download**. Each guide downloads only the files it needs.
5. Next to your photo, the panel shows what the image will follow. Write what the new image shows and click **Generate image**.

To use an image you already made, open it and choose **Use as guide** in its menu. A photo open on the stage has the same button.

## How closely

**How closely** starts at the value that worked best in our tests for each guide: 70% for Outline and Depth, 100% for Pose.

- The new image looks too much like the photo, or a detail of the photo shows up where it should not: lower it.
- The composition drifts away from the photo: raise it.

## Good to know

- The image keeps the shape of the photo, so **Aspect ratio** is hidden. Photos wider or taller than 3:1 are cropped.
- Outline also copies hair, clothes and grass. To change the person or the place completely, Depth or Pose works better.
- Pose needs a person in the photo. When it finds nobody, FramesUI says so instead of generating.
- Extreme poses, such as a split in the air, may not come out whole with Pose. Outline follows them better.
- A guided image takes about twice as long as one without a guide.
- [LoRAs](./styles), styles, count and seed work as usual. The guide does not mix with an input image, [References](./references) or [Compare models](./compare).
- **Variation** keeps the same photo and changes the seed. **Use settings** brings the guide back.
