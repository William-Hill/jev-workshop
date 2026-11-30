# Arcade music

Background loops for Arcade mode, generated locally with [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) (MIT), model `acestep-v15-turbo`, on Apple Silicon (MLX). Instrumental only, no reference audio. Sound effects stay procedural in `src/arcade/sfx.js`, because ACE-Step makes songs, not short one-shots.

| File | Prompt (caption) | BPM / key | Loop |
|---|---|---|---|
| `atlanta-loop.mp3` | instrumental 8-bit chiptune Atlanta trap beat for an arcade maze game, booming 808 bass, crisp rolling hi-hats, bouncy square-wave lead melody, playful and energetic, seamless loop, no vocals | 140, A minor | 32 bars, 54.0 s |
| `workshop-loop.mp3` | instrumental upbeat chiptune arcade game music, bright square-wave melody, punchy retro drums, pulsing synth bass, optimistic 16-bit video game loop, no vocals | 128, C major | 24 bars, 45.0 s |
| `power-loop.mp3` | instrumental intense fast chiptune power-up music for an arcade game, rapid square-wave arpeggios, driving drums, urgent and exciting, no vocals | 170, A minor | 8 bars, 11.0 s |

Each render was 64 s (power: 20 s), seeds 5003 and 4180, 8 turbo steps, no LM planner. The loop is cut on bar lines after the intro, its length is matched to the render's real tempo by cross-correlation, and the last 0.25 s is crossfaded into the start. Encoded as 128 kbps MP3.
