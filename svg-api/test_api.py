"""Smoke tests for the SVG tracing API. Run: python test_api.py"""

import base64
import io
import sys

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

import app as api

client = TestClient(api.app)
failures = []


def check(name, condition, detail=""):
    if condition:
        print(f"  PASS  {name}")
    else:
        print(f"  FAIL  {name} {detail}")
        failures.append(name)


def make_image(size=(400, 400), transparent=False):
    img = Image.new("RGBA" if transparent else "RGB", size, (0, 0, 0, 0) if transparent else "white")
    d = ImageDraw.Draw(img)
    d.ellipse((40, 40, 240, 240), fill=(200, 30, 60, 255) if transparent else (200, 30, 60))
    d.rectangle((180, 200, 360, 360), fill=(255, 255, 255, 255) if transparent else (30, 90, 200))
    d.ellipse((250, 40, 370, 160), fill=(20, 150, 90, 255) if transparent else (20, 150, 90))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


PNG = make_image()
PNG_TRANSPARENT = make_image(transparent=True)


def make_noisy_text_jpeg():
    """Small same-color shapes + grain + JPEG artifacts — the profile of
    AI-generated word art. The old presets deleted shapes like these
    wholesale (filter_speckle fragmentation), which surfaced as traced
    text with missing letters."""
    import numpy as np

    img = Image.new("RGB", (400, 300), "white")
    d = ImageDraw.Draw(img)
    text_green = (20, 110, 70)
    for i in range(8):  # a row of letter-sized marks
        x = 20 + i * 46
        d.rectangle((x, 60, x + 26, 110), fill=text_green)
        d.ellipse((x, 150, x + 22, 172), fill=text_green)
    arr = np.array(img).astype(np.int16)
    noise = np.random.default_rng(7).normal(0, 10, arr.shape).astype(np.int16)
    mask = np.any(arr < 250, axis=2, keepdims=True)
    arr = np.where(mask, np.clip(arr + noise, 0, 255), arr)
    buf = io.BytesIO()
    Image.fromarray(arr.astype("uint8")).save(buf, format="JPEG", quality=82)
    return buf.getvalue()


NOISY_JPEG = make_noisy_text_jpeg()


def make_cartoon_jpeg():
    """Flat cartoon on white: cream shape (near-white art color), red shape
    with a white region enclosed INSIDE it. The old background removal
    deleted the cream as 'white background' and the enclosed white with it."""
    import numpy as np

    img = Image.new("RGB", (400, 400), "white")
    d = ImageDraw.Draw(img)
    d.ellipse((60, 60, 260, 260), fill=(248, 224, 190))       # cream face
    d.rounded_rectangle((120, 260, 320, 380), 30, fill=(215, 45, 55))  # red body
    d.ellipse((190, 290, 260, 340), fill=(255, 255, 255))     # enclosed white
    arr = np.array(img).astype(np.int16)
    mask = np.any(np.abs(arr - 255) > 5, axis=2, keepdims=True)
    arr = np.where(mask, np.clip(arr + np.random.default_rng(4).normal(0, 7, arr.shape), 0, 255), arr)
    buf = io.BytesIO()
    Image.fromarray(arr.astype("uint8")).save(buf, format="JPEG", quality=88)
    return buf.getvalue()


CARTOON_JPEG = make_cartoon_jpeg()

print("health / presets")
r = client.get("/health")
check("health 200", r.status_code == 200)
check("health reports features", "features" in r.json())
check("presets 200", client.get("/presets").status_code == 200)

print("multipart upload")
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")})
body = r.json()
check("200", r.status_code == 200)
check("returns svg", body.get("svg", "").startswith("<svg"))
check("has viewBox", "viewBox" in body["svg"])
check("traces paths", body["path_count"] > 0, body.get("path_count"))
check("extracts palette", len(body["palette"]) >= 2, body.get("palette"))
check("no warnings", body["warnings"] == [], body["warnings"])
check(
    "junk removal ran",
    any(s.startswith(("cleanup", "trace:layered")) for s in body["steps"]),
    body["steps"],
)

print("json base64")
r = client.post("/vectorize", json={"image": "data:image/png;base64," + base64.b64encode(PNG).decode()})
check("200", r.status_code == 200)
check("returns svg", r.json().get("svg", "").startswith("<svg"))

print("raw body + format=svg")
r = client.post("/vectorize?format=svg", content=PNG, headers={"Content-Type": "image/png"})
check("200", r.status_code == 200)
check("svg content type", r.headers["content-type"].startswith("image/svg+xml"))
check("palette header", r.headers.get("x-svg-palette", "").startswith("#"))
check("body is svg", r.text.startswith("<svg"))

print("transparency preserves white artwork")
r = client.post("/vectorize", files={"file": ("t.png", PNG_TRANSPARENT, "image/png")})
body = r.json()
check("200", r.status_code == 200)
check("keyed on alpha", any("background:alpha" in s for s in body["steps"]), body["steps"])
check("white shape survives", "#ffffff" in body["palette"], body["palette"])

print("options")
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")}, data={"remove_background": "false"})
check("remove_background=false skips bg", r.json()["background_color"] is None)
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")}, data={"color_mode": "binary"})
check("binary mode honored", r.json()["binary_mode"] is True)
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")}, data={"posterize": "6"})
check("forced posterize", any("posterize:6" in s for s in r.json()["steps"]), r.json()["steps"])
r = client.post("/vectorize?max_size=200", files={"file": ("d.png", PNG, "image/png")})
check("max_size resizes", r.json()["width"] == 200, r.json()["width"])
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")}, data={"detail": "bogus"})
check("unknown detail falls back", r.json()["detail"] == "medium")
r = client.post("/vectorize?engine=classic", files={"file": ("d.png", PNG, "image/png")})
check("engine=classic honored", r.json()["engine"] == "vtracer", r.json()["engine"])
r = client.post("/vectorize?engine=layered", files={"file": ("d.png", PNG, "image/png")})
check("engine=layered honored", r.json()["engine"] == "layered", r.json()["engine"])

print("swagger / form edge cases")
r = client.post("/vectorize", data={"detail": "low"})
check("empty form -> 400 not 500", r.status_code == 400, r.status_code)
check("empty form error envelope", r.json().get("success") is False)
r = client.post("/vectorize", files={"image": ("d.png", PNG, "image/png")})
check("file under 'image' field", r.status_code == 200 and r.json()["path_count"] > 0)
r = client.post("/vectorize", files={"file": ("d.png", PNG, "image/png")}, data={"detail": "low"})
check("form field overrides query default", r.json()["detail"] == "low", r.json()["detail"])
r = client.post("/vectorize?detail=low", files={"file": ("d.png", PNG, "image/png")})
check("query param honored", r.json()["detail"] == "low", r.json()["detail"])
r = client.post("/vectorize?detail=bogus", files={"file": ("d.png", PNG, "image/png")})
check("bad query value -> 422 envelope", r.status_code == 422 and r.json()["success"] is False, r.status_code)

print("openapi schema (drives /docs)")
spec = api.app.openapi()
op = spec["paths"]["/vectorize"]["post"]
names = [q["name"] for q in op.get("parameters", [])]
check("query params documented", "detail" in names and "format" in names, names)
body = op.get("requestBody", {}).get("content", {})
check("multipart body documented", "multipart/form-data" in body, list(body))
ref = list(body.values())[0]["schema"].get("$ref", "").split("/")[-1]
fields = list(spec["components"]["schemas"][ref]["properties"].keys())
check("file upload field present", "file" in fields, fields)

print("noisy text fidelity (JPEG / AI-art input)")
r = client.post("/vectorize", files={"file": ("t.jpg", NOISY_JPEG, "image/jpeg")})
body = r.json()
check("200", r.status_code == 200)
check("denoise fired", any(s.startswith("denoise") for s in body["steps"]), body["steps"])
check(
    "all 16 marks survive tracing",
    body["path_count"] >= 16,
    f"only {body['path_count']} paths — small shapes were eaten",
)
check(
    "text color in palette",
    any(abs(int(c[1:3], 16) - 20) < 40 and abs(int(c[3:5], 16) - 110) < 40 for c in body["palette"]),
    body["palette"],
)
import re as _re
fills = set(_re.findall(r'fill="(#[0-9a-fA-F]{6})"', body["svg"]))
check(
    "flat output: few distinct fills, not a fragmented continuum",
    len(fills) <= 4,
    f"{len(fills)} distinct fills",
)
r = client.post("/vectorize?denoise=off", files={"file": ("t.jpg", NOISY_JPEG, "image/jpeg")})
check("denoise=off honored", not any(s.startswith("denoise") for s in r.json()["steps"]))

print("near-background art colors survive")
r = client.post("/vectorize", files={"file": ("m.jpg", CARTOON_JPEG, "image/jpeg")})
body = r.json()
check("200", r.status_code == 200)
check(
    "cream (near-white) art color survives",
    any(int(c[1:3], 16) > 225 and 150 < int(c[5:7], 16) < 220 for c in body["palette"]),
    body["palette"],
)
check(
    "enclosed white region survives",
    any(all(int(c[i : i + 2], 16) > 250 for i in (1, 3, 5)) for c in body["palette"]),
    body["palette"],
)
r = client.post("/vectorize?detail=high", files={"file": ("m.jpg", CARTOON_JPEG, "image/jpeg")})
check(
    "detail=high uses layered engine on flat art",
    r.json()["engine"] == "layered",
    r.json()["engine"],
)

features = client.get("/health").json()["features"]
if features["ai_background_removal"]:
    print("ai background removal (feature installed)")
    r = client.post("/vectorize?bg_method=ai", files={"file": ("d.png", PNG, "image/png")})
    body = r.json()
    check("200", r.status_code == 200)
    check("ai path ran", any("background:ai" in s for s in body["steps"]), body["steps"])
    check("still traces shapes", body["path_count"] > 0)
else:
    print("ai background removal not installed — skipping ai test")

print("errors")
check("no image -> 400", client.post("/vectorize").status_code == 400)
check("bad base64 -> 400", client.post("/vectorize", json={"image": "!!!"}).status_code == 400)
r = client.post("/vectorize", content=b"garbage", headers={"Content-Type": "image/png"})
check("corrupt image -> 400", r.status_code == 400)
check("error envelope", r.json().get("success") is False and "error" in r.json())

print()
if failures:
    print(f"{len(failures)} FAILED: {failures}")
    sys.exit(1)
print("all tests passed")
