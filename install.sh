#!/bin/sh
# dev-studio: one-click install (macOS / Linux). Needs Node.js.
command -v node >/dev/null || { echo "Install Node.js from https://nodejs.org first."; exit 1; }
npx -y github:ankitsundriyal48032-gif/dev-studio install
