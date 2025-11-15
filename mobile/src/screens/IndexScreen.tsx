import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Audio } from "expo-av";
import * as DocumentPicker from "expo-document-picker";
import { LinearGradient } from "expo-linear-gradient";
import * as Animatable from "react-native-animatable";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Import your API function
import { uploadAudio as apiUploadAudio } from "../api/auth";

interface EmotionResponse {
  emotion: string;
  confidence: number;
}

export default function Index() {
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordUri, setRecordUri] = useState<string | null>(null);
  const [pickedFile, setPickedFile] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [emotion, setEmotion] = useState<EmotionResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Load JWT token
  useEffect(() => {
    const loadToken = async () => {
      const storedToken = await AsyncStorage.getItem("token");
      setToken(storedToken);
    };
    loadToken();
  }, []);

  // 🎙 Start Recording
  const startRecording = async () => {
    try {
      await Audio.requestPermissionsAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(recording);
    } catch (err) {
      console.error("Recording error:", err);
      Alert.alert("Recording Error", "Could not start recording. Check permissions.");
    }
  };

  // 🛑 Stop Recording
  const stopRecording = async () => {
    try {
      if (recording) {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        if (uri) setRecordUri(uri);
        setRecording(null);
      }
    } catch (err) {
      console.error("Stop recording error:", err);
    }
  };

  // 📂 Pick Any Audio File
  const pickAudio = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*", // <-- allows ANY file type
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const file = result.assets[0];

      // Check MIME type — must be audio
      if (!file.mimeType?.startsWith("audio/")) {
        Alert.alert("Invalid File", "Please select a valid audio file.");
        return;
      }

      setPickedFile(file);
      setRecordUri(null); // clear previous recording
    } catch (error) {
      console.error("File Picker Error:", error);
      Alert.alert("Error", "Could not pick audio file.");
    }
  };

  // ☁️ Upload Audio (both recording & picked)
  const handleUpload = async (uri: string) => {
    if (!token) {
      Alert.alert("Authentication Required", "Please sign in before uploading audio.");
      return;
    }
    setLoading(true);
    setEmotion(null);

    try {
      const data: EmotionResponse = await apiUploadAudio(uri, token);
      setEmotion(data);
    } catch (err: any) {
      console.error("Upload error:", err);
      Alert.alert("Upload Failed", err.message || "An unknown error occurred during upload.");
    }

    setLoading(false);
  };

  return (
    <LinearGradient colors={["#4facfe", "#00f2fe"]} style={styles.container}>
      <Animatable.View animation="fadeInDown" style={styles.card}>
        <Text style={styles.title}>🎤 Bengali Voice Emotion Recognition</Text>

        {/* Record Button */}
        <TouchableOpacity
          style={[
            styles.btn,
            { backgroundColor: recording ? "#E53935" : "#43A047" },
          ]}
          onPress={recording ? stopRecording : startRecording}
          disabled={loading}
        >
          <MaterialIcons
            name={recording ? "stop-circle" : "mic"}
            size={24}
            color="white"
            style={{ marginRight: 8 }}
          />
          <Text style={styles.btnText}>
            {recording ? "Stop Recording" : "Start Recording"}
          </Text>
        </TouchableOpacity>

        {/* Upload Recorded File */}
        {recordUri && (
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: "#2196F3" }]}
            onPress={() => handleUpload(recordUri)}
            disabled={loading}
          >
            <MaterialIcons
              name="cloud-upload"
              size={24}
              color="white"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.btnText}>Upload Recording</Text>
          </TouchableOpacity>
        )}

        {/* Pick Any File */}
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: "#8E24AA" }]}
          onPress={pickAudio}
          disabled={loading}
        >
          <MaterialIcons
            name="folder-open"
            size={24}
            color="white"
            style={{ marginRight: 8 }}
          />
          <Text style={styles.btnText}>Pick Any Audio File</Text>
        </TouchableOpacity>

        {/* Upload Picked File */}
        {pickedFile && (
          <>
            <Text style={styles.pickedFileText}>File: {pickedFile.name}</Text>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: "#2196F3" }]}
              onPress={() => handleUpload(pickedFile.uri)}
              disabled={loading}
            >
              <MaterialIcons
                name="cloud-upload"
                size={24}
                color="white"
                style={{ marginRight: 8 }}
              />
              <Text style={styles.btnText}>Upload Picked File</Text>
            </TouchableOpacity>
          </>
        )}

        {/* Loading Spinner */}
        {loading && (
          <ActivityIndicator size="large" color="#000" style={{ marginTop: 20 }} />
        )}

        {/* Emotion Result */}
        {emotion && (
          <Animatable.View animation="fadeInUp" style={styles.result}>
            <Text style={styles.resultText}>Emotion: {emotion.emotion}</Text>
          </Animatable.View>
        )}
      </Animatable.View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center" },
  card: {
    margin: 20,
    padding: 25,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.95)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 20,
  },
  btn: {
    flexDirection: "row",
    backgroundColor: "#43A047",
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "white", fontWeight: "bold", fontSize: 16 },
  pickedFileText: {
    marginTop: 10,
    textAlign: "center",
    color: "#333",
    fontWeight: "500",
  },
  result: {
    marginTop: 20,
    padding: 15,
    backgroundColor: "#E3F2FD",
    borderRadius: 10,
    alignItems: "center",
  },
  resultText: { fontSize: 18, fontWeight: "600" },
});
