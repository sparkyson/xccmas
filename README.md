# Merry Xccmas

A Christmas photo discovery game for a private, local photo library. The game requires the library master password every time it is opened. Photos and movies are encrypted on disk; photo descriptions live in matching plaintext JSON sidecars.

## Build the local library

The source media and sidecars are currently in `local-photos/`. Each media file must have a matching sidecar named by appending `.json` to the filename, for example `IMG_0001.HEIC.json`. The sidecars may include `keywords` and `contextKeywords`. Keep them free of exact GPS coordinates; those coordinates are read from media metadata and stored only inside the encrypted index.

From the project directory, package the files into `private-library/`:

```sh
ruby tools/package_private_library.rb --source local-photos --destination private-library
```

The script asks for a master password twice. It creates:

- `private-library/index.encrypted.json`: encrypted photo records, dates, locations, clues, file references, and the media decryption key.
- `private-library/media/*.vault`: encrypted image previews, originals where needed, and movie files.
- `private-library/sidecars/<matching path>.json`: plaintext per-media keyword JSON, with a matching sidecar for each photo or movie.

Review the package before removing the source folder. After a successful review, the `--move` option removes source media and sidecars only after the package has been built and verified:

```sh
ruby tools/package_private_library.rb --source local-photos --destination private-library --move
```

Exact GPS coordinates are read from EXIF or movie metadata and written into the encrypted index, not the sidecars. Display folder names come from the existing country/city/location folder structure.

## Prepare the GitHub Pages library

The full `private-library/` stays local and is ignored by Git. GitHub Pages has a 1 GB published-site limit, and GitHub rejects individual Git files over 100 MiB, so the full library cannot be published directly.

Create a Pages-ready copy from the encrypted package:

```sh
ruby tools/prepare_pages_library.rb private-library pages-library
```

The script asks for the master password, removes encrypted full-resolution photo originals that the browser game does not use, and splits any remaining encrypted media file larger than 80 MiB into parts. It re-encrypts the index so the game can reassemble those parts before decrypting them. It keeps the movie files and plaintext sidecars. The script refuses to publish a library larger than 900 MiB, leaving room under the Pages limit for the website itself.

Review `pages-library/`, then add and push it with the site. Keep `private-library/` local. Sidecars are plaintext and publicly readable from the published site; exact GPS remains in the encrypted index.

## Run the game

Browsers cannot fetch files from a local folder when a page is opened as `file://`. Serve this project on loopback:

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open <http://127.0.0.1:4173>. Enter the master password to decrypt the index. The game reads the sidecars and requests encrypted media from `pages-library/` as clues are searched and locations are uncovered. Images are decrypted in memory only when their locations are found. Movies use an encrypted frame as the map/collection preview; the encrypted movie can be loaded for playback in the photo detail view.

By default, the password and decryption key are not written to cookies or local storage. To opt in to remembering the password in this browser, open the site with `?remember=1` and unlock the library. Reloading that URL will unlock automatically. The password is stored as plain text in this browser's local storage, so only use this on a device and browser profile you trust. Open the site with `?logout=1` to remove the saved password and return to the locked screen; the one-time `logout` parameter is removed from the address after it runs. A small cookie stores only a library ID and compact found-photo/found-location bitsets. After unlocking, previous discoveries are restored.

## Game files

- `index.html`, `styles.css`, `app.js`: game interface and interactions.
- `data.js`: search, rendering, and library validation.
- `vault.js`, `crypto.js`: encrypted index/media handling.
- `map.js`: Leaflet street map and location clustering.
- The randomly placed gold star opens Picture Connections. Each group uses four normalized clues from one photograph; solving a group loads and collects its encrypted photo.
- `data.js` and `tools/create_keyword_sidecars.py` share the Connections keyword rules: conservative singularization and suppression of the reviewed common terms.
- `assets/vendor/leaflet/`: locally vendored Leaflet and MarkerCluster browser libraries and licenses.
- `tools/package_private_library.rb`: local media encryption/package builder.
- `tools/aes_gcm.swift`: CryptoKit AES-GCM helper used by the package builder because the system Ruby OpenSSL is linked against LibreSSL.
- `tools/media_metadata.m`: local EXIF and QuickTime date/GPS reader.
- `tools/build.py`: bundle the game scripts into `assets/game.js`.

After changing JavaScript source files, rebuild the browser bundle:

```sh
python3 tools/build.py
```

To rerun local visual analysis after placing the unencrypted media under `local-photos/`, run `bash tools/setup_local_vision.sh` once if needed, then `python3 tools/create_keyword_sidecars.py --sidecar-output pages-library/sidecars`. The `normalized-v2` analyzer version makes the indexer revisit sidecars from the previous keyword pass. Analysis stays on this Mac through Ollama; it requires the original media folder. The optional output path copies only the resulting JSON sidecars into the static library.

The map uses Leaflet 1.9.4 and Leaflet.markercluster 1.5.3, both served from this repository. OpenStreetMap raster tiles are loaded only for the area a visitor views; keep the visible attribution in the map. Tile requests reveal the approximate map viewport to OpenStreetMap. Do not prefetch or package tiles from `tile.openstreetmap.org`.

To run the real-browser map interaction check, generate the test page and serve the repository:

```sh
python3 tools/build.py --test
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/tests/browser.html`. It drives mouse drag and wheel events through Leaflet and checks map clustering and photo clicks.
