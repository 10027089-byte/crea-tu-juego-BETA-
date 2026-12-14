# Working on this Boxity game

This project was created by the **Boxity MCP**. It is a real, playable Boxity game with every
Boxity SDK feature already wired. Your job is to turn it into the game the developer wants
**without breaking that wiring**.

## How changes reach the preview

- One game, one path. The only remote that deploys is **`boxity`**; push with
  `git push boxity HEAD:dev`. Every push to `dev` rebuilds the live preview on bloxity.io (the
  developer's AI workspace and their share link update by themselves).
- Never `git init` a new repo, add another deploy remote, create a GitHub repo or Boxity Hosting app,
  or write a deploy workflow for this game: none of them reach Boxity. If this folder ever lost its
  `boxity` remote, call the MCP `connect_workspace` tool instead of improvising.
- **Never push `main`.** Publishing is done only through the Boxity MCP `publish_game` tool.
- `whoami` says how this account publishes. If its games go through review, the developer adds the two cover images on
  their Create page before `publish_game` submits the game, and it goes live when a reviewer approves it. Every push during
  a review becomes a new version. Read reviewer comments with `get_publish_status`.
- Nobody needs to run the game locally to see it. Use the MCP `get_preview_status` tool to read build errors after a push, and
  `audit_sdk` to see the preview's console errors.
- Do not add a `.github/` directory: builds are run by Boxity, not by GitHub Actions.

## The Boxity SDK checklist

The Boxity MCP tools are the checklist:

1. `audit_sdk` — checks this repo against every Boxity SDK feature that applies to the game.
2. `integrate_sdk` — tells you exactly what to add for anything missing, with the right
   docs.bloxity.io section.

Run `audit_sdk` after every meaningful change. A game can only be published when every
applicable feature passes. Full SDK reference: docs.bloxity.io.

## Rules the code must keep

- Load the SDK only from `https://sdk.bloxity.io/v1/legion-sdk.min.js` (the script tag in
  `client/index.html`). Never bundle, vendor or npm-install it.
- Call `Legion.SDK.init({ gameSlug })` exactly once (`client/src/boxity.ts`).
- Every Boxity URL comes from `Legion.SDK.environment()` in the client and from the
  `BLOXITY_*` environment variables on the server. Never write platform host names into code.
  The game runs on production and staging from the same build.
- Connect to the game server only through `Legion.SDK.net.resolveEndpoint(...)`; never open a
  socket to a `*.host.bloxity.io` address.
- The server verifies every player with `/v1/auth/game-token/verify`; never trust a name or id
  the client sends. The verified `user._id` is the only account id (saves, stats, rewards, Gems);
  no token or a refused one means a guest with an id the server makes. Never read `userId` /
  `profileId` from the join options, never `jwt.decode()` a token, never fall back to a client id
  when verify fails (`audit_sdk` blocks publishing on these). Stats and rewards come from
  server-owned state only.
- The frame loop must never throw: one exception stops three.js's animation loop for good and
  the game freezes. Read room state with optional chaining (`state.players?.get(...)`); the
  room exists a moment before its first state arrives.
- Room size is the game's decision; server capacity is Boxity's. Pick players per room for the
  gameplay, record it as `roomSize` in BLOXITY_CODE_METADATA.md and use the same number for the room's
  `maxClients` and the client's `MAX_PLAYERS`. Never set or deploy a `seatCap`: Boxity measures CPU per
  player and decides how many rooms (and how much CPU) each server pod gets.
- Every player is drawn with the Boxity character (`{staticUrl}/avatars/player.glb` + the
  whole equipped look). No placeholder capsules or boxes, even while loading.
- Boxity's platform character kit draws the whole look when it is on: `client/src/avatar.ts`
  asks `Legion.SDK.character.canDress(outfitKey)` and then `character.dress(...)` dresses the rig
  (every item type, including ones Boxity adds later, and the body shape). The look travels as one
  outfit key (`avatar.getOutfitKey()`, sent with the descriptor). Keep this path and its fallback.
- The fallback (older SDK, kit switched off, custom characters) draws the whole look itself.
  The whole look means: the skin texture from `avatar.getSkinTextureUrlFor()` (pants, shirt and
  face drawn on), the six body parts, all seven proportions, the hat and back item, and every slot
  in `avatar.getAccessorySlots()` (hair, mask, neck, chest, waist, hand, shoes, and any slot Boxity
  adds later). Most players wear hair, masks and hand items, not hats. `client/src/avatar.ts` loops
  over the SDK's slot list; keep it that way and never hardcode a slot list, and relay every
  equipped id (the room relays the whole `getEquipped()` object).
- A worn custom character (`characterId` in the equipped ids) replaces player.glb for that player:
  `client/src/avatar.ts` resolves it with `avatar.getCharacterFor()` and fits accessories with
  `avatar.characterAccessoryMatrix()`. Keep that, keep `characterId` in what the room relays, and
  fall back to the regular avatar when it resolves to null (docs.bloxity.io > Custom characters).
- Walking animations (optional): players can buy a walk on Boxity; it is `walkId` in the equipped
  ids ('-1' = the game's walk). `client/src/avatar.ts` resolves it with `avatar.getWalkById()` and
  plays it instead of the procedural walk, keeping idle/air. Keep `walkId` in what the room relays
  and never add a walk picker (docs.bloxity.io > Walking animations).
- Platform UI (docs.bloxity.io > Platform UI rules), checked by the audit on desktop and phone:
  - Boxity draws the menu (☰) and pause menu, chat, the emote picker, the avatar editor,
    Invite/friends/parties, the leaderboard trophy and sign-in/sign-out. Never build a Menu,
    Pause, Settings, Invite, Share, Sign in, Sign out, chat, emote or avatar button or panel in
    the game, and never call `auth.showAuthPopup()` or `auth.logout()`. Showing the player's
    name (from `auth.onUserChanged`) is fine.
  - The game still: opens the Boxity menu on Escape with `portal.showMenu(true)`, shows chat
    bubbles over heads, plays emotes, and reports its room with `game.updateRoom(roomId)` so
    Boxity's Invite lands friends in it.
  - Boxity's toolbar and chat feed cover the top-left corner (nearly the whole top edge on
    phones). Never put game UI there. Read `Legion.SDK.ui.onReservedAreasChange(areas => ...)`
    (or the CSS vars `--boxity-ui-top` / `--boxity-ui-left`) and keep every HUD element out of
    those rectangles at every screen size; `client/src/hud.ts` shows the pattern.
- Joining a game server is part of loading: keep the loading screen up (`game.loadingStep(...)`
  naming each step, e.g. "Finding a server") until the player is in a room or has fallen back to
  solo, then call `game.loadingEnd()`. Never end loading first and show "Finding a server" or
  "Connecting" inside the game (`audit_sdk` checks this; `client/src/main.ts` shows the order).
- Keep the game playable on phones: touch joystick + buttons for every action, safe-area
  padding, resize handling.

## Defaults to keep unless the developer asks

These are not rules, but every game starts with them and keeps them unless the developer asks
for something different. They are what makes a Boxity game feel good.

- **Smooth controls.** `client/src/player.ts` is the reference controller: momentum (it speeds
  up, brakes and turns smoothly), air control, coyote time and jump buffering, and a damped orbit
  camera that never clips the ground. Reshape the game around it; retune its constants for the
  game's feel rather than replacing it with instant velocity or a rigid camera. Other players move
  and turn with frame-rate-independent smoothing (`client/src/main.ts`).
- **Web-friendly performance.** Games must run well on weak laptops and phones:
  - share geometries and materials (one material per colour), use `InstancedMesh` for many
    copies, and set `matrixAutoUpdate = false` on things that never move;
  - no allocations in the frame loop (reuse vectors), no per-frame DOM or layout work;
  - cap the pixel ratio and shadow-map size by the `graphics_quality` setting, cast shadows only
    from things that matter, keep textures at 1024 px or less and compressed where possible;
  - pose distant players less often, keep draw calls in the low hundreds, and keep the client
    bundle near the starter's (about 250 KB gzipped) plus the game's own assets.
- **The UI kit.** `client/src/style.css` defines the look (reference: Boxity's Growden hub):
  chunky game buttons with a hard drop shadow (`hud-button` + `hud-primary`/`hud-shop`/`hud-ad`,
  `hud-big` for a main call to action), dark translucent pills for info, `hud-panel` for menus
  and results, heavy type. Build new UI from these tokens and components, recolouring the tokens
  to fit the game. Avoid the generic AI look: gradient blobs, glassmorphism everywhere, emoji as
  icons, thin pastel cards.

## Ads

Boxity runs every ad itself, over the game: never load an ad script or draw ads or ad placeholders.
- Ad breaks: pause and mute in `Legion.SDK.ads.onBreakStart`, resume in `onBreakEnd` (`client/src/main.ts`).
- Rewarded ads: show the button only while `ads.isAvailable()`; grant only on `status === "completed"`.
  The reward is granted by the server: the client sends `result.rewardToken` (the `adReward` room
  message) and `Server/src/adRewards.ts` checks it with `POST {BLOXITY_API_URL}/v1/ads/reward/verify`
  before granting. Placement names are lowercase letters, digits and hyphens (`jump-boost`).
- Screen ads (required): ask the developer which screens the game has. Right after init, list them
  all once with `Legion.SDK.ads.declareScreens({ menu: {}, results: {}, gameplay: {} })`, always
  including `gameplay`. Then call `Legion.SDK.ads.screen(type)` every time one opens: `menu`, `lobby`,
  `results`, `panel` (leaderboard, shop, inventory) or `gameplay`, and `.hide()` when it closes.
  A screen may set where banners start with `slots: [{ position, sizes }]`, using any position and
  size; Boxity's admins can change it later. Keep each screen's UI in the centre.
- Gameplay ads are off by default: reporting `gameplay` shows nothing. Ask the developer whether they
  want banners while playing, and only then declare `gameplay: { show: true }`.
  The Create preview shows where each banner will go.

## Declaring what applies

`BLOXITY_CODE_METADATA.md` frontmatter declares the game's traits: `multiplayer`, `character`,
`store`, `rewards`, `progress`, `pointerLock`, `canDie`, `hasScore`, `badges`. They decide which SDK features the audit
requires.

`canDie` is the developer's call, never yours: ask them whether the player can die and respawn
(health reaching 0, killed, eliminated), and whether a fall that resets the player should count.
If yes, set `canDie: true` and wire `Legion.SDK.deathScreen` (docs.bloxity.io > Death screen): the
game's own Respawn button shows Boxity's countdown and respawns only when `respawn()` returns true.
This starter's falls reset the player at once, so it ships with `canDie: false`.

`hasScore` is the developer's call too: ask whether the game has a score players compete on and which
boards they want (what each counts, higher or lower wins, daily/weekly/monthly reset). If yes, keep
`hasScore: true`, list the boards in `client/src/boxity.ts` `LEADERBOARDS` and `Server/src/leaderboard.ts`
(the same list), and call `queueScore(userId, board, score)` where the server changes the score (the
amount gained on a `sum` board, the score itself on `best`/`latest`)
(docs.bloxity.io > Leaderboards). Scores come from server state only, never a client message. A new board
id creates a board; an existing board's settings change only in the Boxity dashboard. The starter ranks
coins on a weekly board. If the answer is no, set `hasScore: false` and remove the leaderboard wiring.

`badges`: ask the developer whether the game gives badges and, for each, its name, what earns it and its rarity
(common, uncommon, rare, epic, legendary). Never choose them yourself. The list is `Server/src/badges.ts`; the server
declares it when it starts and gives a badge with `awardBadge(userId, key)` from server-owned state, never from a
client message. Keys are permanent. Boxity draws the popup and lists badges on the game page: never draw one. Each
badge needs a square picture that reads as a circle (`client/public/badges/`). No badges: set `badges: false` and
empty the list.

Set one to `false` only when it is truly untrue (for example, the game sells
nothing → `store: false`), and add a line under **Not applicable** saying why. The developer's
reviewer sees those reasons. Keep `name`, `genre`, `features` and the description accurate, and
set `completed: true` only when the game genuinely plays end to end.

## Events and knobs

Boxity runs events on every game by itself (Double Coins weekends, a winter look, low gravity...).
The game only says what may change, its **knobs**, and applies the values Boxity sends. Never build an
events screen, banner or countdown: Boxity draws all of that.

- `Server/src/events.ts` declares `KNOBS` when the server starts and follows the live values. Keep the
  starter knobs, and add knobs that fit the game: its own rewards (`gemsDropMultiplier`), spawns
  (`goldenEggRate`), rule numbers (`roundSeconds`), maps or modes (a `choice`). Each needs a range you
  have played at both ends, a plain `describe`, and tags. Knob keys are permanent.
- Give every reward that has a multiplier knob through `reward(save, "coins", amount)`, never
  `coins += n` directly: the audit refuses direct increments, because events could not double them.
- Read rules and spawn knobs on the server with `knob("bonusCoinRate")`; the room sends every value to
  clients in a `knobs` message, and `client/src/knobs.ts` applies the look and movement ones.
- A knob declared in `KNOBS` must be applied somewhere. If the game has no use for one (no sky, say),
  remove it rather than leave it doing nothing.
- docs.bloxity.io > Events and knobs.

## Where things are

See the folder map in `BLOXITY_CODE_METADATA.md`. Coin spots and the goal exist in both
`client/src/world.ts` and `Server/src/rooms/ArenaRoom.ts`; change them together. Gems prices
live in `Server/src/products.ts`: the server declares that list when it starts, which also puts it in the
Game Store on the game's page, and collects purchases through `Server/src/store.ts`. `AD_REWARDS` in `products.ts` is the "Watch Ads for Rewards" tab. Icons are shown as circles. Never put a price in the client. Games that go
through review cannot sell for Gems yet: their `client/src/shop.ts` has the shop closed, `products.ts` is empty, and
`audit_sdk` blocks any `gems.requestPurchase` call. Rewarded ads work as usual.
