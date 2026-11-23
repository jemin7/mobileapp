import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../auth/AuthProvider";
import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../../components/InterTypography";
import { useTheme } from "../../theme/ThemeProvider";

export default function ChangeTemporaryPasswordScreen() {
  const { changeTemporaryPassword, signOut, user } = useAuth();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit() {
    if (isSubmitting) return;
    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      setError("Use at least 8 characters with uppercase, lowercase, a number, and a special character.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      await changeTemporaryPassword(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to change your password.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!user?.mustChangePassword) return null;

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.form}>
            <Text style={styles.title}>Create a new password</Text>
            <Text style={styles.description}>
              Replace your temporary password to continue. If prompted, sign in with your new password.
            </Text>

            <Text style={styles.label}>New password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              accessibilityLabel="New password"
              autoComplete="new-password"
              textContentType="newPassword"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              editable={!isSubmitting}
            />

            <Text style={styles.label}>Confirm password</Text>
            <TextInput
              style={styles.input}
              value={confirmation}
              onChangeText={setConfirmation}
              accessibilityLabel="Confirm password"
              autoComplete="new-password"
              textContentType="newPassword"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              editable={!isSubmitting}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />

            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

            <Pressable
              style={styles.button}
              onPress={() => void submit()}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
            >
              {isSubmitting
                ? <ActivityIndicator color={colors.white} />
                : <Text style={styles.buttonText}>Save password</Text>}
            </Pressable>
            <Pressable
              style={styles.signOut}
              onPress={() => void signOut().catch(() => setError("Unable to sign out. Please try again."))}
              disabled={isSubmitting}
              accessibilityRole="button"
            >
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    content: { flexGrow: 1, justifyContent: "center", padding: 24 },
    form: { width: "100%", maxWidth: 440, alignSelf: "center" },
    title: { fontSize: 27, fontWeight: "800", color: colors.textPrimary },
    description: { marginTop: 8, marginBottom: 8, color: colors.textSecondary },
    label: { marginTop: 16, marginBottom: 6, fontWeight: "700", color: colors.textPrimary },
    input: {
      minHeight: 52,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderRadius: 12,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      color: colors.textPrimary,
    },
    error: { marginTop: 12, color: colors.danger },
    button: {
      minHeight: 52,
      marginTop: 20,
      borderRadius: 12,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: colors.primary,
    },
    buttonText: { color: colors.white, fontWeight: "800" },
    signOut: { minHeight: 44, justifyContent: "center", alignItems: "center" },
    signOutText: { color: colors.primary, fontWeight: "700" },
  });
}
