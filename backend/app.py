import os
import time
import json
import base64
import bcrypt
import signal
import hashlib
import datetime
import traceback
import hmac
import sys
from flask import Flask, request, jsonify
from flask_cors import CORS
from pymongo import MongoClient
from werkzeug.utils import secure_filename
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# -------------------- CONFIG --------------------
MONGO_URI = os.environ.get("MONGO_URI")
SECRET_KEY = os.environ.get("SECRET_KEY", "supersecret")
UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Import model utilities
from model_utils import predict_from_file, load_emotion_model

# -------------------- FLASK APP --------------------
app = Flask(__name__)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024  # 50 MB max upload

CORS(
    app,
    resources={r"/*": {"origins": "*"}},
    expose_headers=["Authorization"],
    supports_credentials=True,
    allow_headers=["Content-Type", "Authorization", "Accept"],
    methods=["GET", "POST", "OPTIONS"],
)

# -------------------- DATABASE --------------------
users_col = None
_db_error = None
model_loaded = False

if MONGO_URI:
    try:
        client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
        client.admin.command("ping")
        db = client.get_database("voice_emotion")
        users_col = db.get_collection("users")
        print("✅ Connected to MongoDB.")
    except Exception as e:
        _db_error = str(e)
        print("❌ MongoDB connection failed:", e)
else:
    print("⚠️ MONGO_URI not set; database disabled.")

# -------------------- JWT HELPERS --------------------
def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

def _b64u_decode(s: str) -> bytes:
    padding = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode((s + padding).encode("ascii"))

def _jwt_encode(payload: dict, secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64u_encode(json.dumps(header).encode())
    payload_b64 = _b64u_encode(json.dumps(payload).encode())
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64u_encode(signature)
    return f"{header_b64}.{payload_b64}.{sig_b64}"

def _jwt_decode(token: str, secret: str) -> dict:
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
        sig = _b64u_decode(sig_b64)
        if not hmac.compare_digest(sig, expected_sig):
            raise ValueError("Invalid token signature")
        payload = json.loads(_b64u_decode(payload_b64).decode("utf-8"))
        exp = payload.get("exp")
        if exp and int(datetime.datetime.now(datetime.timezone.utc).timestamp()) > int(exp):
            raise ValueError("Token expired")
        return payload
    except Exception:
        return None

def create_token(user_id):
    exp_ts = int((datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)).timestamp())
    payload = {"user_id": str(user_id), "exp": exp_ts}
    return _jwt_encode(payload, SECRET_KEY)

def verify_token(auth_header):
    if not auth_header:
        return None
    parts = auth_header.split()
    token = parts[-1] if len(parts) >= 1 else None
    return _jwt_decode(token, SECRET_KEY)

# -------------------- PASSWORD UTILS --------------------
def hash_password(password):
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())

def check_password(password, hashed):
    if not isinstance(hashed, (bytes, bytearray)):
        try:
            hashed = bytes(hashed)
        except Exception:
            return False
    return bcrypt.checkpw(password.encode("utf-8"), hashed)

# -------------------- ROUTES --------------------
@app.route("/ping")
def ping():
    return jsonify({
        "ok": True,
        "db_available": users_col is not None,
        "db_error": _db_error,
        "model_loaded": model_loaded
    })

@app.route("/register", methods=["POST"])
def register():
    if users_col is None:
        return jsonify({"error": "Database unavailable"}), 503

    data = request.json or {}
    email, password = data.get("email"), data.get("password")
    if not email or not password:
        return jsonify({"error": "Email and password required"}), 400

    if users_col.find_one({"email": email}):
        return jsonify({"error": "User exists"}), 409

    hashed_pw = hash_password(password)
    user = {"email": email, "password": hashed_pw, "created_at": datetime.datetime.now(datetime.timezone.utc)}
    res = users_col.insert_one(user)
    token = create_token(res.inserted_id)
    return jsonify({"token": token, "user": {"email": email}}), 201

@app.route("/login", methods=["POST"])
def login():
    if users_col is None:
        return jsonify({"error": "Database unavailable"}), 503

    data = request.json or {}
    email, password = data.get("email"), data.get("password")
    if not email or not password:
        return jsonify({"error": "Email and password required"}), 400

    user = users_col.find_one({"email": email})
    if not user or not check_password(password, user["password"]):
        return jsonify({"error": "Invalid credentials"}), 401

    token = create_token(user["_id"])
    return jsonify({"token": token, "user": {"email": user["email"]}})

# -------------------- PREDICTION --------------------
@app.route("/predict_audio", methods=["POST"])
def predict_audio():
    file_path = None
    try:
        auth_header = request.headers.get("Authorization")
        user = verify_token(auth_header)
        if not user:
            return jsonify({"error": "Unauthorized"}), 401

        file = request.files.get("file") or request.files.get("audio") or request.files.get("recording")
        if not file:
            return jsonify({"error": "No audio file provided"}), 400

        filename = secure_filename(file.filename or "audio.wav")
        file_path = os.path.join(app.config["UPLOAD_FOLDER"], f"{int(time.time())}_{filename}")
        file.save(file_path)

        # Run prediction
        result = predict_from_file(file_path)
        return jsonify(result)

    except Exception as e:
        app.logger.error("Prediction failed: %s\n%s", e, traceback.format_exc())
        return jsonify({"error": "Prediction failed", "details": str(e)}), 500

    finally:
        if file_path and os.path.exists(file_path):
            os.remove(file_path)

# -------------------- CORS & SERVER --------------------
@app.after_request
def add_cors_headers(response):
    response.headers.setdefault("Access-Control-Allow-Origin", "*")
    response.headers.setdefault("Access-Control-Allow-Headers", "Content-Type,Authorization,Accept")
    response.headers.setdefault("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    return response

# -------------------- MAIN ENTRY --------------------
if __name__ == "__main__":
    def signal_handler(sig, frame):
        print("🛑 Shutting down gracefully...")
        sys.exit(0)

    signal.signal(signal.SIGINT, signal_handler)

    try:
        load_emotion_model()
        model_loaded = True
        print("✅ Emotion model loaded successfully.")
    except Exception as e:
        print("⚠️ Model load failed, lazy loading will be used:", e)

    app.run(host="0.0.0.0", port=5000, debug=True, use_reloader=False, threaded=False)
