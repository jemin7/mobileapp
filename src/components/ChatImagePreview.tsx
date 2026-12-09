import { useState } from "react";
import { Image, StyleSheet } from "react-native";

const MAX_PREVIEW_SIZE = 220;

export default function ChatImagePreview({ uri }: { uri: string }) {
  const [size, setSize] = useState<{ uri: string; ratio: number }>();
  const ratio = size?.uri === uri ? size.ratio : 220 / 160;

  return (
    <Image
      accessibilityLabel="Image attachment"
      source={{ uri }}
      resizeMode="contain"
      onLoad={({ nativeEvent: { source } }) => {
        if (source.width > 0 && source.height > 0) {
          setSize({ uri, ratio: source.width / source.height });
        }
      }}
      style={[
        styles.preview,
        { width: Math.min(MAX_PREVIEW_SIZE, MAX_PREVIEW_SIZE * ratio), aspectRatio: ratio },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  preview: {
    maxWidth: "100%",
    borderRadius: 11,
  },
});
