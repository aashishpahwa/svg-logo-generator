# Deploying to Vast.ai

This guide explains how to deploy and test the SVG Logo Generator project on a Vast.ai GPU instance.

## 1. Select a Template
*   Go to [Vast.ai Console](https://console.vast.ai/create/).
*   Choose the **PyTorch** template (e.g., `pytorch/pytorch:latest` or similar recommended one).
*   Ensure **SSH** is enabled.
*   Click **RENT**.

## 2. Connect to the Instance
*   Copy the SSH command provided by Vast.ai (e.g., `ssh -p 12345 root@1.2.3.4`).
*   Paste it into your local terminal (PowerShell, CMD, or Terminal).

## 3. Setup the Project
Once connected to the server, run the following commands:

```bash
# 1. Clone the repository (replace with your actual repo URL)
git clone <YOUR_REPO_URL> vector-vision
cd vector-vision

# 2. Make the setup script executable
chmod +x setup.sh

# 3. Run the setup script
# This installs system dependencies (Node.js, libgl1) and Python packages
./setup.sh
```

## 4. Environment Variables
Create a `.env` file in the project root with your API keys:

```bash
nano .env
```

Paste the following content (fill in your keys):
```env
MIMO_API_KEY=your_mimo_key
POLLINATIONS_API_KEY=your_pollinations_key (optional)
# Add any other necessary env vars
```
Press `Ctrl+X`, then `Y`, then `Enter` to save.

## 5. Run the Server
Start the application:

```bash
npm run dev
```
Or if you want to run it in production mode:
```bash
npm run build
npm start
```

## 6. Accessing the App
*   Vast.ai usually does not expose ports 5000/5173 directly to the public internet unless you configure port forwarding or use their proxy feature.
*   **Option A (SSH Tunneling - Recommended for Testing):**
    On your **local machine**, run:
    ```bash
    ssh -L 5000:localhost:5000 -p <VAST_PORT> root@<VAST_IP>
    ```
    Then open `http://localhost:5000` in your local browser.

*   **Option B (Vast Proxy):**
    If the instance supports HTTP proxying, check the Vast.ai UI for the "Open" button or proxy URL mapping.

## Troubleshooting
*   **OpenCV Error:** If you see `ImportError: libGL.so.1: cannot open shared object file`, run `apt-get install libgl1-mesa-glx`. (The `setup.sh` script handles this).
*   **CUDA Error:** If `onnxruntime-gpu` fails, ensure the correct CUDA version is installed in the Docker image. The `setup.sh` installs `onnxruntime-gpu`.
