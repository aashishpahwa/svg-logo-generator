import onnxruntime as ort
import os
import sys

print("Python Executable:", sys.executable)
print("ONNX Runtime Version:", ort.__version__)
print("Available Providers:", ort.get_available_providers())

try:
    providers = ort.get_available_providers()
    if 'CUDAExecutionProvider' in providers:
        print("Attempting to load CUDA provider...")
        model_path = "models/anime.onnx" # Adjusted path for general run
        if not os.path.exists(model_path):
             model_path = os.path.join(os.path.dirname(__file__), "models/anime.onnx")
             
        if os.path.exists(model_path):
             sess = ort.InferenceSession(model_path, providers=['CUDAExecutionProvider'])
             print("Success! Session created with CUDAExecutionProvider (NVIDIA GPU)")
        else:
             print(f"Model not found at {model_path}")
    elif 'DmlExecutionProvider' in providers:
        print("Attempting to load DirectML provider...")
        model_path = "models/anime.onnx"
        if not os.path.exists(model_path):
             model_path = os.path.join(os.path.dirname(__file__), "models/anime.onnx")

        if os.path.exists(model_path):
             sess = ort.InferenceSession(model_path, providers=['DmlExecutionProvider'])
             print("Success! Session created with DmlExecutionProvider (AMD/Intel GPU)")
        else:
             print(f"Model not found at {model_path}")
    else:
        print("Neither CUDA nor DirectML providers found. Using CPU.")
except Exception as e:
    print(f"Error loading provider: {e}")

print("\nListing NVIDIA lib directories:")
libs = [
    "/usr/local/lib/python3.12/dist-packages/nvidia/cudnn/lib",
    "/usr/local/lib/python3.12/dist-packages/nvidia/cublas/lib",
    "/usr/local/lib/python3.12/dist-packages/nvidia/cufft/lib"
]
for lib in libs:
    if os.path.exists(lib):
        print(f"\nContents of {lib}:")
        print(os.listdir(lib))
    else:
        print(f"\n{lib} does not exist!")
