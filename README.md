# Aloha Honey apiary app

A home-screen web app (PWA) for one beekeeper and one apiary. Dark theme, glove-mode inspections, offline first.
All records stay on the device in IndexedDB. No build step, no dependencies.

## How the devices fit together
- The app is a set of static files. Hosted once on an HTTPS address, it installs on iPhone, iPad and laptop.
- After the first open, each device works fully offline: records live on the device, the laptop does not need to be on.
- Sync merges the devices through one private file in a GitHub repository you own. It runs when a device is online.
- Only weather, sync and (later) AI need a connection. Inspections, tasks and records never do.

## Step 1: host the app (about 10 minutes, free)
1. Create a personal account on github.com.
2. New repository, name `aloha-honey`, Public, create.
3. In the repository: Add file > Upload files. Drag in everything inside this folder (index.html, sw.js,
   manifest.webmanifest, and the css, js and assets folders). Commit.
4. Settings > Pages > Source: Deploy from a branch, branch `main`, folder `/ (root)`. Save.
5. After a minute the app is at `https://<your-username>.github.io/aloha-honey/`.
6. iPhone and iPad: open that address in Safari, Share > Add to Home Screen. Laptop: open it in any browser.
The public repository holds only the app code. Your records are never in it.

## Step 2: turn on sync (about 5 minutes, free)
1. Create a second repository, name `aloha-honey-data`, Private, tick "Add a README".
2. Your profile picture > Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token.
   Repository access: Only select repositories > `aloha-honey-data`. Permissions > Contents: Read and write.
3. In the app on each device: More > Sync between devices. Enter `<your-username>/aloha-honey-data`, the token,
   a device name, then Save and sync now.
The token and the AI key stay on each device. Photos stay on the device that took them.

## Updating the app later
Upload the changed files to the `aloha-honey` repository and raise CACHE_VERSION in sw.js.
Devices pick up the new version the next time they open the app online.

## Run it locally on the Mac (for development)
    cd aloha-honey
    python3 -m http.server 8000
Open http://localhost:8000.

## What build 0.2 contains
- Today: live forecast (Open-Meteo), flight conditions, best inspection window, next best step, due tasks
- Hives: production colonies, nucs, new colonies, swarms; queen, box stack, status; one-tap log, feed, treat, harvest
- Inspection: 10 steps in glove mode with autosave, quick check, same-as-last-time, photos, varroa count
- Tasks: advisor rules that state their reason, snooze, dismiss, calendar export for alerts
- Map: 3D draft laid out in rows
- More: location, sync between devices, backup export and import, demo data, change history (audit log)

## Not built yet
Stock and feeding plan, flora and bloom calendar, seasons and reports, AI and voice, the real apiary map.
