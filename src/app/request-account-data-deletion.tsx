import { Ionicons } from "@expo/vector-icons";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  ActiveDeletionRequestExistsError,
  DELETION_REQUEST_TYPE_OPTIONS,
  DeletionSubmissionUnconfirmedError,
  FULL_NAME_MAX_LENGTH,
  ISSUE_DESCRIPTION_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  canCancelDeletionRequest,
  findActiveDeletionRequest,
  formatActiveDeletionRequestMessage,
  formatDeletionDateTime,
  formatDeletionPlatformLabel,
  formatDeletionRequestError,
  formatDeletionRequestTypeLabel,
  getDeletionStatusDisplay,
  resolveDeletionPlatform,
  validateDeletionRequestForm,
  type DeletionRequestRecord,
  type DeletionRequestType,
} from "../api/accountDeletionRequests";
import { useAuth } from "../auth/AuthProvider";
import CursorListFooter from "../components/CursorListFooter";
import {
  AppText as Text,
  AppTextInput as TextInput,
} from "../components/InterTypography";
import LoadingSkeleton from "../components/LoadingSkeleton";
import {
  useCreateDeletionRequest,
  usePagedDeletionRequests,
} from "../hooks/useAccountDeletionRequests";
import { useEmployeeProfile } from "../hooks/useEmployeeProfile";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { useTheme } from "../theme/ThemeProvider";

type DeletionScreenTab = "form" | "requests";

function resolveProfileFullName(
  profile: ReturnType<typeof useEmployeeProfile>["profile"],
  user: ReturnType<typeof useAuth>["user"],
): string {
  const fromProfile = [
    profile?.employeeFirstName?.trim(),
    profile?.employeeLastName?.trim(),
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (fromProfile) return fromProfile;

  return [user?.employee?.firstName?.trim(), user?.employee?.lastName?.trim()]
    .filter(Boolean)
    .join(" ")
    .trim();
}

function resolveProfileEmail(
  profile: ReturnType<typeof useEmployeeProfile>["profile"],
  user: ReturnType<typeof useAuth>["user"],
): string {
  return (
    profile?.businessEmail?.trim() ||
    profile?.personalEmail?.trim() ||
    user?.employee?.email?.trim() ||
    ""
  );
}

function resolveProfilePhone(
  profile: ReturnType<typeof useEmployeeProfile>["profile"],
  user: ReturnType<typeof useAuth>["user"],
): string {
  return (
    profile?.businessPhoneNo?.trim() ||
    profile?.personalPhoneNo?.trim() ||
    user?.employee?.phone?.trim() ||
    ""
  );
}

function resolveOrganizationName(
  profile: ReturnType<typeof useEmployeeProfile>["profile"],
  user: ReturnType<typeof useAuth>["user"],
): string {
  const profileAny = profile as
    | { companyName?: string | null; company?: { companyName?: string | null } | null }
    | null
    | undefined;

  return (
    profileAny?.company?.companyName?.trim() ||
    profileAny?.companyName?.trim() ||
    user?.company?.companyName?.trim() ||
    user?.employee?.company?.trim() ||
    ""
  );
}

export default function RequestAccountDataDeletionScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { colors, theme } = useTheme();
  const styles = createStyles(colors);

  const { user } = useAuth();
  const { profile, isLoading: isProfileLoading } = useEmployeeProfile();

  const [activeTab, setActiveTab] = useState<DeletionScreenTab>(
    params.tab === "requests" ? "requests" : "form",
  );

  useEffect(() => {
    if (params.tab === "requests") {
      setActiveTab("requests");
    } else if (params.tab === "form") {
      setActiveTab("form");
    }
  }, [params.tab]);

  const initialFullName = resolveProfileFullName(profile, user);
  const initialPhone = resolveProfilePhone(profile, user);
  const registeredEmail = resolveProfileEmail(profile, user);
  const organization = resolveOrganizationName(profile, user);
  const resolvedPlatform = resolveDeletionPlatform();

  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [deletionRequestType, setDeletionRequestType] =
    useState<DeletionRequestType | null>(null);
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const [issueDescription, setIssueDescription] = useState("");
  const [confirmedCheckbox, setConfirmedCheckbox] = useState(false);
  const [touched, setTouched] = useState<{
    fullName?: boolean;
    phone?: boolean;
    deletionRequestType?: boolean;
    issueDescription?: boolean;
  }>({});
  const [submitErrorBanner, setSubmitErrorBanner] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] =
    useState<DeletionRequestRecord | null>(null);

  const fullNameEditedRef = useRef(false);
  const phoneEditedRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!fullNameEditedRef.current && initialFullName) {
      setFullName(initialFullName);
    }
  }, [initialFullName]);

  useEffect(() => {
    if (!phoneEditedRef.current && initialPhone) {
      setPhone(initialPhone);
    }
  }, [initialPhone]);

  const createMutation = useCreateDeletionRequest();
  const {
    items: myRequests,
    totalCount,
    isLoading: requestsLoading,
    isError: requestsError,
    error: requestsErrorDetails,
    isRefetching: requestsRefetching,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    refetch: refetchRequests,
    loadMore,
    onListScroll,
    refreshFirstPage,
  } = usePagedDeletionRequests(true);
  const pullToRefresh = usePullToRefresh(refreshFirstPage);

  const hasFocusedOnceRef = useRef(false);
  const refetchRequestsRef = useRef(refetchRequests);
  refetchRequestsRef.current = refetchRequests;

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void refetchRequestsRef.current({ cancelRefetch: false });
    }, []),
  );

  const activeRequest = useMemo(
    () => findActiveDeletionRequest(myRequests),
    [myRequests],
  );
  const activeStatusDisplay = activeRequest
    ? getDeletionStatusDisplay(activeRequest.status, colors, theme === "dark")
    : null;
  const isFormBlockedByExisting =
    requestsLoading || requestsError || activeRequest !== null;

  const validation = useMemo(
    () =>
      validateDeletionRequestForm({
        fullName,
        registeredEmail,
        organization,
        phone,
        deletionRequestType,
        platform: resolvedPlatform,
        issueDescription,
      }),
    [
      fullName,
      registeredEmail,
      organization,
      phone,
      deletionRequestType,
      resolvedPlatform,
      issueDescription,
    ],
  );

  const canSubmit =
    !isProfileLoading &&
    !isFormBlockedByExisting &&
    validation.isValid &&
    confirmedCheckbox &&
    !createMutation.isPending;

  const selectedTypeOption = DELETION_REQUEST_TYPE_OPTIONS.find(
    (option) => option.value === deletionRequestType,
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const resetSubmissionInputs = () => {
    setDeletionRequestType(null);
    setShowTypeDropdown(false);
    setIssueDescription("");
    setConfirmedCheckbox(false);
    setTouched({});
    setSubmitErrorBanner(null);
  };

  const handleSubmitPress = () => {
    if (activeRequest) {
      Alert.alert(
        "Active Request in Progress",
        formatActiveDeletionRequestMessage(activeRequest),
      );
      return;
    }

    if (requestsLoading || requestsError) {
      return;
    }

    setTouched({
      fullName: true,
      phone: true,
      deletionRequestType: true,
      issueDescription: true,
    });
    setSubmitErrorBanner(null);

    if (!validation.isValid || !validation.dto || !confirmedCheckbox) {
      return;
    }

    if (submittingRef.current || createMutation.isPending) {
      return;
    }

    const dto = validation.dto;

    Alert.alert(
      "Confirm Deletion Request",
      "Are you sure you want to submit this request? Our support team will review your request and contact you if further verification is required.",
      [
        { text: "Go Back", style: "cancel" },
        {
          text: "Confirm & Submit",
          style: "destructive",
          onPress: () => {
            if (submittingRef.current || createMutation.isPending) {
              return;
            }
            submittingRef.current = true;
            setSubmitErrorBanner(null);

            void (async () => {
              try {
                const response = await createMutation.mutateAsync(dto);
                setSubmittedRecord(response.data);
                resetSubmissionInputs();
              } catch (error) {
                const message = formatDeletionRequestError(error);
                setSubmitErrorBanner(message);

                if (error instanceof ActiveDeletionRequestExistsError) {
                  void refreshFirstPage();
                  Alert.alert("Active Request in Progress", message);
                } else if (error instanceof DeletionSubmissionUnconfirmedError) {
                  Alert.alert("Check Request History", message, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "View My Requests",
                      onPress: () => {
                        setActiveTab("requests");
                        void refreshFirstPage();
                      },
                    },
                  ]);
                } else {
                  Alert.alert("Unable to Submit Request", message);
                }
              } finally {
                submittingRef.current = false;
              }
            })();
          },
        },
      ],
    );
  };

  const handleViewMyRequestsFromSuccess = () => {
    setSubmittedRecord(null);
    setActiveTab("requests");
    void refreshFirstPage();
  };

  const submittedStatusDisplay = submittedRecord
    ? getDeletionStatusDisplay(
        submittedRecord.status,
        colors,
        theme === "dark",
      )
    : null;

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
          style={({ pressed }) => [
            styles.headerButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={21} color={colors.textPrimary} />
        </Pressable>

        <View style={styles.headerMiddle}>
          <Text style={styles.headerEyebrow}>EN-TIME HR</Text>
          <Text style={styles.headerLabel} numberOfLines={1}>
            Account &amp; Data Deletion
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="trash-outline" size={20} color={colors.danger} />
        </View>
      </View>

      <View style={styles.tabBarWrapper}>
        <View style={styles.tabBar}>
          <Pressable
            onPress={() => setActiveTab("form")}
            style={[
              styles.tabItem,
              activeTab === "form" && styles.tabItemActive,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "form" }}
          >
            <Ionicons
              name="document-text-outline"
              size={16}
              color={
                activeTab === "form" ? colors.white : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.tabText,
                activeTab === "form" && styles.tabTextActive,
              ]}
            >
              Submit Request
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab("requests")}
            style={[
              styles.tabItem,
              activeTab === "requests" && styles.tabItemActive,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "requests" }}
          >
            <Ionicons
              name="list-outline"
              size={16}
              color={
                activeTab === "requests" ? colors.white : colors.textSecondary
              }
            />
            <Text
              style={[
                styles.tabText,
                activeTab === "requests" && styles.tabTextActive,
              ]}
            >
              My Requests
              {activeTab === "requests" && totalCount > 0
                ? ` (${totalCount})`
                : ""}
            </Text>
          </Pressable>
        </View>
      </View>

      {activeTab === "form" ? (
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            style={styles.flexOne}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.introCard}>
              <Text style={styles.sectionHeading}>
                Request account or personal data deletion
              </Text>
              <Text style={styles.supportingText}>
                Select the deletion type below and describe your request. Our
                support team will review and process your request.
              </Text>
            </View>

            {(isProfileLoading && !profile) || requestsLoading ? (
              <LoadingSkeleton
                label="Checking deletion request eligibility"
                variant="details"
              />
            ) : (
              <>
                {requestsError ? (
                  <View
                    accessibilityRole="alert"
                    style={styles.activeRequestBanner}
                  >
                    <View style={styles.activeRequestHeader}>
                      <Ionicons
                        name="cloud-offline-outline"
                        size={19}
                        color={colors.warning}
                      />
                      <Text style={styles.activeRequestTitle}>
                        Unable to verify existing requests
                      </Text>
                    </View>
                    <Text style={styles.activeRequestBody}>
                      {formatDeletionRequestError(requestsErrorDetails)}
                    </Text>
                    <Pressable
                      onPress={() => void refetchRequests()}
                      style={({ pressed }) => [
                        styles.activeRequestPrimaryAction,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={styles.activeRequestPrimaryText}>
                        Retry Verification
                      </Text>
                    </Pressable>
                  </View>
                ) : activeRequest ? (
                  <View
                    accessibilityRole="alert"
                    style={styles.activeRequestBanner}
                  >
                    <View style={styles.activeRequestHeader}>
                      <Ionicons
                        name="time-outline"
                        size={19}
                        color={colors.warning}
                      />
                      <Text style={styles.activeRequestTitle}>
                        Active Deletion Request ({activeRequest.requestNumber})
                      </Text>
                      {activeStatusDisplay ? (
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: activeStatusDisplay.backgroundColor },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              { color: activeStatusDisplay.textColor },
                            ]}
                          >
                            {activeStatusDisplay.label}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.activeRequestBody}>
                      {formatActiveDeletionRequestMessage(activeRequest)}
                    </Text>
                    <View style={styles.activeRequestActions}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/account-deletion-request/[id]",
                            params: { id: String(activeRequest.id) },
                          } as unknown as Href)
                        }
                        style={({ pressed }) => [
                          styles.activeRequestPrimaryAction,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.activeRequestPrimaryText}>
                          {canCancelDeletionRequest(activeRequest.status)
                            ? "View / Cancel Request"
                            : "View Request Details"}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setActiveTab("requests")}
                        style={({ pressed }) => [
                          styles.activeRequestSecondaryAction,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.activeRequestSecondaryText}>
                          My Requests
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {submitErrorBanner ? (
                  <View
                    accessibilityRole="alert"
                    style={styles.errorAlertBanner}
                  >
                    <Ionicons
                      name="alert-circle-outline"
                      size={18}
                      color={colors.danger}
                    />
                    <Text style={styles.errorAlertText}>
                      {submitErrorBanner}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.card}>
                  <Text style={styles.cardGroupLabel}>EMPLOYEE DETAILS</Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      Full name <Text style={styles.requiredMark}>*</Text>
                    </Text>
                    <TextInput
                      value={fullName}
                      onChangeText={(value) => {
                        fullNameEditedRef.current = true;
                        setFullName(value);
                      }}
                      onBlur={() =>
                        setTouched((prev) => ({ ...prev, fullName: true }))
                      }
                      placeholder="Enter your full name"
                      placeholderTextColor={colors.textMuted}
                      maxLength={FULL_NAME_MAX_LENGTH}
                      editable={!createMutation.isPending && !isFormBlockedByExisting}
                      style={[
                        styles.input,
                        touched.fullName &&
                          validation.errors.fullName &&
                          styles.inputError,
                      ]}
                      accessibilityLabel="Full name"
                    />
                    {touched.fullName && validation.errors.fullName ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.fullName}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.fieldGroup}>
                    <View style={styles.labelRow}>
                      <Text style={styles.fieldLabel}>
                        Registered email{" "}
                        <Text style={styles.requiredMark}>*</Text>
                      </Text>
                      <Text style={styles.readOnlyBadge}>Read-only</Text>
                    </View>
                    <TextInput
                      value={registeredEmail || "Unavailable"}
                      editable={false}
                      selectTextOnFocus={false}
                      style={[
                        styles.input,
                        styles.readOnlyInput,
                        !registeredEmail && styles.inputError,
                      ]}
                      accessibilityLabel="Registered email"
                    />
                    {!registeredEmail ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.registeredEmail}
                      </Text>
                    ) : (
                      <Text style={styles.fieldHint}>
                        Acknowledgment emails are sent to your verified profile
                        email.
                      </Text>
                    )}
                  </View>

                  <View style={styles.fieldGroup}>
                    <View style={styles.labelRow}>
                      <Text style={styles.fieldLabel}>
                        Organization <Text style={styles.requiredMark}>*</Text>
                      </Text>
                      <Text style={styles.readOnlyBadge}>Read-only</Text>
                    </View>
                    <TextInput
                      value={organization || "Unavailable"}
                      editable={false}
                      selectTextOnFocus={false}
                      style={[
                        styles.input,
                        styles.readOnlyInput,
                        !organization && styles.inputError,
                      ]}
                      accessibilityLabel="Organization"
                    />
                    {!organization && validation.errors.organization ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.organization}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Phone (optional)</Text>
                    <TextInput
                      value={phone}
                      onChangeText={(value) => {
                        phoneEditedRef.current = true;
                        setPhone(value);
                      }}
                      onBlur={() =>
                        setTouched((prev) => ({ ...prev, phone: true }))
                      }
                      placeholder="Enter phone number"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="phone-pad"
                      maxLength={PHONE_MAX_LENGTH}
                      editable={!createMutation.isPending && !isFormBlockedByExisting}
                      style={[
                        styles.input,
                        touched.phone &&
                          validation.errors.phone &&
                          styles.inputError,
                      ]}
                      accessibilityLabel="Phone number"
                    />
                    {touched.phone && validation.errors.phone ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.phone}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.fieldGroup}>
                    <View style={styles.labelRow}>
                      <Text style={styles.fieldLabel}>
                        Platform <Text style={styles.requiredMark}>*</Text>
                      </Text>
                      <Text style={styles.readOnlyBadge}>Auto-detected</Text>
                    </View>
                    <View
                      style={[
                        styles.readOnlyBox,
                        !resolvedPlatform && styles.inputError,
                      ]}
                    >
                      <Ionicons
                        name={
                          resolvedPlatform === "IOS"
                            ? "logo-apple"
                            : "logo-android"
                        }
                        size={18}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.readOnlyBoxText}>
                        {resolvedPlatform ?? "Unsupported platform"}
                      </Text>
                    </View>
                    {!resolvedPlatform && validation.errors.platform ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.platform}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardGroupLabel}>REQUEST DETAILS</Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      Deletion request type{" "}
                      <Text style={styles.requiredMark}>*</Text>
                    </Text>

                    <Pressable
                      onPress={() => {
                        if (createMutation.isPending || isFormBlockedByExisting) return;
                        setShowTypeDropdown((visible) => !visible);
                      }}
                      style={[
                        styles.dropdownButton,
                        touched.deletionRequestType &&
                          validation.errors.deletionRequestType &&
                          styles.inputError,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: showTypeDropdown }}
                      accessibilityLabel={
                        selectedTypeOption
                          ? `Deletion request type, ${selectedTypeOption.label}`
                          : "Select deletion request type"
                      }
                    >
                      <Text
                        style={[
                          styles.dropdownButtonText,
                          !selectedTypeOption && styles.placeholderText,
                        ]}
                        numberOfLines={2}
                      >
                        {selectedTypeOption
                          ? selectedTypeOption.label
                          : "Select deletion request type"}
                      </Text>
                      <Ionicons
                        name={showTypeDropdown ? "chevron-up" : "chevron-down"}
                        size={19}
                        color={colors.textSecondary}
                      />
                    </Pressable>

                    {showTypeDropdown ? (
                      <View style={styles.dropdownMenu}>
                        {DELETION_REQUEST_TYPE_OPTIONS.map((option, index) => {
                          const selected =
                            deletionRequestType === option.value;
                          return (
                            <Pressable
                              key={option.value}
                              onPress={() => {
                                setDeletionRequestType(option.value);
                                setShowTypeDropdown(false);
                                setTouched((prev) => ({
                                  ...prev,
                                  deletionRequestType: true,
                                }));
                              }}
                              style={[
                                styles.dropdownOption,
                                index <
                                  DELETION_REQUEST_TYPE_OPTIONS.length - 1 &&
                                  styles.dropdownOptionBorder,
                                selected && styles.dropdownOptionSelected,
                              ]}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: selected }}
                            >
                              <View style={styles.dropdownOptionText}>
                                <Text style={styles.dropdownOptionTitle}>
                                  {option.label}
                                </Text>
                                <Text style={styles.dropdownOptionDesc}>
                                  {option.description}
                                </Text>
                              </View>
                              {selected ? (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={20}
                                  color={colors.primary}
                                />
                              ) : (
                                <View style={styles.radioCircle} />
                              )}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}

                    {touched.deletionRequestType &&
                    validation.errors.deletionRequestType ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.deletionRequestType}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      Issue description{" "}
                      <Text style={styles.requiredMark}>*</Text>
                    </Text>
                    <TextInput
                      value={issueDescription}
                      onChangeText={setIssueDescription}
                      onBlur={() =>
                        setTouched((prev) => ({
                          ...prev,
                          issueDescription: true,
                        }))
                      }
                      placeholder="Identify the data or account you wish to remove, without providing actual sensitive values."
                      placeholderTextColor={colors.textMuted}
                      multiline
                      textAlignVertical="top"
                      maxLength={ISSUE_DESCRIPTION_MAX_LENGTH}
                      editable={!createMutation.isPending && !isFormBlockedByExisting}
                      style={[
                        styles.input,
                        styles.multilineInput,
                        touched.issueDescription &&
                          validation.errors.issueDescription &&
                          styles.inputError,
                      ]}
                      accessibilityLabel="Issue description"
                    />
                    <View style={styles.counterRow}>
                      <Text style={styles.fieldHintFlex}>
                        Do not enter passwords, OTPs, financial details, or ID
                        numbers.
                      </Text>
                      <Text style={styles.characterCounter}>
                        {issueDescription.length}/{ISSUE_DESCRIPTION_MAX_LENGTH}
                      </Text>
                    </View>
                    {touched.issueDescription &&
                    validation.errors.issueDescription ? (
                      <Text style={styles.fieldError}>
                        {validation.errors.issueDescription}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.infoNoticeBox}>
                  <Ionicons
                    name="information-circle-outline"
                    size={19}
                    color={colors.warning}
                    style={styles.infoNoticeIcon}
                  />
                  <Text style={styles.infoNoticeText}>
                    Submitting this request does not immediately delete your
                    account or personal data. Your request will be reviewed by
                    our support team.
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    if (createMutation.isPending || isFormBlockedByExisting) return;
                    setConfirmedCheckbox((prev) => !prev);
                  }}
                  disabled={createMutation.isPending || isFormBlockedByExisting}
                  style={styles.checkboxRow}
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked: confirmedCheckbox,
                    disabled: createMutation.isPending || isFormBlockedByExisting,
                  }}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      confirmedCheckbox && styles.checkboxBoxChecked,
                    ]}
                  >
                    {confirmedCheckbox ? (
                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={colors.white}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.checkboxLabel}>
                    I confirm that I wish to submit this account or personal
                    data deletion request.
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleSubmitPress}
                  disabled={!canSubmit}
                  style={({ pressed }) => [
                    styles.submitButton,
                    !canSubmit && styles.submitButtonDisabled,
                    pressed && canSubmit && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Submit Deletion Request"
                  accessibilityState={{ disabled: !canSubmit }}
                >
                  {createMutation.isPending ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Ionicons
                      name="paper-plane-outline"
                      size={18}
                      color={canSubmit ? colors.white : colors.textMuted}
                    />
                  )}
                  <Text
                    style={[
                      styles.submitButtonText,
                      !canSubmit && styles.submitButtonTextDisabled,
                    ]}
                  >
                    {createMutation.isPending
                      ? "Submitting Deletion Request…"
                      : "Submit Deletion Request"}
                  </Text>
                </Pressable>

                {activeRequest ? (
                  <Text style={styles.blockedHintText}>
                    Only one deletion request can be active at a time. Wait until
                    your current request is completed or cancel it while Pending.
                  </Text>
                ) : null}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <ScrollView
          style={styles.flexOne}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          onScroll={onListScroll}
          scrollEventThrottle={32}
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
          <View style={styles.historyHeaderCard}>
            <View style={styles.historyHeaderText}>
              <Text style={styles.sectionHeading}>My Deletion Requests</Text>
              <Text style={styles.supportingText}>
                Track the status of your account and personal data deletion
                requests.
              </Text>
            </View>
            <Pressable
              onPress={() => void refreshFirstPage()}
              disabled={requestsRefetching}
              style={({ pressed }) => [
                styles.headerButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Refresh deletion requests"
            >
              <Ionicons
                name="refresh-outline"
                size={20}
                color={colors.primary}
              />
            </Pressable>
          </View>

          {requestsLoading ? (
            <LoadingSkeleton
              label="Loading deletion requests"
              variant="cards"
              count={3}
            />
          ) : requestsError ? (
            <View style={styles.emptyStateCard}>
              <Ionicons
                name="cloud-offline-outline"
                size={34}
                color={colors.textSecondary}
              />
              <Text style={styles.emptyTitle}>
                Couldn’t load deletion requests
              </Text>
              <Text style={styles.emptyMessage}>
                {formatDeletionRequestError(requestsErrorDetails)}
              </Text>
              <Pressable
                onPress={() => void refetchRequests()}
                style={({ pressed }) => [
                  styles.secondaryActionButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryActionText}>Try Again</Text>
              </Pressable>
            </View>
          ) : myRequests.length === 0 ? (
            <View style={styles.emptyStateCard}>
              <View style={styles.emptyIconBadge}>
                <Ionicons
                  name="document-text-outline"
                  size={28}
                  color={colors.primary}
                />
              </View>
              <Text style={styles.emptyTitle}>No deletion requests found.</Text>
              <Text style={styles.emptyMessage}>
                Your submitted account and personal data deletion requests will
                appear here.
              </Text>
              <Pressable
                onPress={() => setActiveTab("form")}
                style={({ pressed }) => [
                  styles.secondaryActionButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryActionText}>
                  Submit Deletion Request
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {myRequests.map((item) => {
                const statusDisplay = getDeletionStatusDisplay(
                  item.status,
                  colors,
                  theme === "dark",
                );

                return (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      router.push({
                        pathname: "/account-deletion-request/[id]",
                        params: { id: String(item.id) },
                      } as unknown as Href)
                    }
                    style={({ pressed }) => [
                      styles.requestCard,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.requestNumber}, ${formatDeletionRequestTypeLabel(item.deletionRequestType)}, ${statusDisplay.label}`}
                  >
                    <View style={styles.requestCardTop}>
                      <View style={styles.requestRefBlock}>
                        <Text style={styles.requestRefText}>
                          {item.requestNumber}
                        </Text>
                        <Text style={styles.requestTypeText}>
                          {formatDeletionRequestTypeLabel(
                            item.deletionRequestType,
                          )}
                        </Text>
                      </View>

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
                    </View>

                    <View style={styles.requestCardFooter}>
                      <View style={styles.requestDateRow}>
                        <Ionicons
                          name="calendar-outline"
                          size={14}
                          color={colors.textSecondary}
                        />
                        <Text style={styles.requestDateText}>
                          {formatDeletionDateTime(item.createdAt)}
                        </Text>
                      </View>

                      <View style={styles.viewDetailsRow}>
                        <Text style={styles.viewDetailsText}>View Details</Text>
                        <Ionicons
                          name="chevron-forward"
                          size={15}
                          color={colors.primary}
                        />
                      </View>
                    </View>
                  </Pressable>
                );
              })}

              <CursorListFooter
                hasMore={Boolean(hasNextPage)}
                loading={isFetchingNextPage}
                failed={isFetchNextPageError}
                onLoadMore={loadMore}
              />
            </>
          )}
        </ScrollView>
      )}

      <Modal
        visible={submittedRecord !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSubmittedRecord(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            accessibilityViewIsModal
            style={styles.successModalCard}
          >
            <View style={styles.successIconCircle}>
              <Ionicons
                name="checkmark-circle"
                size={34}
                color={colors.success}
              />
            </View>

            <Text style={styles.successModalTitle}>
              Request Submitted Successfully
            </Text>

            <Text style={styles.successModalSubtitle}>
              Your deletion request has been received and is pending review.
              Please retain your request reference number for future
              correspondence.
            </Text>

            {submittedRecord ? (
              <View style={styles.receiptBox}>
                <ReceiptRow
                  label="Reference Number"
                  value={submittedRecord.requestNumber}
                  colors={colors}
                />
                <ReceiptRow
                  label="Deletion Type"
                  value={formatDeletionRequestTypeLabel(
                    submittedRecord.deletionRequestType,
                  )}
                  colors={colors}
                />
                <ReceiptRow
                  label="Submitted Date"
                  value={formatDeletionDateTime(submittedRecord.createdAt)}
                  colors={colors}
                />
                <ReceiptRow
                  label="Status"
                  value={submittedStatusDisplay?.label ?? submittedRecord.status}
                  colors={colors}
                />
                <ReceiptRow
                  label="Registered Email"
                  value={submittedRecord.registeredEmail}
                  colors={colors}
                  isLast
                />
              </View>
            ) : null}

            {submittedRecord?.emailStatus === "SENT" ? (
              <View style={styles.emailSentNotice}>
                <Ionicons
                  name="mail-outline"
                  size={15}
                  color={colors.success}
                />
                <Text style={styles.emailSentText}>
                  A confirmation email notification has been sent to{" "}
                  {submittedRecord.registeredEmail}.
                </Text>
              </View>
            ) : null}

            <View style={styles.successModalActions}>
              <Pressable
                onPress={() => setSubmittedRecord(null)}
                style={({ pressed }) => [
                  styles.modalSecondaryButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.modalSecondaryText}>Done</Text>
              </Pressable>

              <Pressable
                onPress={handleViewMyRequestsFromSuccess}
                style={({ pressed }) => [
                  styles.modalPrimaryButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.modalPrimaryText}>View My Requests</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ReceiptRow({
  label,
  value,
  colors,
  isLast = false,
}: {
  label: string;
  value: string;
  colors: ReturnType<typeof useTheme>["colors"];
  isLast?: boolean;
}) {
  return (
    <View
      style={{
        paddingVertical: 8,
        borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 12,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          color: colors.textSecondary,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          flex: 1,
          textAlign: "right",
          fontSize: 12,
          color: colors.textPrimary,
          fontWeight: "700",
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
    flexOne: {
      flex: 1,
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
      letterSpacing: 1.3,
      color: colors.textSecondary,
    },
    headerLabel: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    headerIcon: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 12,
      backgroundColor: colors.dangerBackground,
    },
    tabBarWrapper: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 4,
    },
    tabBar: {
      flexDirection: "row",
      padding: 4,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 6,
    },
    tabItem: {
      flex: 1,
      minHeight: 40,
      borderRadius: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingHorizontal: 10,
    },
    tabItemActive: {
      backgroundColor: colors.primary,
    },
    tabText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: colors.white,
    },
    scrollContent: {
      padding: 16,
      paddingBottom: 36,
      gap: 14,
      width: "100%",
      maxWidth: 640,
      alignSelf: "center",
    },
    introCard: {
      gap: 6,
    },
    sectionHeading: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    supportingText: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    errorAlertBanner: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.dangerBackground,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    activeRequestBanner: {
      padding: 14,
      borderRadius: 14,
      backgroundColor: colors.warningBackground,
      borderWidth: 1,
      borderColor: colors.warning,
      gap: 10,
    },
    activeRequestHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexWrap: "wrap",
    },
    activeRequestTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    activeRequestBody: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textPrimary,
    },
    activeRequestActions: {
      flexDirection: "row",
      gap: 10,
    },
    activeRequestPrimaryAction: {
      flex: 1.3,
      minHeight: 42,
      paddingHorizontal: 14,
      borderRadius: 11,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    activeRequestPrimaryText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.white,
    },
    activeRequestSecondaryAction: {
      flex: 1,
      minHeight: 42,
      paddingHorizontal: 12,
      borderRadius: 11,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    activeRequestSecondaryText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    blockedHintText: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
      textAlign: "center",
    },
    errorAlertText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.danger,
    },
    card: {
      padding: 16,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 14,
    },
    cardGroupLabel: {
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 1,
      color: colors.textMuted,
    },
    fieldGroup: {
      gap: 6,
    },
    labelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    fieldLabel: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    requiredMark: {
      color: colors.danger,
    },
    readOnlyBadge: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    input: {
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontSize: 14,
      color: colors.textPrimary,
    },
    readOnlyInput: {
      backgroundColor: colors.surfaceSecondary,
      color: colors.textSecondary,
    },
    readOnlyBox: {
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 13,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    readOnlyBoxText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    multilineInput: {
      minHeight: 124,
      paddingTop: 12,
    },
    inputError: {
      borderColor: colors.danger,
    },
    fieldError: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.danger,
      fontWeight: "600",
    },
    fieldHint: {
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    counterRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    fieldHintFlex: {
      flex: 1,
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    characterCounter: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    dropdownButton: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 13,
      paddingVertical: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    dropdownButtonText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    placeholderText: {
      color: colors.textMuted,
      fontWeight: "500",
    },
    dropdownMenu: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      overflow: "hidden",
    },
    dropdownOption: {
      paddingHorizontal: 13,
      paddingVertical: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    dropdownOptionBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    dropdownOptionSelected: {
      backgroundColor: colors.primaryLight,
    },
    dropdownOptionText: {
      flex: 1,
      gap: 2,
    },
    dropdownOptionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    dropdownOptionDesc: {
      fontSize: 11,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    radioCircle: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.5,
      borderColor: colors.textMuted,
    },
    infoNoticeBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      padding: 13,
      borderRadius: 14,
      backgroundColor: colors.warningBackground,
      borderWidth: 1,
      borderColor: colors.border,
    },
    infoNoticeIcon: {
      marginTop: 1,
    },
    infoNoticeText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textPrimary,
      fontWeight: "500",
    },
    checkboxRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      paddingVertical: 4,
    },
    checkboxBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.textMuted,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    checkboxBoxChecked: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    checkboxLabel: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textPrimary,
      fontWeight: "600",
    },
    submitButton: {
      minHeight: 50,
      borderRadius: 14,
      backgroundColor: colors.danger,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 18,
    },
    submitButtonDisabled: {
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    submitButtonText: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.white,
    },
    submitButtonTextDisabled: {
      color: colors.textMuted,
    },
    historyHeaderCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    historyHeaderText: {
      flex: 1,
      gap: 4,
    },
    emptyStateCard: {
      padding: 24,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      gap: 10,
    },
    emptyIconBadge: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: colors.primaryLight,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    emptyMessage: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    secondaryActionButton: {
      marginTop: 4,
      minHeight: 44,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryActionText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.white,
    },
    requestCard: {
      padding: 15,
      borderRadius: 16,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
    },
    requestCardTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    requestRefBlock: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    requestRefText: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    requestTypeText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    statusBadge: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
    },
    statusText: {
      fontSize: 11,
      fontWeight: "800",
    },
    requestCardFooter: {
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    requestDateRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    requestDateText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    viewDetailsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
    },
    viewDetailsText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.52)",
      justifyContent: "center",
      padding: 20,
    },
    successModalCard: {
      width: "100%",
      maxWidth: 420,
      alignSelf: "center",
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 20,
      gap: 12,
    },
    successIconCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.successBackground,
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
    },
    successModalTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
      textAlign: "center",
    },
    successModalSubtitle: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: "center",
    },
    receiptBox: {
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 12,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    emailSentNotice: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      padding: 10,
      borderRadius: 10,
      backgroundColor: colors.successBackground,
    },
    emailSentText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: colors.success,
      fontWeight: "600",
    },
    successModalActions: {
      flexDirection: "row",
      gap: 10,
      marginTop: 4,
    },
    modalSecondaryButton: {
      flex: 1,
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    modalSecondaryText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    modalPrimaryButton: {
      flex: 1.3,
      minHeight: 46,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    modalPrimaryText: {
      fontSize: 13,
      fontWeight: "800",
      color: colors.white,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
