import { View } from "react-native";

import { DRAW_CATEGORIES } from "@/constants/drawCategories";
import type { BusLanguage } from "@/constants/letters";
import type { DrawCategoryOption } from "@/services/drawGuess";
import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { Segmented } from "@/ui/Segmented";
import { Badge, Chip } from "@/ui/Chip";

// The two rules a ارسم وخمن room sets, and the categories its words come from.
// The chips are the values the design draws; the database accepts anything in
// range, so a value the design never offered still reads here.

export const DRAW_TARGETS = [80, 100, 120, 140, 160, 180, 200];
export const DRAW_SECONDS = [60, 90, 120];

export type DrawSettingsProps = {
  winTarget: number;
  drawSeconds: number;
  categoryIds: string[];
  options: DrawCategoryOption[];
  language: BusLanguage;
  saving: boolean;
  // A player who is not the host reads the host's rules on the same cards, with
  // the same labels and the same values. Locked draws every control, marks the
  // host's pick as chosen, and makes it inert: no handler is called and nothing
  // here writes to the room.
  locked?: boolean;
  onChangeLanguage?: (language: BusLanguage) => void;
  onChangeWinTarget?: (points: number) => void;
  onChangeDrawSeconds?: (seconds: number) => void;
  onToggleCategory?: (id: string) => void;
};

function targetOptions(current: number) {
  return DRAW_TARGETS.includes(current) ? DRAW_TARGETS : [...DRAW_TARGETS, current].sort((a, b) => a - b);
}

function secondsOptions(current: number) {
  return DRAW_SECONDS.includes(current) ? DRAW_SECONDS : [...DRAW_SECONDS, current].sort((a, b) => a - b);
}

export function DrawSettings({
  winTarget,
  drawSeconds,
  categoryIds,
  options,
  language,
  saving,
  locked = false,
  onChangeLanguage,
  onChangeWinTarget,
  onChangeDrawSeconds,
  onToggleCategory,
}: DrawSettingsProps) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  const words = new Map(options.map((option) => [option.category, option.words]));
  const active = categoryIds.length;
  // Nothing on this card is the guest's to change; it is the host's rules, read.
  const inert = saving || locked;

  return (
    <View style={{ gap: spacing.lg }}>
      {locked ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
          <Icon name='lock' size={16} tone='muted' />
          <AppText variant='labelMd' tone='muted'>
            {t("drawHostSettingsHint")}
          </AppText>
        </View>
      ) : null}
      <Card style={{ gap: spacing.sm, borderRadius: radius.xl }}>
        <AppText variant='titleLg'>{t("gameLanguage")}</AppText>
        <Segmented
          value={language}
          disabled={inert}
          row={isDesktop}
          onChange={onChangeLanguage}
          options={[
            { value: "ar", label: t("gameLanguageArabic") },
            { value: "en", label: t("gameLanguageEnglish") },
          ]}
        />
      </Card>
      <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
        <View style={{ gap: 2 }}>
          <AppText variant='titleLg'>{t("drawWinTarget")}</AppText>
          <AppText variant='labelMd' tone='muted'>
            {t("drawWinTargetHint")}
          </AppText>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {targetOptions(winTarget).map((points) => (
            <Chip
              key={points}
              label={String(points)}
              selected={points === winTarget}
              disabled={inert}
              onPress={() => onChangeWinTarget?.(points)}
            />
          ))}
        </View>
      </Card>

      <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
        <View style={{ gap: 2 }}>
          <AppText variant='titleLg'>{t("drawSeconds")}</AppText>
          <AppText variant='labelMd' tone='muted'>
            {t("drawSecondsHint")}
          </AppText>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {secondsOptions(drawSeconds).map((seconds) => (
            <Chip
              key={seconds}
              label={String(seconds)}
              selected={seconds === drawSeconds}
              disabled={inert}
              onPress={() => onChangeDrawSeconds?.(seconds)}
            />
          ))}
        </View>
      </Card>

      <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: spacing.sm,
          }}
        >
          <View style={{ gap: 2, flexShrink: 1 }}>
            <AppText variant='titleLg'>{t("drawCategories")}</AppText>
            <AppText variant='labelMd' tone='muted'>
              {t("drawCategoriesHint")}
            </AppText>
          </View>

          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 4,
              borderRadius: radius.full,
              backgroundColor: colors.container,
              flexShrink: 0,
            }}
          >
            <AppText variant='labelMd' style={{ color: colors.accentText }}>
              {t("drawCategoriesCount", { count: active })}
            </AppText>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {DRAW_CATEGORIES.map((category) => {
            const count = words.get(category.id) ?? 0;
            const selected = categoryIds.includes(category.id);

            return (
              <Chip
                key={category.id}
                // The word count is the reason this picker differs from the bus
                // game's: a category the dictionary cannot serve produces no round.
                label={options.length ? `${category[language]} ${count}` : category[language]}
                selected={selected}
                icon={selected ? "check" : "add"}
                disabled={inert || options.length === 0 || (!selected && count === 0)}
                onPress={() => onToggleCategory?.(category.id)}
              />
            );
          })}
        </View>

        {options.length > 0 && DRAW_CATEGORIES.some(({ id }) => !words.get(id)) ? (
          <AppText variant='labelMd' tone='muted'>
            {t("drawNoWords")}
          </AppText>
        ) : null}

      </Card>
    </View>
  );
}

// The same rules, read-only, for a player who is not the host.
export function DrawSettingsView({
  winTarget,
  drawSeconds,
  categoryIds,
  language,
}: {
  winTarget: number;
  drawSeconds: number;
  categoryIds: string[];
  language: BusLanguage;
}) {
  const { t } = useLanguage();

  return (
    <Card style={{ gap: spacing.sm, borderRadius: radius.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant='titleLg' style={{ flexShrink: 1 }}>
          {t("drawHostSettings")}
        </AppText>
        <View style={{ flex: 1 }} />
        <Badge label={`${t("drawWinTarget")} ${winTarget}`} tone='muted' />
        <Badge label={`${drawSeconds} ${t("drawSecondsUnit")}`} tone='muted' />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
        {DRAW_CATEGORIES.filter((category) => categoryIds.includes(category.id)).map((category) => (
          <Badge key={category.id} label={category[language]} tone='muted' />
        ))}
      </View>
    </Card>
  );
}
