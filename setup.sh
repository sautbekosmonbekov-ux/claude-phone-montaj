#!/bin/bash
# Claude Code cloud environment setup script (paste into: Environment -> Setup script)
set -e
apt-get update -qq
apt-get install -y -qq ffmpeg fonts-dejavu-core > /dev/null
pip install -q faster-whisper gdown
echo "montaj setup OK: $(ffmpeg -version | head -1)"
