# Globe assets

All files here are self-hosted so the globe never depends on a third-party CDN.

- `earth-8k.webp`, `earth-4k.webp`: colour from NASA Blue Marble Next Generation (public domain),
  relief from Tom Patterson's Shaded Relief (public domain, shadedrelief.com), coastlines
  re-cut from Natural Earth 1:10m land (public domain).
- `surface-2k.webp`: green channel is terrain height (NASA topography), red channel is a water mask.
- `borders.json`: Natural Earth 1:50m country borders (public domain) via `world-atlas`,
  quantised TopoJSON arcs keyed by ISO 3166-1 alpha-2 code.
- `night-4k.webp`: city lights from NASA Black Marble (public domain), via the three.js examples.
