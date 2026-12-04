# SVG Logo Generator - Vast.ai Deployment SOP

Follow this guide to deploy SVG Logo Generator on a fresh Vast.ai instance.

## 1. Rent an Instance on Vast.ai

1.  **Search Criteria**:
    *   **GPU**: NVIDIA RTX 3090 (or better).
    *   **Disk Space**: At least **32 GB** (Models and libraries are large).
    *   **Image**: `nvidia/cuda:12.4.1-cudnn-devel-ubuntu22.04` (Recommended) or any standard CUDA 12+ image.
    *   **Launch Mode**: SSH.

2.  **Rent** the instance and wait for it to start.

## 2. Connect via SSH

1.  Copy the SSH command from Vast.ai (e.g., `ssh -p 12345 root@1.2.3.4`).
2.  **Crucial Step**: You must forward port 5000 to access the web UI locally. Add `-L 5000:localhost:5000` to your SSH command.

    **Command to run in your local terminal:**
    ```bash
    ssh -L 5000:localhost:5000 -p <PORT> root@<IP_ADDRESS>
    ```

## 3. Install & Setup

Once logged into the remote server, run the following commands block-by-block:

### A. Clone the Repository
```bash
cd /workspace
git clone https://github.com/aashishpahwa/Vector-Vision.git
cd Vector-Vision
```

### B. Configure Environment
Create the `.env` file with your configuration:
```bash
cat <<EOF > .env
MIMO_API_KEY=your_mimo_key
POLLINATIONS_API_KEY=your_pollinations_key
IMAGEROUTER_API_KEY=your_imagerouter_key
PYTHON_EXECUTABLE=python3
PORT=5000
EOF
```

### C. Run Setup Script
This will install Node.js, Python dependencies (CUDA support), and NPM packages.
```bash
bash setup_vast.sh
```

## 4. Start the Application

Start the server using the start script (handles GPU paths automatically):
```bash
bash start_vast.sh
```

You should see logs indicating the server is running on port 5000 and the ONNX provider is `CUDAExecutionProvider`.

## 5. Access the App

Open your local browser and go to:
[http://localhost:5000](http://localhost:5000)

---

## Troubleshooting

*   **GPU Usage is 0%**: Run `nvidia-smi` in a separate SSH window to check usage during generation. The process is very fast, so it might spike and disappear quickly.
*   **"Module not found" errors**: Rerun `bash setup_vast.sh` to ensure all dependencies are installed.
*   **Port 5000 already in use**: The start script tries to kill old processes, but you can manually run `pkill -f node` and `pkill -f python`.
