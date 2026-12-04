#!/bin/bash

# Stop on error
set -e

echo "=== Starting SVG Logo Generator Setup ==="

# 1. Install System Dependencies & Node.js
if ! command -v node &> /dev/null; then
    echo "[1/4] Installing Node.js..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs git
else
    echo "[1/4] Node.js is already installed."
fi

# 2. Install Python Dependencies
echo "[2/4] Installing Python dependencies (GPU support)..."
# Using --break-system-packages because Vast.ai often uses system python
python3 -m pip install -r requirements.txt --break-system-packages --no-cache-dir

# 3. Install Node Dependencies
echo "[3/4] Installing Node.js dependencies..."
npm install

# 4. Permissions
chmod +x start_vast.sh

echo "=== Setup Complete! ==="
echo "You can now start the server by running: ./start_vast.sh"
