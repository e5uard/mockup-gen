# Formroom

Formroom is a 3D mockup editor for print and packaging. Open the **Shape**, **Material**, **Artwork**, or **Scene** tool to edit that part of the mockup. Use **2D** for a flat wireframe and **Inspect** for a clean view.

Browsers without WebGL use a Canvas viewport with simplified lighting. The mockup stays editable and exports use the same geometry.

## Run locally

Requires Node.js 22.12 or newer. Install [Blender](https://www.blender.org/download/) and make the `blender` executable available on your `PATH` for native `.blend` import and export.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To check a production build locally, use `npm run build` followed by `npm run preview`.

## Hosted build

```sh
npm run build:hosted
```

Serve the generated `dist/` folder at the site root. The hosted editor runs entirely in the browser. Use GLB to exchange models with Blender, or run Formroom locally to work directly with native `.blend` files. The browser library and version snapshots are stored in IndexedDB and are specific to the browser and site address.
