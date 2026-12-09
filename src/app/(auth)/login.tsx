import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  findNodeHandle,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as NativeTextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../../components/InterTypography";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";

type FocusedField = "username" | "password" | null;

// This file lives at C:\HRMS\src\app\(auth)\login.tsx.
// The image must exist at C:\HRMS\assets\images\login-logo.png.
const LOGIN_LOGO = require("../../../assets/images/login-logo.png");
const LEGAL_LINKS = [
  { label: "Privacy Policy", url: "https://entimehr.com/privacy-policy/index.html" },
  { label: "Terms and Conditions", url: "https://entimehr.com/terms-of-service/index.html" },
];

async function openLegalLink(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("Unable to open page", "Check your connection and try again.");
  }
}

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, isLoading, isAuthenticated } = useAuth();
  const passwordInputRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { height, width, fontScale } = useWindowDimensions();
  // Android resizes the app window for the keyboard. Use the display height
  // for layout breakpoints so that opening the keyboard keeps the same sizes.
  const layoutHeight = Platform.OS === "android" ? Dimensions.get("screen").height : height;

  // Use layout breakpoints, rather than fixed offsets, to support short phones,
  // standard phones, larger devices, and increased system font sizes.
  const compact = layoutHeight < 740 || (layoutHeight < 830 && fontScale > 1.15);
  const mini = layoutHeight < 625 || (layoutHeight < 720 && fontScale > 1.3);
  const tabletWidth = width >= 600;

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [focusedField, setFocusedField] = useState<FocusedField>(null);

  useEffect(() => {
    if (focusedField !== "password") return;

    let frame: number | undefined;
    const revealPassword = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!passwordInputRef.current?.isFocused()) return;
        const inputHandle = findNodeHandle(passwordInputRef.current);
        if (typeof inputHandle === "number") {
          scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(inputHandle, 16, true);
        }
      });
    };

    const subscription = Keyboard.addListener("keyboardDidShow", revealPassword);
    // Moving from username to password may reuse an already visible keyboard.
    if (Keyboard.isVisible()) revealPassword();

    return () => {
      subscription.remove();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [focusedField]);

  const canSubmit = username.trim().length > 0 && password.length > 0 && !isSubmitting;

  async function handleLogin() {
    if (!canSubmit) return;
    setError("");
    setIsSubmitting(true);
    try {
      await signIn(username.trim(), password);
      // Your existing root auth guard handles post-login routing.
    } catch (loginError) {
      if (loginError instanceof ApiError) {
        setError(loginError.message);
      } else {
        setError("Unable to connect to the server. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  // The root layout redirects restored sessions after the navigator mounts.
  if (isLoading || isAuthenticated) return null;

  const logoSize = mini ? 72 : compact ? 88 : 112;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: tabletWidth ? 28 : 20 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.mainArea}>
            <View style={styles.formWidth}>
              <View style={[styles.brand, { marginBottom: mini ? 14 : compact ? 20 : 28 }]}>
                <Image
                  source={LOGIN_LOGO}
                  style={{ width: logoSize, height: logoSize }}
                  resizeMode="contain"
                  accessible
                  accessibilityLabel="EN-Time HR logo"
                />
                <Text style={[styles.brandName, { fontSize: mini ? 24 : compact ? 27 : 31 }]}>
                  EN-Time HR
                </Text>
                <Text style={styles.brandTagline}>PEOPLE · TIME · ACCESS</Text>
              </View>

              <View style={[styles.heading, { marginBottom: mini ? 16 : compact ? 22 : 30 }]}>
                <Text style={[styles.headingTitle, { fontSize: mini ? 24 : 28 }]}>
                  Sign in
                </Text>
                <Text style={styles.headingSubtitle}>
                  Enter your credentials to continue
                </Text>
              </View>

              {error ? (
                <View style={styles.errorBox} accessibilityRole="alert">
                  <Ionicons name="alert-circle-outline" size={20} color="#D92D20" />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <View style={[styles.fieldGroup, { marginBottom: compact ? 14 : 18 }]}>
                <Text style={styles.label}>Username or email</Text>
                <View
                  style={[
                    styles.inputContainer,
                    focusedField === "username" && styles.inputFocused,
                  ]}
                >
                  <Ionicons
                    name="person-outline"
                    size={20}
                    color={focusedField === "username" ? "#3F84EE" : "#9AA5B6"}
                  />
                  <TextInput
                    value={username}
                    onChangeText={(value) => {
                      setUsername(value);
                      if (error) setError("");
                    }}
                    onFocus={() => setFocusedField("username")}
                    onBlur={() => setFocusedField(null)}
                    placeholder="Email or username"
                    placeholderTextColor="#9BA6B5"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username"
                    textContentType="username"
                    importantForAutofill="yes"
                    style={styles.input}
                    editable={!isSubmitting}
                    returnKeyType="next"
                    onSubmitEditing={() =>
                      NativeTextInput.State.focusTextInput(
                        passwordInputRef.current ?? undefined,
                      )
                    }
                    accessibilityLabel="Username or email"
                  />
                </View>
              </View>

              <View style={[styles.fieldGroup, { marginBottom: compact ? 16 : 22 }]}>
                <Text style={styles.label}>Password</Text>
                <View
                  style={[
                    styles.inputContainer,
                    focusedField === "password" && styles.inputFocused,
                  ]}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={20}
                    color={focusedField === "password" ? "#3F84EE" : "#9AA5B6"}
                  />
                  <TextInput
                    ref={passwordInputRef}
                    value={password}
                    onChangeText={(value) => {
                      setPassword(value);
                      if (error) setError("");
                    }}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    placeholder="Enter password"
                    placeholderTextColor="#9BA6B5"
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    importantForAutofill="yes"
                    style={styles.input}
                    editable={!isSubmitting}
                    returnKeyType="done"
                    onSubmitEditing={handleLogin}
                    accessibilityLabel="Password"
                  />
                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    style={styles.eyeButton}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={21}
                      color="#8D98AB"
                    />
                  </Pressable>
                </View>
              </View>

              <Pressable
                onPress={handleLogin}
                disabled={!canSubmit}
                style={({ pressed }) => [
                  styles.signInButton,
                  !canSubmit && styles.signInDisabled,
                  pressed && canSubmit && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Sign in"
                accessibilityState={{ disabled: !canSubmit, busy: isSubmitting }}
              >
                {isSubmitting ? (
                  <>
                    <ActivityIndicator color="#FFFFFF" size="small" />
                    <Text style={styles.signInText}>Signing in…</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.signInText}>Sign in</Text>
                    <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => router.push("/(auth)/forgot-password")}
                style={({ pressed }) => [styles.forgotButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Forgot password?"
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>

            </View>
          </View>
          <View style={styles.loginLinks}>
            {LEGAL_LINKS.map(({ label, url }, index) => (
              <Fragment key={url}>
                {index > 0 && <View style={styles.loginLinkSeparator} accessible={false} />}
                <Pressable
                  accessibilityRole="link"
                  onPress={() => void openLegalLink(url)}
                  style={({ pressed }) => [styles.loginLink, pressed && styles.pressed]}
                >
                  <Text style={styles.loginLinkText}>{label}</Text>
                </Pressable>
              </Fragment>
            ))}
            <View style={styles.loginLinkSeparator} accessible={false} />
            <Pressable
              accessibilityRole="button"
              onPress={() => Alert.alert(
                "Help & Support",
                "Contact your company’s HR team or EN-Time HR administrator for help with your employee account.",
              )}
              style={({ pressed }) => [styles.loginLink, pressed && styles.pressed]}
            >
              <Text style={styles.loginLinkText}>Help &amp; Support</Text>
            </Pressable>
          </View>
          <Text style={styles.copyright}>
            © 2026 EN-Time HR · Product by Electrohelps Networks Pvt Ltd
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  scrollContent: { flexGrow: 1, paddingTop: 12, paddingBottom: 14 },
  mainArea: { flexGrow: 1, width: "100%", alignItems: "center", paddingVertical: 12 },
  formWidth: { width: "100%", maxWidth: 440 },
  brand: { alignItems: "center" },
  brandName: {
    marginTop: 2,
    color: "#410878",
    lineHeight: 39,
    fontWeight: "900",
    letterSpacing: -0.8,
    textAlign: "center",
  },
  brandTagline: {
    marginTop: 1,
    color: "#5B5369",
    fontSize: 10,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 1.8,
    textAlign: "center",
  },
  heading: { alignItems: "center" },
  headingTitle: {
    color: "#171717",
    lineHeight: 36,
    fontWeight: "800",
    textAlign: "center",
  },
  headingSubtitle: {
    marginTop: 5,
    color: "#707B8C",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  fieldGroup: { width: "100%" },
  label: {
    marginBottom: 8,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    color: "#354054",
  },
  inputContainer: {
    width: "100%",
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#DFE5ED",
    backgroundColor: "#FFFFFF",
  },
  inputFocused: { borderColor: "#3F84EE" },
  input: {
    flex: 1,
    minWidth: 0,
    marginLeft: 11,
    paddingVertical: 0,
    color: "#1C2432",
    fontSize: 15,
  },
  eyeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  signInButton: {
    minHeight: 54,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#3F84EE",
  },
  signInDisabled: { opacity: 0.55 },
  signInText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  forgotButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  forgotText: {
    color: "#3F84EE",
    fontSize: 13,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  pressed: { opacity: 0.8 },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    marginBottom: 16,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FDA29B",
    backgroundColor: "#FEF3F2",
  },
  errorText: { color: "#D92D20", fontSize: 13, lineHeight: 19, flex: 1 },
  loginLinks: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    columnGap: 2,
  },
  loginLinkSeparator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#8895A8",
  },
  loginLink: {
    flexShrink: 1,
    minHeight: 48,
    minWidth: 48,
    maxWidth: "100%",
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  loginLinkText: {
    color: "#245BBB",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  copyright: {
    marginTop: 9,
    textAlign: "center",
    fontSize: 10,
    color: "#626C7A",
    lineHeight: 16,
  },
});
