"""
Live Webcam Rock-Paper-Scissors game powered by a YOLO model trained on
rock-paper.ndjson (classes: 0=Paper, 1=Rock, 2=Scissors).

Controls:
    SPACE : Start a 3-2-1-SHOOT round
    R     : Reset scoreboard
    Q     : Quit
"""

import argparse
import random
import time
from pathlib import Path
from typing import Optional

import cv2
from ultralytics import YOLO


MOVES = ["Rock", "Paper", "Scissors"]
BEATS = {"Rock": "Scissors", "Paper": "Rock", "Scissors": "Paper"}
CLASS_COLORS = {
    "Paper": (129, 185, 16),     # BGR emerald
    "Rock": (248, 189, 56),      # BGR sky blue
    "Scissors": (94, 63, 244),   # BGR rose
}


def decide_winner(player_move: str, cpu_move: str) -> str:
    if player_move == cpu_move:
        return "DRAW"
    return "YOU WIN" if BEATS[player_move] == cpu_move else "CPU WINS"


def normalize_label(label: str) -> Optional[str]:
    low = label.strip().lower()
    if low == "rock":
        return "Rock"
    if low == "paper":
        return "Paper"
    if low in ("scissors", "scissor"):
        return "Scissors"
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Live YOLO Webcam RPS Game")
    parser.add_argument(
        "--weights",
        type=str,
        default="runs/detect/rps_yolo/weights/best.pt",
        help="Path to trained YOLO .pt weights",
    )
    parser.add_argument("--camera", type=int, default=0, help="Webcam index")
    parser.add_argument("--conf", type=float, default=0.45, help="Confidence threshold")
    args = parser.parse_args()

    weights_path = Path(args.weights)
    if not weights_path.exists():
        raise FileNotFoundError(
            f"Weights not found: {weights_path}\n"
            "Train a model first with: python train_yolo.py"
        )

    model = YOLO(str(weights_path))
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open webcam index {args.camera}")

    player_score = 0
    cpu_score = 0
    draws = 0
    countdown_start = None
    last_round_text = "Press SPACE to play a round!"
    last_cpu_move = "-"
    last_player_move = "-"
    last_outcome = ""

    print("RPS YOLO Webcam Game started. SPACE = round | R = reset | Q = quit")

    while True:
        ok, frame = cap.read()
        if not ok:
            break

        frame = cv2.flip(frame, 1)
        h, w = frame.shape[:2]

        # Run YOLO inference
        results = model.predict(frame, conf=args.conf, verbose=False)
        best_move = None
        best_conf = 0.0

        for r in results:
            if r.boxes is None:
                continue
            for box in r.boxes:
                cls_id = int(box.cls[0])
                conf = float(box.conf[0])
                raw_name = model.names.get(cls_id, str(cls_id))
                move = normalize_label(raw_name)
                x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                color = CLASS_COLORS.get(move or "", (255, 255, 255))

                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                cv2.putText(
                    frame,
                    f"{raw_name} {conf:.2f}",
                    (x1, max(24, y1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.7,
                    color,
                    2,
                )

                if move and conf > best_conf:
                    best_conf = conf
                    best_move = move

        # Countdown handling
        if countdown_start is not None:
            elapsed = time.time() - countdown_start
            if elapsed < 3.0:
                num = 3 - int(elapsed)
                cv2.putText(
                    frame,
                    str(num),
                    (w // 2 - 40, h // 2 + 30),
                    cv2.FONT_HERSHEY_DUPLEX,
                    4.0,
                    (0, 255, 255),
                    8,
                )
            else:
                countdown_start = None
                if best_move is None:
                    last_round_text = "No gesture detected! Hold pose clearly."
                    last_outcome = ""
                else:
                    last_player_move = best_move
                    last_cpu_move = random.choice(MOVES)
                    last_outcome = decide_winner(last_player_move, last_cpu_move)
                    if last_outcome == "YOU WIN":
                        player_score += 1
                    elif last_outcome == "CPU WINS":
                        cpu_score += 1
                    else:
                        draws += 1
                    last_round_text = (
                        f"You: {last_player_move} | CPU: {last_cpu_move} -> {last_outcome}"
                    )

        # Top HUD overlay
        cv2.rectangle(frame, (0, 0), (w, 84), (15, 23, 42), -1)
        cv2.putText(
            frame,
            f"YOU: {player_score}   CPU: {cpu_score}   DRAWS: {draws}",
            (18, 32),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (255, 255, 255),
            2,
        )
        cv2.putText(
            frame,
            last_round_text,
            (18, 66),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.65,
            (180, 235, 255),
            2,
        )

        # Bottom live detection status
        live_text = f"Detected: {best_move} ({best_conf:.0%})" if best_move else "Detected: none"
        cv2.rectangle(frame, (0, h - 38), (w, h), (15, 23, 42), -1)
        cv2.putText(
            frame,
            f"{live_text}   |   SPACE: Play   R: Reset   Q: Quit",
            (16, h - 12),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.58,
            (226, 232, 240),
            1,
        )

        cv2.imshow("RPS Vision Arena (YOLO)", frame)
        key = cv2.waitKey(1) & 0xFF
        if key in (ord("q"), ord("Q")):
            break
        elif key == ord(" ") and countdown_start is None:
            countdown_start = time.time()
        elif key in (ord("r"), ord("R")):
            player_score = 0
            cpu_score = 0
            draws = 0
            last_round_text = "Score reset! Press SPACE to play."

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
