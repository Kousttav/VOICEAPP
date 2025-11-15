import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { login, register } from "../api/auth";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/RootNavigator";

type NavProp = NativeStackNavigationProp<RootStackParamList, "Login">;

export default function LoginScreen() {
  const nav = useNavigation<NavProp>();
  const [email, setEmail] = useState("user@example.com");
  const [password, setPassword] = useState("password");
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);

  const onSubmit = async () => {
    setLoading(true);
    try {
      const data = isSignUp
        ? await register(email, password)
        : await login(email, password);
      await AsyncStorage.setItem("token", data.token);
      nav.replace("Main");
    } catch (err: any) {
      Alert.alert(
        isSignUp ? "Sign up failed" : "Login failed",
        err.message || "Please check your credentials"
      );
    }
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{isSignUp ? "Create Account" : "Sign in"}</Text>

      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        autoCapitalize="none"
      />
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        secureTextEntry
      />

      <TouchableOpacity
        style={styles.button}
        onPress={onSubmit}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>
            {isSignUp ? "Sign Up" : "Login"}
          </Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.switchButton}
        onPress={() => setIsSignUp(!isSignUp)}
      >
        <Text style={styles.switchText}>
          {isSignUp
            ? "Already have an account? Sign in"
            : "Need an account? Sign up"}
        </Text>
      </TouchableOpacity>
      <Text style={styles.hint}>
        Use any email + password. Backend accepts register/login routes (see
        backend).
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f5f7fb",
  },
  title: { fontSize: 28, marginBottom: 16, fontWeight: "700" },
  input: {
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  button: {
    marginTop: 16,
    padding: 14,
    backgroundColor: "#4facfe",
    borderRadius: 10,
    alignItems: "center",
  },
  buttonText: { color: "white", fontWeight: "700" },
  hint: { marginTop: 12, color: "#666", fontSize: 12 },
  switchButton: {
    marginTop: 20,
    padding: 10,
    alignItems: "center",
  },
  switchText: {
    color: "#4facfe",
    fontSize: 14,
  },
});
