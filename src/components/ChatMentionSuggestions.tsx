import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet } from "react-native";

import { getBlockStatus } from "../api/messagingSafety";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

type Participant = { id: number; name: string };

export default function ChatMentionSuggestions({
  draft,
  participants,
  token,
  maxLength,
  onSelect,
}: {
  draft: string;
  participants: Participant[];
  token: string;
  maxLength: number;
  onSelect: (previousDraft: string, nextDraft: string) => void;
}) {
  const { colors } = useTheme();
  const pending = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => () => pending.current?.abort(), []);

  const match = /(?:^|\s)@([^\s@]*)$/.exec(draft);
  if (!match) return null;

  const search = match[1].toLowerCase();
  const matches = participants.filter(({ name }) => name.toLowerCase().includes(search));
  if (!matches.length) return null;

  async function select(participant: Participant) {
    if (!match || pending.current) return;
    const nextDraft = `${draft.slice(0, draft.length - match[1].length)}${participant.name} `;
    if (nextDraft.length > maxLength) {
      Alert.alert("Message too long", "Shorten your message before adding a mention.");
      return;
    }

    const request = new AbortController();
    pending.current = request;
    setChecking(true);
    try {
      const status = await getBlockStatus(participant.id, token, request.signal);
      if (request.signal.aborted) return;

      if (!status.canSendMessage || status.isBlockedByMe) {
        Alert.alert("Mention unavailable", "You can’t mention this employee.");
        return;
      }
      onSelect(draft, nextDraft);
    } catch {
      if (!request.signal.aborted) {
        Alert.alert("Mention unavailable", "Couldn’t check messaging access. Please try again.");
      }
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setChecking(false);
    }
  }

  return (
    <ScrollView
      style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}
      keyboardShouldPersistTaps="always"
      nestedScrollEnabled
    >
      {matches.map((participant) => (
        <Pressable
          key={participant.id}
          accessibilityRole="button"
          accessibilityLabel={`Mention ${participant.name}`}
          disabled={checking}
          onPress={() => void select(participant)}
          style={styles.row}
        >
          <Text numberOfLines={1} style={{ color: colors.textPrimary }}>
            @{participant.name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: {
    flexGrow: 0,
    maxHeight: 160,
    marginHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  row: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
});
