---
id: octahedral-impostors
title: Replace distant trees with one flat card that knows every angle
field: games
topic: performance
symptoms:
  - "my forest is killing my FPS"
  - "the game lags when I look toward lots of trees"
  - "too many triangles in the distance"
  - "my flat billboard trees look fake or pop when I move around them"
works_in: any engine with custom shaders
effort: medium with an existing tool, high from scratch
last_checked: 2026-12-29
approved_by: nobody yet
cold_test: passed, 0 of 3 AIs suggested it when asked "forest makes my game lag" (2026-12-29). All 3 knew it when given a detailed question
---

# Octahedral impostors

**In one sentence:** Photograph a tree from many angles ahead of time, store the photos as a grid in one image, and draw each far tree as a single flat card showing the photos closest to the current camera angle.

## Problem
A detailed tree can have thousands of triangles. Far away it covers a few pixels, but the graphics card still processes every triangle. Multiply by a forest and the frame rate drops.

The usual fix, a flat picture that turns to face the camera (a "billboard"), shows the same side of the tree from everywhere. It looks wrong as soon as you move around it or see it from above.

## Is this really your problem?
Run two quick checks and watch the frame time:

1. **Hide every tree past about 100 metres.** Big improvement: distant trees are the cost, keep going. No change: this tip won't help.
2. **Put the trees back and halve the screen resolution.** Little change: the triangles or the number of draw calls (separate orders sent to the graphics card) are the cost. Big improvement: you are paying per pixel, often from see-through leaves stacked on each other. Impostors may help less then, because their cards have see-through areas too.

Also count draw calls. If every tree is its own draw call, fix that first with instancing (drawing many copies in one order). That alone may be enough.

## The trick
1. **Bake once.** Put cameras around the tree and render it from each one into a grid inside a single image (an "atlas"). A 12 x 12 grid holds 144 views.
2. **Place the cameras with an octahedron.** Unfolding an octahedron, a shape like two pyramids stuck together, turns "direction" into "position on a flat square" with cheap maths. The views end up spread fairly evenly, and the shader can find the right one almost for free. For trees use only the upper half ("hemi-octahedral"), since nobody sees a tree from underground.
3. **Draw far trees as one card each.** The shader takes the direction from tree to camera, converts it to a grid position, and finds the **three** nearest views.
4. **Blend those three by closeness.** This is what stops the tree from snapping between pictures.
5. **Keep real trees up close** and swap at a distance.

## Why it works
The work moves from every frame to once, ahead of time. A far tree now costs a couple of triangles and a few image lookups, however detailed the original was.

Real numbers from Fortnite in 2018: standing in one forest, impostors removed about 500,000 triangles from the frame. The main pine used a 12 x 12 grid and small farm trees got by with 8 x 8.

## Tradeoffs
- **Image memory.** Fortnite's cost about 6.8 MB per tree type. Phones got smaller 1024-pixel images.
- **Draw calls can go up.** Each tree type needs its own material. Fortnite paid around 600 extra draw calls when viewing the whole island.
- **Slight blur** from blending three views. Hard to see when the tree is small on screen.
- **Setup work.** You need a baking step and a custom shader.

## When it breaks
- **Close up.** It is a flat card, and you can tell. The inventor's rule of thumb is to use it when the tree is around a tenth of the screen or smaller.
- **Thin, sparse trees.** Bare branches show noisy errors. Dense crowns look best.
- **Camera below the tree** when you baked only the upper half.
- **Moving sun or weather.** If light is baked into the pictures, it stays put when the sun moves. Bake plain colour plus a second atlas of surface directions ("normals") and light it live.
- **Wind.** The pictures don't move. Sway the whole card slightly, or swap where the motion is too small to see. *(not from the source)*
- **Few trees, or cheap trees.** The setup costs more than it saves.

## Still worth using today?
**Yes for** web games, phones, and engines without automatic detail reduction.

**Check first in Unreal Engine 5.** Its Nanite system reduces detail by itself. Epic wrote that Fortnite moved trees to Nanite in Chapter 4, with roughly 300,000 to 500,000 vertices each. Impostors haven't vanished there, though: a December 2026 bug report on Epic's forum describes Fortnite tree assets that still use them at the farthest distance.

## How to adapt it
Start with an existing tool. Write your own only if none fits.

| Engine | Start here |
|---|---|
| three.js | [agargaro/octahedral-impostor](https://github.com/agargaro/octahedral-impostor), MIT licence, marked work in progress. It isn't a finished npm package, so copy the code in |
| Unreal | [ImpostorBaker](https://github.com/ictusbrucks/ImpostorBaker), the original, made for UE 4.19 |
| Godot | [Godot-Octahedral-Impostors](https://github.com/SIsilicon/Godot-Octahedral-Impostors). Check that it supports your Godot version |

Settings to start from: upper half only, 12 x 12 views, 2048-pixel atlas, swap at about 100 metres. The three.js library's demo draws 200,000 trees with 16 x 16 views, a 2048 atlas and a 100-unit swap.

**Traps that are easy to miss:**
- **Don't show only the nearest view.** It pops at every step. The inventor tried it and blended three instead.
- **Each borrowed view needs its own projection.** Reusing one view's card coordinates for the other two makes the picture slide and distort.
- **Undo each tree's rotation** before picking a view, or a tree turned 90 degrees shows the wrong side. *(not from the source)*
- **Leave empty space around each picture and spread the leaf colour into it.** Otherwise far trees get dark outlines or pieces of the neighbouring picture. *(not from the source)*
- **Keep far trees from going bald.** Shrunken copies of the image ("mipmaps") average leaves with empty space, so crowns thin out with distance. Build the small copies so they keep the same leaf coverage.
- **Swap no earlier than the picture can handle.** If the tree on screen is no larger than its baked picture, the swap is hard to notice and may not need a fade.
- **Trim the card's empty corners.** One developer cut about 30% of the pixels by using a 5-point outline around all views combined. Trimming each view separately didn't help much, because three are blended.

## Who used it
| Who | How sure | Source |
|---|---|---|
| **Ryan Brucks at Epic, for Fortnite.** Published the octahedral version and a free tool in March 2018. He says impostors themselves were not new and credits earlier research | confirmed | [His write-up](https://shaderbits.com/blog/octahedral-impostors) |
| **Bruneton and Neyret, 2011.** Earlier forest research that Brucks cites | confirmed | [Paper](https://hal.inria.fr/hal-00650120/file/article.pdf) |
| **GTA 6.** Players' posts say its distant trees are cards built from many views. We found no statement from Rockstar | worked out by fans | [Post on X](https://x.com/Speclizer_/status/2129993864899420404) (seen only as a search preview), [analysis of a similar screenshot](https://vault80.com/blog/impostors-eight-quads/) |
| **Storm engine**, Blake Kruse's three.js weather simulator | confirmed | No link yet. Before and after FPS not recorded |

Other sources: [three.js forum thread](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735) (demo settings, trimming, swapping), [Vault 80](https://vault80.com/blog/impostors-eight-quads/) (keeping leaf coverage), [Epic on Nanite in Fortnite](https://www.unrealengine.com/tech-blog/bringing-nanite-to-fortnite-battle-royale-in-chapter-4?lang=en-US), [bug report on Epic's forum](https://forums.unrealengine.com/t/12-06-2026-update-broke-master-material-of-trees-impostor/2877983).
