import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  canCancelDeletionRequest,
  formatDeletionDateTime,
  formatDeletionPlatformLabel,
  formatDeletionRequestError,
  formatDeletionRequestTypeLabel,
  getDeletionStatusDisplay,
} from "../../api/accountDeletionRequests";
import { AppText as Text } from "../../components/InterTypography";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import {
  useCancelDeletionRequest,
  useDeletionRequestDetail,
} from "../../hooks/useAccountDeletionRequests";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { useTheme } from "../../theme/ThemeProvider";

export default function AccountDeletionRequestDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);

  const requestId = Number(params.id);
  const validId =
    typeof params.id === "string" &&
    Number.isSafeInteger(requestId) &&
    requestId > 0
      ? requestId
      : undefined;

  const {
    data: request,
    isLoading,
    isError,
    error,
    isRefetching,
    refetch,
  } = useDeletionRequestDetail(validId);
  const pullToRefresh = usePullToRefresh(() => refetch({ cancelRefetch: false }));

  const cancelMutation = useCancelDeletionRequest();
  const cancellingRef = useRef(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/request-account-data-deletion?tab=requests");
    }
  };

  const handleCancelRequest = () => {
    if (!request || !canCancelDeletionRequest(request.status)) return;
    if (cancellingRef.current || cancelMutation.isPending) return;

    Alert.alert(
      "Cancel Deletion Request?",
      "Are you sure you want to cancel this deletion request?",
      [
        { text: "Keep Request", style: "cancel" },
        {
          text: "Yes, Cancel Request",
          style: "destructive",
          onPress: () => {
            if (cancellingRef.current || cancelMutation.isPending) return;
            cancellingRef.current = true;

            void (async () => {
              try {
                await cancelMutation.mutateAsync(request.id);
                Alert.alert(
                  "Request Cancelled",
                  "Your account and personal data deletion request has been cancelled.",
                );
              } catch (cancelError) {
                await refetch();
                Alert.alert(
                  "Unable to Cancel Request",
                  formatDeletionRequestError(cancelError),
                );
              } finally {
                cancellingRef.current = false;
              }
            })();
          },
        },
      ],
    );
  };

  const statusDisplay = request
    ? getDeletionStatusDisplay(request.status, colors, theme === "dark")
    : null;
  const showCancelButton =
    request != null && canCancelDeletionRequest(request.status);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right", "bottom"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style={theme === "dark" ? "light" : "dark"} />

      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.headerMiddle}>
          <Text style={styles.headerEyebrow}>ACCOUNT &amp; DATA DELETION</Text>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Request Details
          </Text>
        </View>

        <Pressable
          onPress={() => void refetch()}
          disabled={!validId || isRefetching}
          style={({ pressed }) => [
            styles.headerButton,
            pressed && styles.pressed,
            (!validId || isRefetching) && styles.disabledButton,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Refresh request details"
        >
          <Ionicons name="refresh-outline" size={20} color={colors.primary} />
        </Pressable>
      </View>

      {!validId ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={36}
            color={colors.danger}
          />
          <Text style={styles.stateTitle}>Invalid Deletion Request</Text>
          <Text style={styles.stateMessage}>
            The selected deletion request could not be opened.
          </Text>
          <Pressable
            onPress={handleBack}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>Go Back</Text>
          </Pressable>
        </View>
      ) : isLoading ? (
        <ScrollView contentContainerStyle={styles.content}>
          <LoadingSkeleton label="Loading deletion request details" variant="details" />
        </ScrollView>
      ) : isError || !request ? (
        <View style={styles.centerState}>
          <Ionicons
            name="cloud-offline-outline"
            size={36}
            color={colors.textSecondary}
          />
          <Text style={styles.stateTitle}>Unable to load request details</Text>
          <Text style={styles.stateMessage}>
            {formatDeletionRequestError(error)}
          </Text>
          <Pressable
            onPress={() => void refetch()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>Try Again</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={pullToRefresh.refreshing}
              onRefresh={pullToRefresh.onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
        >
          <View style={styles.summaryCard}>
            <View style={styles.summaryTopRow}>
              <View style={styles.summaryTextBlock}>
                <Text style={styles.referenceEyebrow}>REFERENCE NUMBER</Text>
                <Text style={styles.referenceNumber}>{request.requestNumber}</Text>
              </View>

              {statusDisplay ? (
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: statusDisplay.backgroundColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      { color: statusDisplay.textColor },
                    ]}
                  >
                    {statusDisplay.label}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.summaryTypeText}>
              {formatDeletionRequestTypeLabel(request.deletionRequestType)}
            </Text>
          </View>

          <View style={styles.detailsCard}>
            <DetailRow
              label="Full Name"
              value={request.fullName || "—"}
              colors={colors}
            />
            <DetailRow
              label="Registered Email"
              value={request.registeredEmail || "—"}
              colors={colors}
            />
            <DetailRow
              label="Organization"
              value={request.organization || "—"}
              colors={colors}
            />
            {request.phone ? (
              <DetailRow label="Phone" value={request.phone} colors={colors} />
            ) : null}
            <DetailRow
              label="Deletion Request Type"
              value={formatDeletionRequestTypeLabel(request.deletionRequestType)}
              colors={colors}
            />
            <DetailRow
              label="Platform"
              value={formatDeletionPlatformLabel(request.platform)}
              colors={colors}
            />
            <DetailRow
              label="Submitted Date"
              value={formatDeletionDateTime(request.createdAt)}
              colors={colors}
            />
            {request.updatedAt ? (
              <DetailRow
                label="Last Updated"
                value={formatDeletionDateTime(request.updatedAt)}
                colors={colors}
              />
            ) : null}
            {request.processedAt ? (
              <DetailRow
                label="Processed Date"
                value={formatDeletionDateTime(request.processedAt)}
                colors={colors}
              />
            ) : null}
            {request.cancelledAt ? (
              <DetailRow
                label="Cancelled Date"
                value={formatDeletionDateTime(request.cancelledAt)}
                colors={colors}
              />
            ) : null}

            <View style={styles.descriptionBlock}>
              <Text style={styles.detailLabel}>Issue Description</Text>
              <Text style={styles.descriptionText}>
                {request.issueDescription?.trim() || "—"}
              </Text>
            </View>
          </View>

          {showCancelButton ? (
            <View style={styles.cancelSection}>
              <Text style={styles.cancelHint}>
                You can cancel this request while its status is Pending.
              </Text>
              <Pressable
                onPress={handleCancelRequest}
                disabled={cancelMutation.isPending}
                style={({ pressed }) => [
                  styles.cancelButton,
                  cancelMutation.isPending && styles.disabledButton,
                  pressed && !cancelMutation.isPending && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Cancel Request"
              >
                {cancelMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.danger} />
                ) : (
                  <Ionicons
                    name="close-circle-outline"
                    size={19}
                    color={colors.danger}
                  />
                )}
                <Text style={styles.cancelButtonText}>
                  {cancelMutation.isPending
                    ? "Cancelling Request…"
                    : "Cancel Request"}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function DetailRow({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: ReturnType<typeof useTheme>["colors"];
}) {
  return (
    <View
      style={{
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
        gap: 4,
      }}
    >
      <Text
        style={{
          fontSize: 11,
          fontWeight: "700",
          color: colors.textSecondary,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          fontSize: 14,
          fontWeight: "600",
          color: colors.textPrimary,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 12,
    },
    headerButton: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerMiddle: {
      flex: 1,
      alignItems: "center",
      gap: 2,
    },
    headerEyebrow: {
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 1.1,
      color: colors.textSecondary,
    },
    headerTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    content: {
      padding: 16,
      paddingBottom: 36,
      gap: 14,
      width: "100%",
      maxWidth: 640,
      alignSelf: "center",
    },
    summaryCard: {
      padding: 16,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 10,
    },
    summaryTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    summaryTextBlock: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    referenceEyebrow: {
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.9,
      color: colors.textSecondary,
    },
    referenceNumber: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    statusBadge: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
    },
    statusText: {
      fontSize: 12,
      fontWeight: "800",
    },
    summaryTypeText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    detailsCard: {
      paddingHorizontal: 16,
      paddingTop: 4,
      paddingBottom: 16,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    descriptionBlock: {
      paddingTop: 12,
      gap: 6,
    },
    detailLabel: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    descriptionText: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.textPrimary,
    },
    cancelSection: {
      marginTop: 4,
      gap: 10,
    },
    cancelHint: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      textAlign: "center",
    },
    cancelButton: {
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerBackground,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 16,
    },
    cancelButtonText: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.danger,
    },
    centerState: {
      flex: 1,
      padding: 24,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    stateTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    stateMessage: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: "center",
    },
    primaryButton: {
      marginTop: 6,
      minHeight: 44,
      minWidth: 140,
      paddingHorizontal: 20,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.white,
    },
    disabledButton: {
      opacity: 0.5,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
