# Sync service

A small Cloudflare Worker with a D1 database. It keeps the songs and setlists the same on every linked device. The app itself stays on Vercel and works without this.

## Setting it up
1. Create a D1 database named `guitar-tabs` and run `schema.sql` on it.
2. Deploy `worker.js` with the `DB` binding and the `ORIGINS` variable. Fill in the database ID only while deploying; don't commit it.
3. Make a random 16-character code from `0-9 A-Z` without I, L, O and U. Add its SHA-256 hash, never the code: `INSERT INTO libs (lib) VALUES ('<hash>')`.
4. Put the Worker's address in `SYNC_URL` in `js/sync.js`, then publish the app with a new version number.

Never commit the code. Anyone who has it can read and change the songs.

## How it works
- Every change carries the version the device had last seen. If another device got there first, the server returns its version, and the device merges the two and tries again.
- Different details changed on two devices are both kept. If both changed the lyrics, the newer one wins and the other is saved as a second song. An edit beats a delete.
- Replaced and deleted versions stay in the `history` table.
