import argparse
import io
import os
from pathlib import Path
from threading import Lock

import numpy as np
from flask import Flask, jsonify, request, send_from_directory
from PIL import Image, ImageOps, UnidentifiedImageError
from waitress import serve

ROOT = Path(__file__).resolve().parents[1]
app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
model_lock = Lock()


@app.post("/api/ocr/formula")
def recognize():
    if request.mimetype != "image/jpeg":
        return jsonify(error="请发送 JPEG 公式选区。"), 415
    try:
        with Image.open(io.BytesIO(request.get_data())) as image:
            if image.format != "JPEG" or max(image.size) > 2048:
                return jsonify(error="请缩小公式选区。"), 400
            grayscale = ImageOps.autocontrast(ImageOps.grayscale(image), cutoff=(0.3, 1))
            pixels = np.array(grayscale.convert("RGB"))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        return jsonify(error="图片损坏，请重新选择。"), 400
    if not model_lock.acquire(blocking=False):
        return jsonify(error="识别服务正忙，请稍后重试。"), 429
    try:
        result = next(iter(app.config["RECOGNIZER"].predict(pixels)))
        latex = result["rec_formula"].strip()
        if not latex:
            return jsonify(error="未读到公式，请重新框选。"), 422
        return jsonify(latex=latex)
    except Exception:
        app.logger.exception("Formula recognition failed")
        return jsonify(error="识别失败，请重新框选清晰的公式。"), 500
    finally:
        model_lock.release()


@app.get("/")
def home():
    return send_from_directory(ROOT / "dist", "index.html")


@app.get("/<path:asset>")
def static_asset(asset):
    return send_from_directory(ROOT / "dist", asset)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    model_name = "PP-FormulaNet_plus-M"
    model_dir = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "FunctionLab" / "models" / f"{model_name}_infer"
    os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
    os.environ.setdefault("PADDLE_PDX_MODEL_SOURCE", "bos")
    from paddleocr import FormulaRecognition

    app.config["RECOGNIZER"] = FormulaRecognition(
        model_name=model_name, model_dir=str(model_dir) if model_dir.is_dir() else None,
        device="cpu", enable_mkldnn=False,
    )
    serve(app, host=args.host, port=args.port, max_request_body_size=6 * 1024 * 1024)
