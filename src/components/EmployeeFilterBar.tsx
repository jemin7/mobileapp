import { Ionicons } from "@expo/vector-icons";
import { useRef, useState, type ComponentProps, type RefObject } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";

import {
  EMPTY_EMPLOYEE_FILTERS,
  type EmployeeListFilters,
} from "../api/team";
import { useTheme } from "../theme/ThemeProvider";
import { AppText as Text, AppTextInput as TextInput } from "./InterTypography";

type Colors = ReturnType<typeof useTheme>["colors"];
type IoniconName = ComponentProps<typeof Ionicons>["name"];
type FilterKey = keyof EmployeeListFilters;

type DropdownAnchor = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type EmployeeFilterBarProps = {
  searchQuery: string;
  onChangeSearchQuery: (value: string) => void;
  searchPlaceholder: string;
  filters: EmployeeListFilters;
  onChangeFilters: (next: EmployeeListFilters) => void;
  branchOptions: string[];
  departmentOptions: string[];
  designationOptions: string[];
  isLoadingOptions?: boolean;
  resultCountLabel?: string;
  sortReversed?: boolean;
  onToggleSortOrder?: () => void;
};

type FilterDropdownTriggerProps = {
  title: string;
  placeholder: string;
  icon: IoniconName;
  selected: string | null;
  isOpen: boolean;
  backdropRef: RefObject<ViewInstance | null>;
  onOpen: (anchor: DropdownAnchor | null) => void;
  styles: ReturnType<typeof createStyles>;
  colors: Colors;
};

function FilterDropdownTrigger({
  title,
  placeholder,
  icon,
  selected,
  isOpen,
  backdropRef,
  onOpen,
  styles,
  colors,
}: FilterDropdownTriggerProps) {
  const triggerRef = useRef<ViewInstance>(null);

  const handlePress = () => {
    const trigger = triggerRef.current;
    const container = backdropRef.current;

    if (trigger && container) {
      trigger.measureLayout(
        container,
        (left, top, width, height) => {
          onOpen({ left, top, width, height });
        },
        () => {
          onOpen(null);
        },
      );
      return;
    }

    onOpen(null);
  };

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={16} color={colors.primary} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>

      <View ref={triggerRef} collapsable={false}>
        <Pressable
          onPress={handlePress}
          style={({ pressed }) => [
            styles.dropdownField,
            isOpen && styles.dropdownFieldOpen,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${selected ?? placeholder}`}
          accessibilityState={{ expanded: isOpen }}
        >
          <Text
            style={[
              styles.dropdownValueText,
              !selected && styles.dropdownPlaceholderText,
            ]}
            numberOfLines={1}
          >
            {selected ?? placeholder}
          </Text>
          <Ionicons
            name={isOpen ? "chevron-up" : "chevron-down"}
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>
      </View>
    </View>
  );
}

export default function EmployeeFilterBar({
  searchQuery,
  onChangeSearchQuery,
  searchPlaceholder,
  filters,
  onChangeFilters,
  branchOptions,
  departmentOptions,
  designationOptions,
  isLoadingOptions = false,
  resultCountLabel,
  sortReversed = false,
  onToggleSortOrder,
}: EmployeeFilterBarProps) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const backdropRef = useRef<ViewInstance>(null);
  const [backdropHeight, setBackdropHeight] = useState(0);
  const [modalVisible, setModalVisible] = useState(false);
  const [draftFilters, setDraftFilters] = useState<EmployeeListFilters>(filters);
  const [openDropdown, setOpenDropdown] = useState<FilterKey | null>(null);
  const [dropdownAnchor, setDropdownAnchor] = useState<DropdownAnchor | null>(null);

  const activeFiltersList: {
    key: FilterKey;
    label: string;
    value: string;
  }[] = [];

  if (filters.branch) {
    activeFiltersList.push({
      key: "branch",
      label: "Branch",
      value: filters.branch,
    });
  }
  if (filters.department) {
    activeFiltersList.push({
      key: "department",
      label: "Department",
      value: filters.department,
    });
  }
  if (filters.designation) {
    activeFiltersList.push({
      key: "designation",
      label: "Designation",
      value: filters.designation,
    });
  }

  const activeCount = activeFiltersList.length;
  const draftCount = [
    draftFilters.branch,
    draftFilters.department,
    draftFilters.designation,
  ].filter(Boolean).length;

  const closeDropdown = () => {
    setOpenDropdown(null);
    setDropdownAnchor(null);
  };

  const openModal = () => {
    setDraftFilters(filters);
    closeDropdown();
    setModalVisible(true);
  };

  const closeModal = () => {
    closeDropdown();
    setModalVisible(false);
  };

  const applyFilters = () => {
    closeDropdown();
    onChangeFilters(draftFilters);
    setModalVisible(false);
  };

  const resetDraft = () => {
    setDraftFilters(EMPTY_EMPLOYEE_FILTERS);
    closeDropdown();
  };

  const handleOpenDropdown = (key: FilterKey, anchor: DropdownAnchor | null) => {
    if (openDropdown === key) {
      closeDropdown();
      return;
    }
    setDropdownAnchor(anchor);
    setOpenDropdown(key);
  };

  const activeDropdownConfig =
    openDropdown === "branch"
      ? {
          key: "branch" as const,
          allLabel: "All Branches",
          options: branchOptions,
          selected: draftFilters.branch,
          emptyText: isLoadingOptions
            ? "Loading branches…"
            : "No branches available.",
        }
      : openDropdown === "department"
        ? {
            key: "department" as const,
            allLabel: "All Departments",
            options: departmentOptions,
            selected: draftFilters.department,
            emptyText: isLoadingOptions
              ? "Loading departments…"
              : "No departments available.",
          }
        : openDropdown === "designation"
          ? {
              key: "designation" as const,
              allLabel: "All Designations",
              options: designationOptions,
              selected: draftFilters.designation,
              emptyText: isLoadingOptions
                ? "Loading designations…"
                : "No designations available.",
            }
          : null;

  const overlayPositionStyle = (() => {
    if (!dropdownAnchor) {
      return styles.dropdownOverlayCentered;
    }
    const maxAllowed = 220;
    const margin = 16;
    const gap = 6;
    const spaceBelow =
      backdropHeight > 0
        ? backdropHeight - (dropdownAnchor.top + dropdownAnchor.height + margin)
        : maxAllowed;
    const spaceAbove = dropdownAnchor.top - margin;
    const openDownward = spaceBelow >= 130 || spaceBelow >= spaceAbove;

    if (openDownward) {
      return {
        position: "absolute" as const,
        left: dropdownAnchor.left,
        width: dropdownAnchor.width,
        top: dropdownAnchor.top + dropdownAnchor.height + gap,
        maxHeight: Math.min(maxAllowed, Math.max(110, spaceBelow)),
      };
    }

    return {
      position: "absolute" as const,
      left: dropdownAnchor.left,
      width: dropdownAnchor.width,
      bottom: Math.max(margin, backdropHeight - dropdownAnchor.top + gap),
      maxHeight: Math.min(maxAllowed, Math.max(110, spaceAbove)),
    };
  })();

  return (
    <View style={styles.wrapper}>
      <View style={styles.searchRow}>
        <View style={styles.searchContainer}>
          <Ionicons
            name="search-outline"
            size={20}
            color={colors.textSecondary}
          />
          <TextInput
            style={styles.searchInput}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={onChangeSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => onChangeSearchQuery("")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={openModal}
          style={({ pressed }) => [
            styles.filterButton,
            activeCount > 0 && styles.filterButtonActive,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            activeCount > 0
              ? `Filter employees, ${activeCount} active`
              : "Filter employees"
          }
        >
          <Ionicons
            name="options-outline"
            size={20}
            color={activeCount > 0 ? colors.primary : colors.textPrimary}
          />
          {activeCount > 0 ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {activeCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activePillsRow}
        >
          {activeFiltersList.map((item) => (
            <Pressable
              key={item.key}
              onPress={() =>
                onChangeFilters({
                  ...filters,
                  [item.key]: null,
                })
              }
              style={({ pressed }) => [
                styles.activePill,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.label} filter ${item.value}`}
            >
              <Text style={styles.activePillText} numberOfLines={1}>
                {item.label}: {item.value}
              </Text>
              <Ionicons name="close" size={14} color={colors.primary} />
            </Pressable>
          ))}

          {activeCount > 1 ? (
            <Pressable
              onPress={() => onChangeFilters(EMPTY_EMPLOYEE_FILTERS)}
              style={({ pressed }) => [
                styles.clearAllPill,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
            >
              <Text style={styles.clearAllPillText}>Clear all</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}

      {resultCountLabel || onToggleSortOrder ? (
        <View style={styles.controlsSubRow}>
          <View style={styles.resultCountContainer}>
            {resultCountLabel ? (
              <Text style={styles.resultCountText}>{resultCountLabel}</Text>
            ) : null}
          </View>

          {onToggleSortOrder ? (
            <Pressable
              onPress={onToggleSortOrder}
              style={({ pressed }) => [
                styles.sortButton,
                sortReversed && styles.sortButtonActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                sortReversed
                  ? "Employee list order reversed. Tap to restore order."
                  : "Reverse employee list order."
              }
            >
              <Ionicons
                name="swap-vertical-outline"
                size={18}
                color={sortReversed ? colors.primary : colors.textPrimary}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Modal
        transparent
        visible={modalVisible}
        animationType="fade"
        onRequestClose={() => {
          if (openDropdown) {
            closeDropdown();
          } else {
            closeModal();
          }
        }}
      >
        <View
          ref={backdropRef}
          onLayout={(event) => setBackdropHeight(event.nativeEvent.layout.height)}
          style={styles.backdrop}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeModal}
            accessible={false}
          />

          <View style={styles.popupCard} accessibilityViewIsModal>
            <View style={styles.modalHeader}>
              <Text accessibilityRole="header" style={styles.modalTitle}>
                Filter Employees
              </Text>
              <Pressable
                onPress={closeModal}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close filter modal"
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.modalContent}>
              <FilterDropdownTrigger
                title="Branch"
                placeholder="Select branch"
                icon="business-outline"
                selected={draftFilters.branch}
                isOpen={openDropdown === "branch"}
                backdropRef={backdropRef}
                onOpen={(anchor) => handleOpenDropdown("branch", anchor)}
                styles={styles}
                colors={colors}
              />

              <FilterDropdownTrigger
                title="Department"
                placeholder="Select department"
                icon="grid-outline"
                selected={draftFilters.department}
                isOpen={openDropdown === "department"}
                backdropRef={backdropRef}
                onOpen={(anchor) => handleOpenDropdown("department", anchor)}
                styles={styles}
                colors={colors}
              />

              <FilterDropdownTrigger
                title="Designation"
                placeholder="Select designation"
                icon="briefcase-outline"
                selected={draftFilters.designation}
                isOpen={openDropdown === "designation"}
                backdropRef={backdropRef}
                onOpen={(anchor) => handleOpenDropdown("designation", anchor)}
                styles={styles}
                colors={colors}
              />
            </View>

            <View style={styles.modalFooter}>
              <Pressable
                onPress={resetDraft}
                disabled={draftCount === 0}
                style={({ pressed }) => [
                  styles.resetButton,
                  draftCount === 0 && styles.disabledButton,
                  pressed && draftCount > 0 && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.resetButtonText}>Reset</Text>
              </Pressable>

              <Pressable
                onPress={applyFilters}
                style={({ pressed }) => [
                  styles.applyButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.applyButtonText}>
                  {draftCount > 0
                    ? `Apply (${draftCount})`
                    : "Apply Filters"}
                </Text>
              </Pressable>
            </View>
          </View>

          {activeDropdownConfig ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={closeDropdown}
                accessible={false}
              />
              <View style={[styles.dropdownOverlayMenu, overlayPositionStyle]}>
                {activeDropdownConfig.options.length === 0 ? (
                  <Text style={styles.emptySectionText}>
                    {activeDropdownConfig.emptyText}
                  </Text>
                ) : (
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                  >
                    <Pressable
                      onPress={() => {
                        setDraftFilters((current) => ({
                          ...current,
                          [activeDropdownConfig.key]: null,
                        }));
                        closeDropdown();
                      }}
                      style={({ pressed }) => [
                        styles.dropdownOption,
                        activeDropdownConfig.selected === null &&
                          styles.dropdownOptionSelected,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{
                        checked: activeDropdownConfig.selected === null,
                      }}
                    >
                      <Text
                        style={[
                          styles.dropdownOptionText,
                          activeDropdownConfig.selected === null &&
                            styles.dropdownOptionTextSelected,
                        ]}
                      >
                        {activeDropdownConfig.allLabel}
                      </Text>
                      {activeDropdownConfig.selected === null ? (
                        <Ionicons
                          name="checkmark"
                          size={18}
                          color={colors.primary}
                        />
                      ) : null}
                    </Pressable>

                    {activeDropdownConfig.options.map((option, index) => {
                      const isSelected = activeDropdownConfig.selected === option;
                      return (
                        <Pressable
                          key={option}
                          onPress={() => {
                            setDraftFilters((current) => ({
                              ...current,
                              [activeDropdownConfig.key]: option,
                            }));
                            closeDropdown();
                          }}
                          style={({ pressed }) => [
                            styles.dropdownOption,
                            index === activeDropdownConfig.options.length - 1 &&
                              styles.dropdownOptionLast,
                            isSelected && styles.dropdownOptionSelected,
                            pressed && styles.pressed,
                          ]}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: isSelected }}
                        >
                          <Text
                            style={[
                              styles.dropdownOptionText,
                              isSelected && styles.dropdownOptionTextSelected,
                            ]}
                            numberOfLines={1}
                          >
                            {option}
                          </Text>
                          {isSelected ? (
                            <Ionicons
                              name="checkmark"
                              size={18}
                              color={colors.primary}
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    wrapper: {
      marginBottom: 10,
      gap: 8,
    },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    searchContainer: {
      flex: 1,
      height: 46,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 13,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 0,
      fontSize: 14,
      color: colors.textPrimary,
    },
    filterButton: {
      width: 46,
      height: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterButtonActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    controlsSubRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    resultCountContainer: {
      flex: 1,
      minWidth: 0,
    },
    resultCountText: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    sortButton: {
      width: 46,
      height: 34,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sortButtonActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    filterBadge: {
      position: "absolute",
      top: 5,
      right: 5,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      paddingHorizontal: 4,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    filterBadgeText: {
      fontSize: 10,
      fontWeight: "800",
      color: colors.white,
    },
    activePillsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 2,
    },
    activePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    activePillText: {
      maxWidth: 180,
      fontSize: 12,
      fontWeight: "700",
      color: colors.primary,
    },
    clearAllPill: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    clearAllPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textSecondary,
    },
    backdrop: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingVertical: 24,
      backgroundColor: "rgba(15, 23, 42, 0.45)",
    },
    popupCard: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
      elevation: 10,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.16,
      shadowRadius: 20,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    closeButton: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    modalContent: {
      paddingHorizontal: 20,
      paddingVertical: 16,
      gap: 16,
    },
    section: {
      gap: 8,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.textPrimary,
    },
    dropdownField: {
      minHeight: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dropdownFieldOpen: {
      borderColor: colors.primary,
    },
    dropdownValueText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    dropdownPlaceholderText: {
      fontWeight: "600",
      color: colors.textSecondary,
    },
    dropdownOverlayMenu: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: "hidden",
      elevation: 16,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.22,
      shadowRadius: 18,
    },
    dropdownOverlayCentered: {
      width: "86%",
      maxWidth: 380,
      maxHeight: 240,
      alignSelf: "center",
      marginTop: "auto",
      marginBottom: "auto",
    },
    dropdownOption: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    dropdownOptionLast: {
      borderBottomWidth: 0,
    },
    dropdownOptionSelected: {
      backgroundColor: colors.primaryLight,
    },
    dropdownOptionText: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: "600",
      color: colors.textPrimary,
    },
    dropdownOptionTextSelected: {
      fontWeight: "800",
      color: colors.primary,
    },
    emptySectionText: {
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 12.5,
      color: colors.textSecondary,
    },
    modalFooter: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 16,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    resetButton: {
      flex: 1,
      height: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    resetButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
    },
    applyButton: {
      flex: 2,
      height: 46,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    applyButtonText: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.white,
    },
    disabledButton: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.75,
    },
  });
}
