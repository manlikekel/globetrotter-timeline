# GlobeTrotter Timeline

Create an app where i input place i traveled to and the date 

Then on the previews side there is a 3d roating map of the word 

Pint to my first location

As i add way points, select state and country around the world from a drop down menu, as i select the preview map moves me on a plane to the next ways point on the map and so on 

And at he end i can make it a video and export

## How it works

- `src/lib/places.ts`: countries and states, with corrected coordinates in `state-coords.json`.
- `src/lib/globe/timeline.ts`: the film as a pure function of time, shared by replay and export.
- `src/lib/globe/scene.ts`: the three.js globe. Map images live in `public/globe`.
- `src/lib/globe/show.ts`: hook, boarding pass, stamps, polaroids, cockpit display, finale and covers.
- `src/lib/globe/rider.ts`: the cartoon traveller riding the plane.
- `src/lib/globe/sound.ts`: flight sounds, music and beat detection.
- `src/lib/studio.ts`, `src/lib/media.ts`: style choices, photos and songs, kept on the device only.
- `src/lib/globe/encode.ts`: frame-by-frame Full HD MP4 export in the browser.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/9f233ff6-3caa-41c2-9604-f22cb5b85a0a).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
