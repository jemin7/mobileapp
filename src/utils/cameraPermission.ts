import * as ImagePicker from "expo-image-picker";
import { Alert, Linking, Platform } from "react-native";

export async function requestCameraAccess(message: string): Promise<boolean> {
  if (Platform.OS === "web") {
    return (await ImagePicker.requestCameraPermissionsAsync()).granted;
  }

  let permission = await ImagePicker.getCameraPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await ImagePicker.requestCameraPermissionsAsync();
  }

  if (!permission.granted && !permission.canAskAgain) {
    Alert.alert("Camera access is off", message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Open settings",
        onPress: () => {
          void Linking.openSettings().catch(() => {
            Alert.alert("Camera", "Couldn’t open app settings.");
          });
        },
      },
    ]);
  }

  return permission.granted;
}
