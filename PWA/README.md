# Fitzgerald Finance on iPhone and iPad

Open the household's HTTPS ngrok URL ending in `/finance/` in Safari. If ngrok displays a notice, tap **Visit Site** first. Wait for the Fitzgerald Finance sign-in page.

1. Tap **Share** and **Add to Home Screen**.
2. Enable **Open as Web App** if shown, then tap **Add**.
3. Open the new icon while online. Sign in with your household account. Each person can have a separate login to the same household.

The PC, Finance server, gateway, and ngrok must be running. If the public hostname changes, install from the new address. If a save is pending, keep the app open and retry after reconnecting.

## How this installation works

The Finance server supplies the same Jade page and shared API to Android, desktop, and Apple devices. No second database, port, or tunnel is required. The public entry point is the Finance route, not this source folder.

The server exposes the three PNG icons and the offline screen from this directory. The root `manifest.webmanifest` and `sw.js` use relative URLs so their scope stays inside the Finance route even behind the gateway. The worker caches only the offline screen and leaves API requests to the live server. The offline screen becomes available after the worker installs successfully and while the device retains its cache.

The PNGs are opaque square renders of the project’s `icon.svg` at 180, 192, and 512 pixels. When changing the offline screen, increment the cache version in `sw.js`.
