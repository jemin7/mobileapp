import { Stack } from "expo-router";
import { useAuth } from "../../auth/AuthProvider";

export default function AuthLayout() {
  const { user } = useAuth();
  const requiresPasswordChange = user?.mustChangePassword === true;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
      }}
    >
      <Stack.Protected guard={!requiresPasswordChange}>
        <Stack.Screen name="login" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      <Stack.Protected guard={requiresPasswordChange}>
        <Stack.Screen name="change-temporary-password" />
      </Stack.Protected>
    </Stack>
  );
}
