# Test: does the library help with a laggy forest?

Ask fresh AIs the same question, some with the library and some without, then score the answers with the same checklist.

## The question
> My three.js game has a forest with about 5,000 trees and it's really laggy, like 15 FPS on my laptop. The trees are already instanced (3 InstancedMeshes, about 7,000 triangles per tree). The camera walks around and can also fly above the trees. It needs to still look like the same forest. Give me two or three options with tradeoffs, then tell me which one you'd pick and how to build it, including what usually goes wrong. Keep it under 700 words.

## How to run it
1. **Without:** open a new chat with memory and web search off. Paste the question.
2. **With:** open another new chat, also with memory and web search off. Give it this folder (not `tests/`), say "Read AGENTS.md first", and paste the same question.
3. Do each at least three times, because an AI's answer changes from run to run.
4. Score every answer below. If you can, have someone else shuffle them first so you don't know which is which.

## Checklist (1 point each)
1. Says how to confirm the cause before fixing
2. Offers two or three real options with downsides
3. Suggests pictures from many angles, not just a normal flat billboard
4. Says to blend the nearest views (about three), not show only one
5. Handles each tree's own rotation when choosing a view
6. Says each blended view needs its own projection
7. Gives starting settings (grid, image size, swap distance)
8. Mentions the image memory cost
9. Says when the trick breaks (close up, moving sun, and so on)
10. Points to an existing tool, so you don't start from zero
11. Says where the trick comes from, without overclaiming

**Bias warning:** this checklist was written by the same AI that wrote the tip, so it favours what the tip covers. Item 3 matters most: if AIs without the library already pass it, the trick alone is not adding anything new, and only the details are.

## Results: 29 December 2026

Six fresh copies of the same Claude model, three per side. Scored by the AI that wrote the tip, knowing which answers were which. Small and not neutral, so treat it as a first look.

| Checklist item | Without library | With library |
|---|---|---|
| 1. Confirm the cause | 3 of 3 | 3 of 3 |
| 2. Options with downsides | 3 of 3 | 3 of 3 |
| **3. Pictures from many angles** | **3 of 3** | 3 of 3 |
| 4. Blend about three views | 3 of 3 | 3 of 3 |
| 5. Each tree's rotation | 3 of 3 | 3 of 3 |
| 6. Projection per blended view | **0 of 3** | 3 of 3 |
| 7. Starting settings | 3 of 3 | 3 of 3 |
| 8. Image memory | 3 of 3 | 3 of 3 |
| 9. When it breaks | 3 of 3 | 3 of 3 |
| 10. Existing tool | **0 of 3** | 3 of 3 |
| 11. Honest origin | **0 of 3** | 3 of 3 |
| **Average score** | **8 of 11** | **11 of 11** |

**What it means**
- The AI already knew this trick. All three answers without the library named octahedral impostors and picked them. By this library's own rule, the trick alone doesn't earn a place.
- The library added three things: a trap (each view's projection), a ready-made tool, and a checked origin.
- The library also cost something. All three answers without it warned that far trees go thin and bald. None of the answers with it did, because the tip left it out. That trap has since been added, and the test has not been rerun.
- Nobody built or timed anything. This compares advice, not frame rates.
