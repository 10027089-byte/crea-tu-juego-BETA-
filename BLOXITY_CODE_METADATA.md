---
name: "Crea tu Juego (Beta)"
slug: crea-tu-juego
genre: obby
keywords: [game creator, obby, actions, rpg, historia, sandbox, ia helper, multiplayer]
multiplayer: true
# Players per room (match), chosen for the gameplay (2-100). Boxity decides how many rooms one server pod runs.
# Crea tu Juego: rooms are configurable from 1 to 100 players; the room matches the MAX_PLAYERS ceiling.
roomSize: 100
controls: [Editor: WASD + Q/E + mouse to fly the camera, click a piece to select it, E cycles quick-edit modes (move / lengthen Z / widen X / raise Y) adjusted with arrows or two-finger touchpad scroll on a 0.5 grid, R rotates 45°, C duplicates, X/Delete removes, dock buttons insert pieces, Spawn pad sets the start point · Playtest (▶ PRUEBA): WASD or arrows to move, Space to jump, Escape for the menu, touch joystick and Jump button on phones]
features: [3D game creator (blocks editor with move/stretch/rotate gizmos), playtest mode (▶ PRUEBA), mode selector (Obby, Actions, Historia, RPG, Single Player), minigame player limit 1-12 (global room 100), studio layout (editor window 70% with 14px margins, fixed collapsible AI chat panel), local Mega-Cerebro Arquitecto 3D AI (ia.js: natural-language NLP, difficulty and theme detection, 12 procedural generators — obby/zigzag/spiral, tower, lava bridge, PvP arena, castle, maze, city, trampolines, ice track, story halls — conversational personality, free during Beta, no external servers), named map saving (localStorage) with export/import short codes (CTJ1-), undo/redo (Ctrl+Z/Ctrl+Y, up to 50 steps), combinable block options with removable chips, AI directed editing of the existing map (remove/convert/resize/recolor blocks), publish minigame to in-room lobby (1-12 players, FIFO cap 12) with play from lobby), main menu screen (CREA TU JUEGO vs PRUEBA JUEGOS) with projects list capped at 10 per creator, public game catalog with 4 preloaded example games, search and CTJ1- code importer, manual + 15s autosave, IA Mega-Cerebro v3 (16 structure families with 130+ keywords incl. pool/park/house/floating island, exact color tinting, creative wildcard that always builds, no "did not understand" replies), IA credits, gems plans modal (purchases open at publish), Boxity avatar, weekly coins leaderboard, badges, Boxity events (knobs), rewarded-ad jump boost, emotes, chat bubbles, parties, friend invites]
engine: three
remixable: true
completed: false
# Which Boxity SDK features apply (D3: every feature that applies must pass the audit before publishing).
# Set a trait to false only when it is genuinely untrue for the game, and say why under "Not applicable".
character: true
store: false
rewards: true
progress: true
pointerLock: true
# canDie: ask the developer. Falling off only resets the player here, so no death screen.
canDie: false
# hasScore: ask the developer, and which boards they want. Coins are the score here: a weekly "Coins" board.
hasScore: true
# badges: ask the developer which badges, how each is earned and its rarity. Server/src/badges.ts is the list.
badges: true
---

# Crea tu Juego (Beta)

A 3D game creator for the browser: build maps with blocks (or ask the AI helper for
a JSON map), pick a mode (Obby, Actions, Historia, RPG, Single Player) and press
▶ PRUEBA to play your map with the Boxity character. Every Boxity SDK feature is
wired; the creator UI lives in client/src/{menu,game,bloques,modos,opciones,app}.js.

## Folder map

- `client/` — Vite + TypeScript + three.js. `src/boxity.ts` is the only module that touches the SDK directly.
- `client/src/bloxity-game.ts` — the game's slug on Boxity (filled in by the Boxity MCP).
- `client/src/avatar.ts`, `emotes.ts` — the Boxity character renderer and emote playback.
- `client/src/net.ts` — matchmaker connection, parties, Open Rooms deep links, remote players.
- `client/src/hud.ts`, `touch.ts`, `player.ts`, `world.ts` — HUD, touch controls, movement, arena.
- `client/src/knobs.ts` — applies Boxity event knobs (sky, fog, light, weather, speed, jump, gravity).
- `Server/` — Colyseus game server (Docker). Verifies players, owns coins/goals, stores progress,
  reports rooms and stats, fulfils Gems purchases. `src/events.ts` declares the event knobs and gives
  rewards through `reward()`.

## Not applicable

(none)
