# Star Connections — design proposal

## The map entrance

One of the map stars is randomly chosen as the game entrance. It gets a small sparkle animation and a short “Connections” label. Clicking it opens a puzzle; the other stars keep their existing photo behavior. Keep the chosen star in the same place for the whole session so it cannot jump away while someone is trying to reach it.

## The puzzle

Each board has 16 keyword tiles arranged in a 4 × 4 grid. The tiles describe four different photos, with four terms per photo. The player selects four tiles and submits them. A correct set reveals that photo and moves the four terms into its solved card. Incorrect sets stay selected and report how many words are away from the closest group. Guesses are unlimited. After an incorrect submit, a Hint button highlights the matching subset within those four selected clues.

The solved photo cards appear above the remaining tiles. This makes the reveal itself the reward and keeps the grid focused. Shuffle, Deselect all, and Submit controls sit beneath the grid. After all four groups are solved, the game returns to the map and records the four photos as found.

## Keyword cleanup proposal

I counted each normalized keyword at most once per sidecar. The review cutoff below is 20 or more photos out of 415 (4.8%). These 30 exact phrases are candidates to remove from the Connections clue pool. Per your direction, `christmas tree`, `mirror`, `trees`, and `lights` remain eligible even though they meet the frequency cutoff. No sidecar files have been changed.

| Keyword | Photos |
| --- | ---: |
| two people | 218 |
| smiling | 171 |
| jeans | 51 |
| window | 49 |
| close-up | 44 |
| man | 44 |
| woman | 42 |
| person | 39 |
| kissing | 34 |
| sky | 34 |
| shoes | 32 |
| black shirt | 29 |
| curly hair | 29 |
| building | 28 |
| sunlight | 28 |
| backpack | 26 |
| close together | 26 |
| buildings | 25 |
| t-shirt | 25 |
| water | 25 |
| beard | 24 |
| phone | 24 |
| flowers | 23 |
| green jacket | 23 |
| reflection | 23 |
| striped shirt | 23 |
| clouds | 22 |
| headphones | 22 |
| curtains | 20 |
| hand | 20 |

Before removing them from stored metadata, I recommend considering close variants together while preserving the explicit keep list above. The demo uses specific sample clues and does not change any real sidecar.

## Prototype contents

`../connections-demo.html` is a playable front end for the proposed loop. It has a random special star on a Leaflet/OpenStreetMap map, a four-group Connections board, unlimited guesses, distance feedback, a subset hint, shuffle/deselect controls, and four sample-photo reveals. For the demo, the portal is the only marker on the map so it is easy to find. The photos and puzzle words are illustrative, not pulled from the private library.
