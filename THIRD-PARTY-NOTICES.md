# Third-party notices

## WacOS (MIT snapshot)

The TV Control Center (`tv-home/web/control.js`) takes layout ideas (a tile grid and temperature range bars in the forecast) from WacOS by renzyxx, from commit `2beced5` (2026-11-20), which was published under the MIT License below. It is written again in JavaScript for the TV. Later WacOS versions have a different, source-available license; nothing is taken from them. No WacOS or Apple icons, fonts, sounds or pictures are used.

https://github.com/renzyxx/WacOS

```
MIT License

Copyright (c) 2026 renzyxx

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Online services used by the "New extras"

No code or files from these are copied into this project; the bridge asks them for data while it runs.

- Artwork screen saver pictures: Wikimedia Commons (only photos rated featured or quality, under CC0, public domain, CC BY or CC BY-SA), The Metropolitan Museum of Art, Art Institute of Chicago and Cleveland Museum of Art (only public domain / CC0 works). Each picture is shown with its title, maker, source and licence; pictures are resized (some are cropped to fill the screen), saved on this computer only, and are not part of the project.
- Song length and album: MusicBrainz. Only the song title and artist are sent.
- Album covers: Cover Art Archive. The cover pictures belong to their owners; they are cached on this computer for display only and are not part of the project.
- Sunrise, sunset and air quality: Open-Meteo.

The click sounds are made in code (`tv-home/web/feel.js`); there are no sound files. No lyrics are downloaded: the music screen only shows `.lrc` files you add yourself.

## Fonts

`tv-home/web/fonts/` holds Inter, Antonio and Nunito, all under the SIL Open Font Licence 1.1
(https://openfontlicense.org). Nunito (Latin, weights 600 to 800) is Copyright 2014 The Nunito Project Authors
(https://github.com/googlefonts/nunito), downloaded from Google Fonts. The handwritten welcome words, the icons and
the glass styling are this project's own work; no Apple fonts, icons, sounds or artwork are included.
