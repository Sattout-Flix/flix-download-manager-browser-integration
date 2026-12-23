**English** · [العربية](README.ar.md)

<p align="center"><img src="docs/youtube.webp" alt="The download button on a YouTube video, with its list of qualities" width="860"></p>

<h1 align="center">Flix Download Manager Browser Extension</h1>
<p align="center"><b>Hands the downloads of your browser over to <a href="https://github.com/Sattout-Flix/flix-download-manager">Flix Download Manager</a>.</b></p>

You don't have to download it from here: it comes with the app. Open *Tools*, then *Install Browser Extension*, and follow the three steps.

## What it does

- **A download button on YouTube videos**, with every quality from 144p to 4K, MP3 and M4A
- **Catches downloads** by their file type, and leaves out the sites you don't want
- **Selected links**: select some text with links in it and download them all
- **A download button above the videos of other pages**, also when the player is in a frame. It finds HLS and DASH streams by themselves, also those with separate audio, and shows the qualities of the video it is on. Encrypted streams don't get one, as the app doesn't download them

Press the extension's icon to switch each of them on or off. It talks to the app on your own computer, and to nobody else.

## Build it yourself

You need [Node.js](https://nodejs.org) 22.

```bash
npm ci
npm run build:chrome    # the extension, in dist/chrome
npm run pack:chrome     # the same as a zip
```

The `key` in the manifest gives the extension its ID, `lofpembkagoccmlmbmndjdodiiljbhgj`. The app is tied to that ID, so don't change it.

## Credits and license

A modified version of [AB Download Manager Browser Integration](https://github.com/amir1376/ab-download-manager-browser-integration) by [AmirHossein Abdolmotallebi](https://github.com/amir1376), under the [Apache License 2.0](LICENSE). What was changed: the name, logo, look and identifiers, and the download button on YouTube videos.

The video in the picture is *Big Buck Bunny* by the [Blender Foundation](https://peach.blender.org) (CC BY 3.0). The extension has no ties to AB Download Manager, YouTube or Google.
