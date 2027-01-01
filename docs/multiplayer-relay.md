# The co-op relay

Co-op links the players' computers directly. Many home, phone and office networks
refuse such a link, and then the game has to go through a relay (a TURN server).
Without one, co-op works in one house and fails between two.

The site gets its relay from the repository secret **`RELAY`** when it is built
(`deploy-pages.yml` → `VITE_RELAY` → `src/modules/netcode.ts`).

1. Make an account at a relay service. ExpressTURN gives 1,000 GB a month free.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret.
   Name `RELAY`, value on three lines: address, username, password.

   ```
   free.expressturn.com:3478
   username
   password
   ```

   Or one `https://` address that answers with a login: Metered's credentials
   address, or a Cloudflare Worker that passes on `generate-ice-servers`.
3. Run the "Deploy to GitHub Pages" workflow again.

The login ends up in the published game, so anyone who digs can read it and use up
the allowance. Use an account for nothing else, and change the password if that happens.

**Testing it alone:** add `?relay=only` to the address in two windows on one
computer. The direct way is then refused, so if they join, the relay works.

A server of your own instead: [multiplayer-server.md](multiplayer-server.md).
