import numpy as np
import librosa
import joblib
from tensorflow.keras.models import load_model  # type: ignore
import os

# ===========================
# Paths & Global Variables
# ===========================
MODEL_PATH = "cnn_bilstm_attention_model.keras"
SCALER_PATH = "scaler.pkl"

model = None
scaler = None

# Label encoder classes (same order used in training)
emotion_labels = [
    "anger", "anxiety", "disgust", "excitement",
    "fear", "happy", "neutral", "sad", "surprise"
]

# ===========================
# Model Loader
# ===========================
def load_emotion_model():
    """Load and cache CNN-BiLSTM-Attention model and scaler."""
    global model, scaler

    if model is None:
        if not os.path.exists(MODEL_PATH):
            raise FileNotFoundError(f"Model not found at {MODEL_PATH}")
        model = load_model(MODEL_PATH)

    if scaler is None:
        if not os.path.exists(SCALER_PATH):
            raise FileNotFoundError(f"Scaler not found at {SCALER_PATH}")
        scaler = joblib.load(SCALER_PATH)

    return model, scaler


# ===========================
# Audio Augmentation Functions
# ===========================
def noise(data):
    """Add Gaussian noise."""
    noise_amp = 0.035 * np.random.uniform() * np.amax(data)
    return data + noise_amp * np.random.normal(size=data.shape[0])


def stretch(data, rate=0.8):
    """Time stretch."""
    return librosa.effects.time_stretch(data, rate=rate)


def shift(data):
    """Shift audio slightly."""
    shift_range = int(np.random.uniform(low=-5, high=5) * 1000)
    return np.roll(data, shift_range)


def pitch(data, sr, n_steps=4):
    """Pitch shift."""
    return librosa.effects.pitch_shift(data, sr=sr, n_steps=n_steps)


# ===========================
# Feature Extraction
# ===========================
def feat_ext2(data, sample_rate):
    """Extract MFCC mean features."""
    mfcc = np.mean(librosa.feature.mfcc(y=data, sr=sample_rate, n_mfcc=40).T, axis=0)
    return mfcc

def extract_features(filepath):
    """
    Extract MFCC features for all augmentations (same as training).
    Returns a list of feature arrays (not averaged).
    """
    data, sample_rate = librosa.load(filepath, sr=22050 * 2, duration=4, offset=0.6)
    signal_trimmed, _ = librosa.effects.trim(data, top_db=25)

    variants = [
        feat_ext2(noise(signal_trimmed), sample_rate),
        feat_ext2(stretch(signal_trimmed), sample_rate),
        feat_ext2(shift(signal_trimmed), sample_rate),
        feat_ext2(pitch(signal_trimmed, sample_rate), sample_rate)
    ]

    return variants  # list of 4 feature vectors


def predict_from_file(filepath):
    """
    Predict emotion for the given audio file using multiple augmented variants.
    Chooses the label with the highest average confidence.
    """
    model, scaler = load_emotion_model()

    feature_list = extract_features(filepath)
    preds_total = []

    for feat in feature_list:
        scaled = scaler.transform([feat])
        scaled = scaled.reshape(scaled.shape[0], scaled.shape[1], 1)
        preds = model.predict(scaled)
        preds_total.append(preds[0])  # store probabilities

    # Average probabilities from all variants
    avg_preds = np.mean(preds_total, axis=0)

    # Get predicted class and confidence
    pred_class = int(np.argmax(avg_preds))
    predicted_emotion = emotion_labels[pred_class]
    confidence = float(np.max(avg_preds) * 100)

    return {
        "emotion": predicted_emotion,
        "confidence": round(confidence, 2)
    }
