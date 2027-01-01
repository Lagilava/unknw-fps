# The game's own co-op server (optional)

Co-op works without this. Today the players find each other through PeerJS's free public service and, where
a direct link is refused, play through the free ExpressTURN relay. Your own Linux server does both jobs, which helps when

- the players who need a relay are far from the free one (the nearer the relay, the less lag), or
- the free service is down or its allowance is used up.

It does not run the game. One of the players is still the host, so it needs very little: 1 processor, 1 GB of memory,
Ubuntu 22.04 or newer, and a public address. Choose a place near the players, such as Sydney or Auckland for Fiji.

## Setting it up

1. Rent the server, and point a name at its address (an A record, for example `play.example.com`).
2. Open these ports in the provider's firewall: TCP 80, 443 and 3478, UDP 3478 and 49160 to 49660.
3. Copy the `server` folder onto it and run, inside that folder:

   ```
   sudo ./setup.sh play.example.com
   ```

4. Open `https://play.example.com/health`. It should say `ok`.
5. GitHub → Settings → Secrets and variables → Actions → `RELAY`. Put the new address on the first line and leave
   your present login under it. The game uses that one when your server does not answer.

   ```
   https://play.example.com/relay
   free.expressturn.com:3478
   username
   password
   ```

6. Run the "Deploy to GitHub Pages" workflow again. Test with `?relay=only` in two windows.

## What is in it

| File | What it does |
| --- | --- |
| `rooms.mjs` | Finds the players for each other, and gives the game a relay login that works for six hours |
| `turnserver.conf` | The relay (coturn): its limits, and the private networks it must never reach |
| `Caddyfile` | https, with a certificate that renews itself |
| `setup.sh` | Installs Docker, makes the secret, starts everything. Run it again after an update |

Only pages in `ORIGINS` (`server/.env`) get a login: the live game, the desktop app and the Android app. Add an address there
if the game moves, then run `setup.sh` again. `docker compose logs -f` shows what it is doing, `docker compose down` stops it.

Everybody must use the same room server, so if a friend cannot join right after a change, both reload the page.
