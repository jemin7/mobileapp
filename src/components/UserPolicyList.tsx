import { Ionicons } from "@expo/vector-icons";
import RenderHTML from "@native-html/render";
import { marked } from "marked";
import { type ReactElement, useEffect, useMemo, useState } from "react";
import {
  Linking,
  Pressable,
  type RefreshControlProps,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

import {
  formatEffectiveDate,
  type PolicyDetailItem,
  type UserPolicyItem,
} from "../api/userPolicies";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text } from "./InterTypography";

/**
 * The policy service can return Markdown in bodyHtml, sometimes wrapped in
 * <p>/<div> tags. Detect those cases before giving the text to RenderHTML.
 * Display formatting only: backend policy IDs, text and audit remain unchanged.
 */
export function formatPolicyHtml(content: string): string {
  const source = content.trim();
  const markdownPattern = /^\s*(?:#{1,6}\s+\S|[-*+]\s+\S|\d+\.\s+\S)/m;

  if (markdownPattern.test(source)) {
    return marked.parse(source, { async: false, gfm: true, breaks: false }) as string;
  }

  const unwrapped = source
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div)>/gi, "\n\n")
    .replace(/<(?:p|div)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .trim();

  if (markdownPattern.test(unwrapped)) {
    return marked.parse(unwrapped, { async: false, gfm: true, breaks: false }) as string;
  }

  return source;
}

export function getResponseStatusDisplay(
  policy: Pick<PolicyDetailItem, "responseStatus" | "requiresResponse">,
  colors: ReturnType<typeof useTheme>["colors"],
): { label: string; textColor: string; bgColor: string } | null {
  switch (policy.responseStatus) {
    case "ACCEPTED":
      return {
        label: "Accepted",
        textColor: colors.success,
        bgColor: colors.successBackground,
      };
    case "ACKNOWLEDGED":
      return {
        label: "Acknowledged",
        textColor: colors.success,
        bgColor: colors.successBackground,
      };
    case "REJECTED":
      return {
        label: policy.requiresResponse ? "Rejected — Review Required" : "Rejected",
        textColor: colors.danger,
        bgColor: colors.dangerBackground,
      };
    case "PENDING":
    default:
      return null;
  }
}

export function usePolicyTagsStyles() {
  const { colors } = useTheme();

  return useMemo(
    () => ({
      h1: {
        color: colors.textPrimary,
        fontSize: 19,
        lineHeight: 27,
        fontWeight: "700" as const,
        marginTop: 10,
        marginBottom: 10,
      },
      h2: {
        color: colors.textPrimary,
        fontSize: 17,
        lineHeight: 24,
        fontWeight: "700" as const,
        marginTop: 14,
        marginBottom: 8,
      },
      h3: {
        color: colors.textPrimary,
        fontSize: 15,
        lineHeight: 22,
        fontWeight: "700" as const,
        marginTop: 12,
        marginBottom: 6,
      },
      h4: {
        color: colors.textPrimary,
        fontSize: 14,
        lineHeight: 21,
        fontWeight: "700" as const,
        marginTop: 10,
        marginBottom: 6,
      },
      h5: {
        color: colors.textPrimary,
        fontSize: 14,
        lineHeight: 21,
        fontWeight: "700" as const,
        marginTop: 8,
        marginBottom: 4,
      },
      h6: {
        color: colors.textPrimary,
        fontSize: 13,
        lineHeight: 20,
        fontWeight: "700" as const,
        marginTop: 8,
        marginBottom: 4,
      },
      p: {
        color: colors.textPrimary,
        fontSize: 14,
        lineHeight: 22,
        marginTop: 0,
        marginBottom: 10,
      },
      ol: { marginTop: 4, marginBottom: 12, paddingLeft: 12 },
      ul: { marginTop: 4, marginBottom: 12, paddingLeft: 12 },
      li: {
        color: colors.textPrimary,
        fontSize: 14,
        lineHeight: 22,
        marginBottom: 8,
        paddingLeft: 4,
      },
      strong: { color: colors.textPrimary, fontWeight: "700" as const },
      b: { color: colors.textPrimary, fontWeight: "700" as const },
      em: { color: colors.textPrimary, fontStyle: "italic" as const },
      i: { color: colors.textPrimary, fontStyle: "italic" as const },
      u: { color: colors.textPrimary, textDecorationLine: "underline" as const },
      a: { color: colors.primary, textDecorationLine: "underline" as const },
      blockquote: {
        borderLeftWidth: 3,
        borderLeftColor: colors.primary,
        paddingLeft: 12,
        marginVertical: 10,
      },
      table: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        marginVertical: 10,
        overflow: "hidden" as const,
      },
      thead: {
        backgroundColor: colors.surfaceSecondary,
      },
      tr: {
        flexDirection: "row" as const,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      },
      th: {
        flex: 1,
        padding: 8,
        fontSize: 13,
        lineHeight: 19,
        fontWeight: "700" as const,
        color: colors.textPrimary,
      },
      td: {
        flex: 1,
        padding: 8,
        fontSize: 13,
        lineHeight: 19,
        color: colors.textPrimary,
      },
    }),
    [colors],
  );
}

export function UserPolicyHtmlBody({
  policy,
  contentWidth,
  emptyText,
}: {
  policy: Pick<PolicyDetailItem, "contentHtml" | "responseStatus" | "requiresResponse">;
  contentWidth: number;
  emptyText?: string;
}) {
  const { colors } = useTheme();
  const tagsStyles = usePolicyTagsStyles();
  const statusBadge = getResponseStatusDisplay(policy, colors);
  const htmlSource = policy.contentHtml.trim()
    ? formatPolicyHtml(policy.contentHtml)
    : "";

  if (!htmlSource) {
    return (
      <Text style={[styles.emptyHtmlText, { color: colors.textSecondary }]}>
        {emptyText ??
          (statusBadge
            ? `This policy version has already been confirmed (${statusBadge.label}).`
            : "No policy content available.")}
      </Text>
    );
  }

  return (
    <RenderHTML
      contentWidth={contentWidth}
      source={{ html: htmlSource }}
      baseStyle={{
        color: colors.textPrimary,
        fontSize: 14,
        lineHeight: 22,
      }}
      tagsStyles={tagsStyles}
      ignoredDomTags={[
        "script",
        "style",
        "iframe",
        "object",
        "embed",
        "form",
        "img",
        "video",
        "audio",
        "source",
      ]}
      renderersProps={{
        a: {
          onPress: (_event, href) => {
            if (/^https:\/\//i.test(href)) {
              void Linking.openURL(href).catch(() => undefined);
            }
          },
        },
      }}
    />
  );
}

export type UserPolicyListProps = {
  policies: readonly UserPolicyItem[];
  resetKey?: string | number;
  refreshControl?: ReactElement<RefreshControlProps>;
};

export function UserPolicyList({
  policies,
  resetKey,
  refreshControl,
}: UserPolicyListProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpandedSections({});
  }, [resetKey]);

  const htmlWidth = Math.max(1, Math.min(width - 32, 600) - 32);

  function toggleSection(key: string) {
    setExpandedSections((current) => ({
      ...current,
      [key]: !current[key],
    }));
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator
      nestedScrollEnabled
      refreshControl={refreshControl}
      accessibilityLabel="User Policies and Agreements"
    >
      {policies.map((policy, index) => {
        const sectionKey = `${policy.moduleName}:${policy.policyId}`;
        const isExpanded = expandedSections[sectionKey] === true;
        const statusBadge = getResponseStatusDisplay(policy, colors);
        const effectiveDateLabel = formatEffectiveDate(policy.effectiveFrom);

        return (
          <View
            key={sectionKey}
            style={[
              styles.policyCard,
              {
                backgroundColor: colors.surface,
                borderColor: policy.requiresResponse ? colors.primary : colors.border,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isExpanded }}
              onPress={() => toggleSection(sectionKey)}
              style={({ pressed }) => [
                styles.policyCardHeader,
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={styles.policyHeaderTop}>
                <View style={[styles.indexBadge, { backgroundColor: colors.primaryLight }]}>
                  <Text style={[styles.indexText, { color: colors.primary }]}>
                    {index + 1}
                  </Text>
                </View>

                <View style={styles.policyTitleBlock}>
                  <Text style={[styles.policyName, { color: colors.textPrimary }]}>
                    {policy.policyName}
                  </Text>
                </View>

                <Ionicons
                  name={isExpanded ? "chevron-up" : "chevron-down"}
                  size={19}
                  color={colors.textSecondary}
                />
              </View>

              <View style={styles.metaRow}>
                <View style={[styles.metaChip, { backgroundColor: colors.surfaceSecondary }]}>
                  <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
                    Version {policy.version}
                  </Text>
                </View>

                {effectiveDateLabel ? (
                  <View style={[styles.metaChip, { backgroundColor: colors.surfaceSecondary }]}>
                    <Text style={[styles.metaChipText, { color: colors.textSecondary }]}>
                      Effective {effectiveDateLabel}
                    </Text>
                  </View>
                ) : null}

                {statusBadge ? (
                  <View style={[styles.metaChip, { backgroundColor: statusBadge.bgColor }]}>
                    <Text style={[styles.metaChipText, { color: statusBadge.textColor }]}>
                      {statusBadge.label}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>

            {isExpanded ? (
              <View style={[styles.policyBody, { borderTopColor: colors.border }]}>
                <UserPolicyHtmlBody policy={policy} contentWidth={htmlWidth} />
              </View>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 14,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  policyCard: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: "hidden",
  },
  policyCardHeader: {
    padding: 14,
    gap: 10,
  },
  policyHeaderTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  indexBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  indexText: {
    fontSize: 12,
    fontWeight: "800",
  },
  policyTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  policyName: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingLeft: 36,
  },
  metaChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  policyBody: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  emptyHtmlText: {
    fontSize: 13,
    lineHeight: 20,
    fontStyle: "italic",
  },
});
