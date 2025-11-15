/*
  Utility: AudioRecorder
  - Dynamically imports 'expo-audio' if available, otherwise falls back to 'expo-av'.
  - Exposes startRecording(), stopRecording() -> uri, and isRecording().
  - Use from screens: const r = new AudioRecorder(); await r.startRecording(); const uri = await r.stopRecording();
*/
type AnyRecording = any;

export class AudioRecorder {
  private audioModule: any = null;
  private recording: AnyRecording | null = null;
  private RecordingImpl: any = null;

  private async ensureModule() {
    if (this.audioModule) return;

    // prefer 'expo-audio' (new) then fallback to 'expo-av'
    try {
      // try new package
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      const mod = await import('expo-audio');
      // many SDKs may export Audio similarly
      this.audioModule = mod.Audio || mod;
      this.RecordingImpl = this.audioModule.Recording || (this.audioModule as any).Recording;
      return;
    } catch (e) {
      // fallback to expo-av
    }

    try {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      const mod = await import('expo-av');
      this.audioModule = mod.Audio || mod;
      this.RecordingImpl = this.audioModule.Recording || (this.audioModule as any).Recording;
      return;
    } catch (e) {
      throw new Error('No audio module available. Install expo-audio or expo-av.');
    }
  }

  async startRecording() {
    await this.ensureModule();
    // request permissions compatible with both packages
    if (typeof this.audioModule.requestPermissionsAsync === 'function') {
      await this.audioModule.requestPermissionsAsync();
    } else if (typeof this.audioModule.getPermissionsAsync === 'function') {
      await this.audioModule.getPermissionsAsync();
    }

    if (typeof this.audioModule.setAudioModeAsync === 'function') {
      await this.audioModule.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
    }

    // create recording (handles expo-av shape and other shapes)
    if (this.RecordingImpl && typeof this.RecordingImpl.createAsync === 'function') {
      const recResult = await this.RecordingImpl.createAsync(
        // use HIGH_QUALITY preset if available
        (this.audioModule as any).RecordingOptionsPresets?.HIGH_QUALITY || {}
      );
      // expo-av returns { recording }
      this.recording = recResult.recording || recResult;
    } else {
      // some packages expose constructor
      this.recording = new (this.RecordingImpl as any)();
      if (typeof this.recording.prepareToRecordAsync === 'function') {
        await this.recording.prepareToRecordAsync((this.audioModule as any).RecordingOptionsPresets?.HIGH_QUALITY || {});
      }
      if (typeof this.recording.startAsync === 'function') {
        await this.recording.startAsync();
      }
    }
  }

  async stopRecording(): Promise<string> {
    if (!this.recording) throw new Error('Not recording');
    // handle common API shapes
    try {
      if (typeof this.recording.stopAndUnloadAsync === 'function') {
        await this.recording.stopAndUnloadAsync();
      } else {
        if (typeof this.recording.stopAsync === 'function') await this.recording.stopAsync();
        if (typeof this.recording.unloadAsync === 'function') await this.recording.unloadAsync();
      }
      const uri = typeof this.recording.getURI === 'function' ? this.recording.getURI() : (this.recording as any).uri;
      this.recording = null;
      return uri || '';
    } catch (err) {
      this.recording = null;
      throw err;
    }
  }

  isRecording(): boolean {
    return !!this.recording;
  }
}
