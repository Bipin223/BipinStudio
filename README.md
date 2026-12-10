# Bipin Studio

An After Effects CEP extension that acts as a studio panel — alignment, flow,
layer creation, text, export, and AI tools in one place.

**Version:** 1.4.2
**Host:** Adobe After Effects 2024+ (`AEFT [18.0, 99.9]`)
**Extension ID:** `com.bipinstudio.panel`

## Download

Grab the whole repo (green **Code** button → **Download ZIP**) or clone it:

```bash
git clone https://github.com/Bipin223/BipinStudio.git
```

The source lives in the [`BipinStudio/`](BipinStudio) folder.

## Install

1. Copy the `BipinStudio` folder to:
   `%APPDATA%\Adobe\CEP\extensions\BipinStudio`
2. Or run [`BipinStudio/Install Bipin Studio - Windows.bat`](BipinStudio/Install%20Bipin%20Studio%20-%20Windows.bat)
   which does the copy and enables CEP debug mode.
3. Restart After Effects.
4. Open it from **Window → Extensions (Legacy) → Bipin Studio**.

To remove it, run `Uninstall Bipin Studio - Windows.bat`.

## What's new in 1.4.2

- Added the Bipin Studio logo to the panel header and the About card.
- Trim and the other layer tools now reuse your last clicked layer when nothing is selected.
- Shift+Sequence gives the same timing as normal Sequence but stacks the first clip on top, each next clip one row lower (a staircase).
- The About card is name-only, and the General workspace keeps its three-column look in narrow and contracted panels down to 300 px wide.

## Project layout

```
BipinStudio/
  CSXS/manifest.xml            CEP manifest (bundle id, version, host)
  client/
    index.html                 panel UI
    css/app.css                panel styles
    js/app.js                  panel logic
    assets/                    author image
    fonts/                     Inter (variable)
  host/
    BipinStudioHost.jsx        ExtendScript host (AE-side API)
  release-tools/
    Set Version.ps1            bumps the version everywhere
    Build GitHub Release.ps1   builds the release zip + sha256
  changes.txt                  changelog
```

## Notes

- After editing anything in `BipinStudio/`, re-run the install batch file and
  restart After Effects — AE loads the copy in
  `%APPDATA%\Adobe\CEP\extensions\BipinStudio`, not this folder.
- API keys entered in the panel are stored through the host script and are
  never written into saved chat history.

## History

`BipinStudio-1.1.0.zip` is the old packaged release kept for reference.

## Credits

Developed by **Bipin Rizal** ([Bipin223](https://github.com/Bipin223)).
