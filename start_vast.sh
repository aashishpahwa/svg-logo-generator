#!/bin/bash
# Add all NVIDIA library paths to LD_LIBRARY_PATH
export LD_LIBRARY_PATH=/usr/local/lib/python3.12/dist-packages/nvidia/cudnn/lib:/usr/local/lib/python3.12/dist-packages/nvidia/cublas/lib:/usr/local/lib/python3.12/dist-packages/nvidia/cufft/lib:/usr/local/lib/python3.12/dist-packages/nvidia/cuda_runtime/lib:/usr/local/lib/python3.12/dist-packages/nvidia/cuda_nvrtc/lib:$LD_LIBRARY_PATH

export PORT=5000
export PYTHON_EXECUTABLE=python3

cd /workspace/Vector-Vision
pip install -r requirements.txt

# Build the application for production
echo "Building application..."
npm run build

# Start the application using PM2
echo "Starting application with PM2..."
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

# Install a cron-based recovery loop so the app comes back after Vast pauses/reboots.
bash scripts/install_recovery_cron.sh
