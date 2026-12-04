#!/bin/bash
set -e

echo "Updating system..."
apt-get update

echo "Installing system dependencies..."
apt-get install -y libgl1-mesa-glx libglib2.0-0 curl python3-pip python3-venv

# Check if requirements.txt exists
if [ -f "requirements.txt" ]; then
    echo "Installing Python dependencies from requirements.txt..."
    # Using --break-system-packages because Vast.ai containers often run as root without venv
    # and we want these globally available in the container
    pip install -r requirements.txt --break-system-packages
else
    echo "requirements.txt not found!"
    exit 1
fi

# Install Node.js dependencies
if [ -f "package.json" ]; then
    echo "Installing Node.js dependencies..."
    # Assuming node is already installed in the Vast.ai template, if not, we might need to install it
    # But usually PyTorch templates don't have Node.js.
    
    # Check if node is installed
    if ! command -v node &> /dev/null; then
        echo "Node.js not found. Installing Node.js..."
        curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
        apt-get install -y nodejs
    fi
    
    npm install
fi

echo "Setup complete!"
