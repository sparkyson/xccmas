Leaflet 1.9.4 is distributed under BSD-2-Clause; see `Leaflet-LICENSE.txt`.
Leaflet.markercluster 1.5.3 is distributed under MIT; see `MarkerCluster-LICENSE.txt`.

The flat map requests only visible tiles from `https://tile.openstreetmap.org/`.
The tile layer includes visible OpenStreetMap attribution and an issue-report link.
Do not prefetch or bundle tiles from that service. Tile requests reveal the
approximate map viewport to OpenStreetMap. The local SVG remains underneath as
an offline fallback and for the globe view.
