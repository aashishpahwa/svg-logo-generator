@echo off
REM ============================================================
REM  SVG Tracing API - one-click launcher for Windows
REM
REM  First run creates a virtual environment and installs
REM  dependencies. Later runs just start the server.
REM
REM  Optional: set PORT or HOST before running, e.g.
REM      set PORT=9000 && start.bat
REM ============================================================

setlocal
cd /d "%~dp0"

if "%PORT%"=="" set PORT=8008
if "%HOST%"=="" set HOST=0.0.0.0

REM --- locate a Python interpreter ---------------------------
REM  The py launcher is tried first: plain "python" on Windows often
REM  resolves to the Microsoft Store stub, which cannot create a venv.
set PYTHON_CMD=
where py >nul 2>&1 && set PYTHON_CMD=py -3
if "%PYTHON_CMD%"=="" (
    where python >nul 2>&1 && set PYTHON_CMD=python
)
if "%PYTHON_CMD%"=="" (
    echo.
    echo [ERROR] Python was not found on your PATH.
    echo         Install Python 3.10 or newer from https://python.org
    echo         and tick "Add Python to PATH" during setup.
    echo.
    pause
    exit /b 1
)

%PYTHON_CMD% --version >nul 2>&1
if errorlevel 1 (
    echo.
    echo [ERROR] "%PYTHON_CMD%" is not a working Python install.
    echo         If Windows opened the Microsoft Store, install Python
    echo         from https://python.org instead, then run this again.
    echo.
    pause
    exit /b 1
)

REM --- create the virtual environment on first run -----------
if not exist ".venv\Scripts\python.exe" (
    echo.
    echo Creating virtual environment ^(first run only^)...
    %PYTHON_CMD% -m venv .venv
    if errorlevel 1 (
        echo.
        echo [ERROR] Could not create the virtual environment.
        echo.
        pause
        exit /b 1
    )
)

set VENV_PYTHON=.venv\Scripts\python.exe

if not exist "%VENV_PYTHON%" (
    echo.
    echo [ERROR] The virtual environment was not created properly.
    echo         Delete the .venv folder and run this file again.
    echo.
    pause
    exit /b 1
)

REM --- install dependencies on first run ---------------------
if not exist ".venv\.deps-installed" (
    echo.
    echo Installing dependencies ^(first run only, takes a few minutes^)...
    echo.
    "%VENV_PYTHON%" -m pip install --upgrade pip
    "%VENV_PYTHON%" -m pip install -r requirements.txt
    if errorlevel 1 (
        echo.
        echo [ERROR] Dependency installation failed. Scroll up for the reason.
        echo.
        pause
        exit /b 1
    )
    echo installed > ".venv\.deps-installed"
)

REM --- install AI extras on first run ------------------------
REM  NVIDIA: full stack (SAM 3 + SAM 2 object tracing, BiRefNet background removal,
REM  CUDA upscaler). RTX 50-series needs the cu128 torch build - cu121
REM  fails with "no kernel image" on Blackwell GPUs.
REM  No NVIDIA: DirectML build so AMD/Intel GPUs still accelerate the
REM  upscaler and rembg background removal.
REM  Every step is best-effort: a failed extra never blocks the server.
if not exist ".venv\.extras-installed" (
    echo.
    echo Installing AI extras ^(first run only^)...
    where nvidia-smi >nul 2>&1
    if not errorlevel 1 (
        echo NVIDIA GPU detected - installing CUDA stack. This downloads
        echo several GB and can take 10+ minutes. Let it finish.
        "%VENV_PYTHON%" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
        "%VENV_PYTHON%" -m pip install transformers timm einops kornia huggingface_hub
        "%VENV_PYTHON%" -m pip install onnxruntime-gpu nvidia-cudnn-cu12
        "%VENV_PYTHON%" -m pip install "git+https://github.com/facebookresearch/sam2.git"
        REM  SAM 3 weights are gated: set HF_TOKEN or run huggingface-cli login
        "%VENV_PYTHON%" -m pip install "setuptools<81" pycocotools
        "%VENV_PYTHON%" -m pip install "git+https://github.com/facebookresearch/sam3.git"
    ) else (
        echo No NVIDIA GPU found - installing DirectML stack instead.
        "%VENV_PYTHON%" -m pip install onnxruntime-directml
    )
    "%VENV_PYTHON%" -m pip install --no-deps rembg
    "%VENV_PYTHON%" -m pip install pooch pymatting scipy tqdm scikit-image jsonschema
    echo installed > ".venv\.extras-installed"
    echo.
    echo Extras finished. If anything above reported an error the server
    echo still runs - http://127.0.0.1:%PORT%/health shows what is active.
)

REM --- start the server --------------------------------------
echo.
echo ============================================================
echo   SVG Tracing API
echo.
echo   API      http://127.0.0.1:%PORT%
echo   Docs     http://127.0.0.1:%PORT%/docs
echo   Health   http://127.0.0.1:%PORT%/health
echo.
echo   From n8n, POST to  http://127.0.0.1:%PORT%/vectorize
echo   Use 127.0.0.1, not localhost: Node resolves localhost to
echo   IPv6 first, and this server listens on IPv4.
echo.
echo   Press Ctrl+C to stop.
echo ============================================================
echo.

"%VENV_PYTHON%" -m uvicorn app:app --host %HOST% --port %PORT%

if errorlevel 1 (
    echo.
    echo [ERROR] The server exited unexpectedly. Scroll up for the reason.
    echo         If the port is already in use, try:  set PORT=9000 ^&^& start.bat
    echo.
    pause
)

endlocal
