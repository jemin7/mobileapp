import { useMemo } from "react";
import { PanResponder } from "react-native";

export function useStatusSwipe<Status>(
  statuses: readonly Status[],
  selected: Status,
  onSelect: (status: Status) => void,
  enabled = true,
) {
  return useMemo(() => {
    const index = statuses.indexOf(selected);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
        enabled && index >= 0 && numberActiveTouches === 1 &&
        Math.abs(dx) > 20 && Math.abs(dx) > Math.abs(dy) * 1.7,
      onPanResponderRelease: (_, { dx, dy }) => {
        if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

        const nextIndex = index + (dx < 0 ? 1 : -1);
        if (nextIndex >= 0 && nextIndex < statuses.length) {
          onSelect(statuses[nextIndex]);
        }
      },
    }).panHandlers;
  }, [enabled, onSelect, selected, statuses]);
}
