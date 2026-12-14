---
name: "Crea tu Juego (Beta)"
slug: crea-tu-juego
genre: obby
keywords: [obby, platformer, coins, multiplayer, starter]
multiplayer: true
# Players per room (match), chosen for the gameplay (2-100). Boxity decides how many rooms one server pod runs.
roomSize: 8
controls: [WASD or arrow keys to move, Space to jump, drag or click to look, Escape for the menu, touch joystick and Jump button on phones]
features: [Boxity avatar, coins, goal platform, weekly coins leaderboard, badges, Boxity events (knobs), rewarded-ad jump boost, emotes, chat bubbles, parties, friend invites]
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

# Boxity Starter

A small third-person arena: run across the platforms, collect coins and reach the goal.
Every Boxity SDK feature is already wired; reshape the game, keep the wiring.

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
