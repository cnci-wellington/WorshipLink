/* The app's version, shown in the top bar, in Settings and on the phone remote (17.7.4).
   For a computer that still has this app under its earlier name (it reads the first number it finds here, and would call
   this website older than itself): CM_VERSION = '1.0.7'
   When releasing, change it here, in sw.js (CACHE) and in the desktop app's package.json — the desktop build stops
   if this one and package.json differ. Must stay ES2017 (old tablets load the remote). */
window.CM_VERSION = '1.0.0';
window.CM_NAME = 'HymnShip';   // (a website without this line is from before the name HymnShip, whose numbers went up to 1.0.6)
