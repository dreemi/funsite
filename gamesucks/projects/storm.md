---
title: Storm engine
type: Games
order: 1
date: December 2026
short: A weather simulator you can walk around in. Wind moves over the fields in gusts you can see coming.
made_with: three.js, with Claude
status: Playable
play: https://blakekruse.com/storm/ | Walk into the storm
pic: storm-1 | Lightning over the weather station
pic: storm-5 | A direct hit on the tower. Only 1 in 50 strikes finds the lightning rod
pic: storm-2 | The top of the tower, with a candle lit
pic: storm-3 | The room downstairs
pic: storm-4 | The same field on a clear evening
pic: storm-6 | Looking out from the tower. The far trees are flat pictures
---

Storm engine is a first-person weather simulator set at an old weather station beside a highway. It started with one idea: really hard rain that arrives in waves of wind and mist.

## The weather
One map of moving gusts slides across the whole world. The rain, mist, puddles, grass, trees, radar and sound all read that same map, so the gust you see crossing the field is the gust that hits you. The rain, wind and thunder are real recordings.

You can climb the tower, open and shut the doors, and watch the storm come in on the radar. Shutting a door muffles the storm outside.

## Trivia
- It runs behind the home page of [blakekruse.com](https://blakekruse.com/), with the rain turned down.
- One lightning strike in fifty hits the rod on the tower, and the whole building burns white.
- For a while, black squares kept showing up on screen. A few bad numbers in the lighting were spreading into everything around them. The first fix didn't catch them all, so every material in the game now checks for them.

## The far trees
This is the best trick in it. Most of the distant trees aren't 3D at all. They're flat pictures that know every angle, an idea called **octahedral impostors**. Try it with the tree in the box.

<!--demo-->

<!--trees-->
