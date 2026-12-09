import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

export function useScreenActive() {
  const [active, setActive] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setActive(true);
      return () => setActive(false);
    }, []),
  );

  return active;
}
