# Bipin Studio

An After Effects CEP extension that acts as a studio panel — alignment, flow,
layer creation, text, export, and AI tools in one place.

**Version:** 1.4.1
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

## What's new in 1.4.1

- Kept the full three-column General workspace visible in a contracted panel down to 471x321, with a compact density mode instead of clipping.
- Gave the four Playhead actions distinct icons for Extend Left, Extend Right, Align In, and Align Out.
- Styled Settings intensity sliders with the WinZal filled track and 14 px thumb, and kept the fill in sync while dragging.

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
