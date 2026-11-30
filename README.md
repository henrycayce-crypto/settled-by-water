# Settled by Water: a virtual gallery

A browser-based 3D gallery built with React, three.js and React Three Fiber.

## Run it locally

```
npm install
npm run dev
```

Then open http://localhost:5173. To test on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address it prints.

## Edit the content

All text lives in `src/content/exhibition.json`: the title, subtitle, wall text (`thesis`), conclusion, and each object's details and label. Separate paragraphs with a blank line (`\n\n`).

Images go in `public/images/` (WebP, at most 2048 px on the long edge), with optional full-size copies in `public/images/full/`. Each object's `wall` sets where it hangs: `door-right`, `right`, `left` or `door-left`, as seen on entering.

## Publish changes

The site deploys to GitHub Pages automatically. Commit and push to `main`, and the workflow in `.github/workflows/deploy.yml` builds and publishes it, usually within two minutes. Progress shows on the repository's **Actions** tab.
