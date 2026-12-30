# Rock Paper Scissors — Live AI (Ultralytics Dataset Edition)

**Live Demo:** https://rithvikjaiswal008.github.io/rock-paper-scissors-live-ai/

A live webcam Rock-Paper-Scissors game built around your Ultralytics Platform dataset (`rock-paper.ndjson`, classes: `0: Paper`, `1: Rock`, `2: Scissors`).

## Quick Start

1. Unzip this folder anywhere on your computer.
2. Double-click **`start.bat`** (or run `node server.js` in this folder).
3. Open **http://localhost:3000** in your browser.
4. Click **Start**, allow webcam access, and play live!
   - Counts down **`3` → `2` → `1` → `SHOOT!`** automatically every round.
   - Both **YOU** (live webcam hand tracking) and the **ROBOT** (random labeled image from `rock-paper.ndjson` with YOLO bounding box) shoot **at the exact same time**.
   - Winners get glowing **`+1`** point animations on the scoreboard and frame border.
   - Only **Start** and **Stop** buttons are shown.

## Dataset Path

`server.js` looks for `rock-paper.ndjson` in this order:
1. `DATASET_PATH` environment variable
2. `./rock-paper.ndjson` (inside this folder)
3. `C:\Users\maniv\OneDrive\Documents\Desktop\rock-paper.ndjson`

If `server.js` isn't running, `public/index.html` also falls back to built-in sample frames from the dataset.

## Optional: Train a Custom Ultralytics YOLO11 Model (Python)

Once Python 3.10–3.12 is installed (or on Google Colab with a GPU):

```powershell
pip install -r requirements.txt
python train_yolo.py --data "C:\Users\maniv\OneDrive\Documents\Desktop\rock-paper.ndjson" --epochs 25 --imgsz 640
python play_webcam.py --weights runs/detect/rps_yolo/weights/best.pt
```
