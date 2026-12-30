"""
Train a YOLO11 object detector directly on your Ultralytics Platform
rock-paper.ndjson export.

Usage:
    python train_yolo.py --data "C:\\Users\\maniv\\OneDrive\\Documents\\Desktop\\rock-paper.ndjson" --epochs 25
"""

import argparse
from pathlib import Path
from ultralytics import YOLO


DEFAULT_NDJSON = r"C:\Users\maniv\OneDrive\Documents\Desktop\rock-paper.ndjson"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Train YOLO11 on Ultralytics Platform rock-paper.ndjson"
    )
    parser.add_argument(
        "--data",
        type=str,
        default=DEFAULT_NDJSON,
        help="Path to the Ultralytics .ndjson dataset file",
    )
    parser.add_argument(
        "--model",
        type=str,
        default="yolo11n.pt",
        help="Base YOLO checkpoint (e.g. yolo11n.pt, yolo11s.pt)",
    )
    parser.add_argument("--epochs", type=int, default=25, help="Training epochs")
    parser.add_argument("--imgsz", type=int, default=640, help="Input image size")
    parser.add_argument("--batch", type=int, default=16, help="Batch size")
    parser.add_argument(
        "--device",
        type=str,
        default="",
        help="Device to train on ('0' for GPU, 'cpu' for CPU, '' for auto)",
    )
    parser.add_argument(
        "--project",
        type=str,
        default="runs/detect",
        help="Output project directory",
    )
    parser.add_argument(
        "--name",
        type=str,
        default="rps_yolo",
        help="Training run name",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_path = Path(args.data)
    if not data_path.exists():
        raise FileNotFoundError(
            f"Dataset file not found: {data_path}\n"
            "Pass --data with the full path to your rock-paper.ndjson file."
        )

    print(f"Loading base model: {args.model}")
    model = YOLO(args.model)

    print(f"Starting training on: {data_path}")
    model.train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=args.project,
        name=args.name,
        exist_ok=True,
    )

    best_weights = Path(args.project) / args.name / "weights" / "best.pt"
    print("\nTraining finished!")
    print(f"Best weights saved at: {best_weights}")
    print(f"Play live with: python play_webcam.py --weights \"{best_weights}\"")


if __name__ == "__main__":
    main()
