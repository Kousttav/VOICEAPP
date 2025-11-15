import { Platform } from "react-native";
import Constants from "expo-constants";
import * as FileSystem from "expo-file-system";
// The port your Flask server is running on
const DEFAULT_PORT = "5000";
// --- Configuration ---

// CRITICAL FIX: HARDCODED BACKEND IP ADDRESS (from your console output)

const YOUR_COMPUTER_IP = `http://10.143.102.120:${DEFAULT_PORT}`;

let BACKEND_URL = YOUR_COMPUTER_IP;


// --- Helper Functions for Network/File Resolution ---

/**
 * Pings potential backend URLs to find the accessible one.
 * @returns The working backend URL string.
 * @throws Error if no backend is reachable.
 */
async function resolveBackendUrl(): Promise<string> {
  const candidates = [BACKEND_URL];
  // Add common fallbacks for testing on simulator/emulator
  candidates.push(Platform.OS === "android" ? `http://10.0.2.2:${DEFAULT_PORT}` : `http://localhost:${DEFAULT_PORT}`);
  
  // Attempt to derive host from Expo manifest for LAN connectivity
  try {
    const manifest = Constants.manifest as any;
    if (manifest?.debuggerHost) {
      const host = manifest.debuggerHost.split(":")[0];
      candidates.unshift(`http://${host}:${DEFAULT_PORT}`);
    }
  } catch (e) {}

  for (const url of candidates) {
    try {
      // DEBUG LOGGING ADDED
      console.log(`DEBUG: Attempting to ping backend at ${url}/ping`);
      // Use a short timeout to fail fast
      const r = await fetch(`${url}/ping`, { method: "GET", cache: "no-store" as any });
      
      if (r.ok) {
        console.log(`DEBUG: Successfully connected to ${url}`);
        // Update BACKEND_URL so future calls use the confirmed working URL
        BACKEND_URL = url; 
        return url;
      }
    } catch (e) {
      // DEBUG LOGGING ADDED
      console.warn(`DEBUG: Ping failed for ${url}`);
      // Ignore and try next candidate
    }
  }
  // IMPROVED ERROR MESSAGE
  throw new Error("Backend unreachable. Check device network, computer LAN IP (currently set to 10.143.102.140), and firewall settings.");
}

/**
 * Resolves complex URIs (like content:// on Android) into a reliable file:// URI 
 * that the fetch API can use for file uploads, copying to cache if necessary.
 */
async function resolveFileUri(uri: string): Promise<string> {
  let fileUri = uri;

  if (Platform.OS === "android" && fileUri.startsWith("content://")) {
    const FS: any = FileSystem;
    
    const cacheDir = FS.cacheDirectory.endsWith('/') ? FS.cacheDirectory : FS.cacheDirectory + '/';
    // Use a generic extension like .audio for safety, but the mimeType is set later
    const dest = `${cacheDir}upload_${Date.now()}.audio`; 
    let copied = false;

    // 1) Try downloadAsync
    try {
      const res = await FS.downloadAsync(fileUri, dest);
      if (res?.uri) {
        fileUri = res.uri;
        copied = true;
      }
    } catch (downloadErr) {
      console.warn("[resolveFileUri] downloadAsync failed, trying copyAsync:", downloadErr);
    }
    
    // 2) Try copyAsync
    if (!copied && FS.copyAsync) {
      try {
        await FS.copyAsync({ from: fileUri, to: dest });
        fileUri = dest;
        copied = true;
      } catch {
        // ignore and proceed to final check
      }
    }

    if (!copied) {
      throw new Error("Failed to copy content:// URI to cache. Check media permissions.");
    }
  } else if (!fileUri.startsWith("file://") && !fileUri.startsWith("http")) {
    // Ensure file:// prefix for local file paths if missing
    fileUri = `file://${fileUri}`;
  }
  
  return fileUri;
}

// --- API Functions (login and register omitted as they are correct) ---
export async function pingBackend() {
  const res = await fetch(`${BACKEND_URL}/ping`);
  if (!res.ok) throw new Error(`Ping failed: ${res.status}`);
  return await res.json();
}
// ... (login and register functions remain unchanged)

export async function uploadAudio(uri: string, token: string) {
  try {
    // Step 1: Resolve the URL (handles network issues early)
    const backendUrl = await resolveBackendUrl();

    // Step 2: Resolve the URI (handles file access issues)
    const fileUri = await resolveFileUri(uri);

    // Step 3: Prepare the FormData payload
    const uriParts = fileUri.split(".");
    // Use 'wav' as a safe default extension if none is found
    const fileExtension = (uriParts[uriParts.length - 1] || "wav").toLowerCase(); 
    
    // Correct mimeType detection for common audio files (IMPROVED ROBUSTNESS)
    let mimeType = `audio/${fileExtension}`;
    if (fileExtension === 'm4a' || fileExtension === 'aac' || fileExtension === 'mp4') {
        mimeType = 'audio/m4a';
    } else if (fileExtension === 'mp3') {
        mimeType = 'audio/mpeg';
    } else if (fileExtension === 'wav') {
        mimeType = 'audio/wav';
    }


    const name = `recording.${fileExtension}`;

    const formData = new FormData();
    formData.append("file", {
      uri: fileUri,
      type: mimeType,
      name,
    } as any);
    
    // DEBUG LOGGING ADDED
    console.log(`DEBUG: Sending file: ${name} with MIME: ${mimeType} to ${backendUrl}/predict_audio`);

    // Step 4: Send the request
    const res = await fetch(`${backendUrl}/predict_audio`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        // DO NOT set Content-Type
      },
      body: formData,
    });

    // Step 5: Process the response
    const text = await res.text().catch(() => "");
    let data: any = null;
    
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      // If the server returns non-JSON (like an HTML error page), this catches it.
      throw new Error(`Upload failed: invalid server response (status ${res.status || 'N/A'}) - Raw Response: ${text.substring(0, 100)}...`);
    }

    if (!res.ok) {
      const msg = data?.error || data?.message || `Upload failed with status ${res.status}`;
      throw new Error(msg);
    }

    return data;
  } catch (err: any) {
    console.error("[uploadAudio] network/upload error:", err);
    
    // IMPROVED ERROR MESSAGE
    if (err.message && (err.message.includes("Network request failed") || err.message.includes("Timed out"))) {
      throw new Error("Upload failed: Network issue. Check your PC's LAN IP address, firewall settings, and ensure the Flask server is running and accessible on port 5000.");
    }
    throw err;
  }
}

export async function login(email: string, password: string) {

  const res = await fetch(`${BACKEND_URL}/login`, {

    method: "POST",

    headers: { "Content-Type": "application/json" },

    body: JSON.stringify({ email, password }),

  });

 

  if (!res.ok) {

    const errorData = await res.json().catch(() => ({ error: "Unknown server error" }));

    throw new Error(errorData.error || `Login failed with status: ${res.status}`);

  }



  const data = await res.json();



  if (data.user) {

    if (typeof data.user.id === "string" && !Number.isNaN(Number(data.user.id))) {

      data.user.id = Number(data.user.id);

    }

    if (typeof data.user.balance === "string") {

      data.user.balance = parseFloat(data.user.balance);

    }

  }



  return data;

}



export async function register(email: string, password: string) {

  const res = await fetch(`${BACKEND_URL}/register`, {

    method: "POST",

    headers: { "Content-Type": "application/json" },

    body: JSON.stringify({ email, password }),

  });



  const data = await res.json();



  if (!res.ok) {

    throw new Error(data.error || "Registration failed");

  }



  if (data.user) {

    if (typeof data.user.id === "string" && !Number.isNaN(Number(data.user.id))) {

      data.user.id = Number(data.user.id);

    }

    if (typeof data.user.balance === "string") {

      data.user.balance = parseFloat(data.user.balance);

    }

  }



  return data;

}











