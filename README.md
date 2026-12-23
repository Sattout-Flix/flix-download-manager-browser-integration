# Flix Download Manager Browser Extension

A modified version of [AB Download Manager Browser Integration](https://github.com/amir1376/ab-download-manager-browser-integration),
licensed under the [Apache License 2.0](LICENSE).

Main changes: new name, logo and identifiers, and a download button with quality selection on YouTube videos.

You don't have to build it: it's included in the app, see `Tools > Install Browser Extension`.

## How To Build
In order to build this extension locally:
> I am developing this on `Windows` using `npm`, but it should have the same result on other build environments.
```bash
# install dependencies
npm i

# for firefox
npm run pack:firefox
# for chrome
npm run pack:chrome
```

The output zip file containing the extension will be placed at `./dist/<browser_name>.zip`.

## Repositories And Source Code

There are multiple repositories related to the **AB Download Manager** project:

| Repository                                                                                                 | Description                                                                   |
|------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------|
| [Main Application](https://github.com/amir1376/ab-download-manager)                                        | Contains the  **Application** that runs on your  **device**                   |
| [Browser Integration](https://github.com/amir1376/ab-download-manager-browser-integration)  (You are here) | Contains the **Browser Extension** to be installed on your  **browser**       |
| [Website](https://github.com/amir1376/ab-download-manager-website)                                         | Contains the **AB Download Manager** [website](https://abdownloadmanager.com) |

I spent a lot of time to create this project.

If you like my work, Please consider giving it a ⭐.
Thanks ❤️
