"""Compare transparent PNG exports to the amphora source, independent of the UI.

python3 tools/compare-reference.py before.png after.png   # requires Pillow
"""
import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageStat


def silhouette(image):
    r, g, b = image.convert("RGB").split()
    return ImageChops.darker(ImageChops.darker(r, g), b).point(
        lambda value: 255 if value < 212 else 0
    )


def compare(reference, export):
    if export.convert("RGBA").getchannel("A").getextrema()[0] != 0:
        raise ValueError("use Save PNG; the reference overlay or backdrop must not be baked in")
    if abs((reference.width / reference.height) / (export.width / export.height) - 1) > .005:
        raise ValueError("aspect ratio mismatch")
    # Normalize resolution, not position. No crops, shifts or best-fit registration.
    rendered = export.convert("RGBA").resize(reference.size, Image.Resampling.LANCZOS)
    matted = Image.new("RGB", reference.size, reference.getpixel((0, 0)))
    matted.paste(rendered, mask=rendered.getchannel("A"))
    a, b = silhouette(reference), silhouette(matted)
    overlap = ImageStat.Stat(ImageChops.darker(a, b)).sum[0]
    union = ImageStat.Stat(ImageChops.lighter(a, b)).sum[0]
    mae = sum(ImageStat.Stat(ImageChops.difference(reference, matted)).mean) / 3
    return overlap / union, mae


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, nargs="+")
    parser.add_argument("--reference", type=Path,
                        default=Path(__file__).resolve().parents[1] / "examples/reference.png")
    parser.add_argument("--min-iou", type=float, default=0,
                        help="fail if foreground intersection/union falls below this value")
    args = parser.parse_args()
    failed = False
    with Image.open(args.reference) as ref:
        reference = ref.convert("RGB")
    for path in args.exports:
        with Image.open(path) as output:
            iou, mae = compare(reference, output)
        print(f"{path.name}: silhouette IoU {iou:.3%}; mean RGB error {mae:.2f}/255")
        failed |= iou < args.min_iou
    raise SystemExit(int(failed))
