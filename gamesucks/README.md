# Game Sucks

A library of specific, clever tricks from real game projects, written so an AI can find the right one for your problem and fit it to your code.

Your game sucks right now. Someone has probably already fixed the exact thing that sucks about it.

## Use it

1. Download this folder and put it inside or next to your project.
2. Tell your AI: **"Read game-sucks/AGENTS.md, then help me with this: my forest is killing my FPS."**
3. It checks the cause, then gives you two or three options with their downsides. You pick.

## Add to it

Give your AI an article, talk or video and say: **"Read game-sucks/AGENTS.md and draft a tip from this."**
It writes the draft. A person reads it, checks the source link, and puts their name in `approved_by`.

## What counts as a tip

A tip needs all three:

- a **specific problem** ("distant trees eat my frame time")
- a **specific trick** ("swap them for a flat card that picks from pre-rendered views")
- a **real origin**: who used it, with a link

"Reduce your polygon count" is a rule, not a trick. If an AI already gives the whole fix to a beginner who asks in plain, vague words, it stays out. The "cold test" in `AGENTS.md` checks this by asking fresh AIs first.

## What's in the folder

| File | What it is |
|---|---|
| `AGENTS.md` | Instructions the AI follows |
| `INDEX.md` | One line per tip. The AI reads this first so it doesn't have to open everything |
| `TEMPLATE.md` | Blank tip to copy |
| `tips/games/` | The tips. Another field later is just another folder, like `tips/web/` |
| `tests/` | How to check the library actually helps |
