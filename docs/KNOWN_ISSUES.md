# Known issues and limits

- **It does not look like Unreal Engine 5.** It is a strong browser renderer: no ray tracing, no screen-space reflections, and terrain detail comes from generated textures.
- The JF-17 is modelled from general knowledge of its shape, not from measured drawings. Small proportions will be off.
- **Direct rooms can fail** when both players are behind strict networks, which is common on mobile data. The game then says that the other side did not answer. A server deployment (Vercel or VPS) removes this problem.
- In a direct room the owner's tab must stay open and on screen on phones. If the owner leaves, the match ends.
- If a game server restarts, its rooms are lost.
- Ctrl+W can close the tab outside full screen.
- The world repeats every 49 km, and buildings have no collision.
- Only one online mode, 1v1. Accounts, friends, campaign, more aircraft and the rest belong to later phases.
