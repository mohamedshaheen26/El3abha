import { gameNameKey } from "@/lib/gameName";
import { useRef, useState, type ComponentRef } from "react";
import { Modal, Pressable, useWindowDimensions, View } from "react-native";

import { BUS_CATEGORIES, builtInLabel } from "@/constants/busCategories";
import type { BusLanguage } from "@/constants/letters";
import { formatRoomCode } from "@/lib/roomCode";
import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { withYouTag } from "@/lib/youTag";
import { AppText } from "@/ui/AppText";
import { defaultAvatarKey } from "@/lib/avatar";
import { Avatar } from "@/ui/Avatar";
import { Button, IconButton } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge, Chip } from "@/ui/Chip";
import { Icon, type IconName } from "@/ui/Icon";
import { Screen, Section } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { useErrorToast } from "@/ui/Toast";
import { Segmented } from "@/ui/Segmented";
import { AddCategoryRow, CustomCategoryChip } from "@/ui/CustomCategory";
import type { DrawCategoryOption } from "@/services/drawGuess";
import { DrawSettings, DrawSettingsView } from "./DrawSettings";
import type { RoomCategory } from "@/types/bus";
import type { Room, RoomPlayer, RoundEndMode } from "@/types/room";

export type RoomViewProps = {
  room: Room | null;
  players: RoomPlayer[];
  currentUserId?: string;
  isHost: boolean;
  currentPlayer?: RoomPlayer;
  allReady: boolean;
  actionLoading: boolean;
  error?: string;
  endMode: RoundEndMode;
  durationSeconds: number;
  roundsPerMatch: number;
  categoryIds: string[];
  customCategories: RoomCategory[];
  gameLanguage: BusLanguage;
  settingsSaving: boolean;
  // ارسم وخمن only: the points that end a match, the length of a drawing, and
  // how many words the dictionary has per category.
  drawWinTarget: number;
  drawSeconds: number;
  drawCategoryOptions: DrawCategoryOption[];
  linkCopied: boolean;
  // True when the phone refused the copy, so the card says so instead of lying.
  linkCopyFailed: boolean;
  onChangeLanguage: (language: BusLanguage) => void;
  onChangeEndMode: (mode: RoundEndMode) => void;
  onChangeDuration: (seconds: number) => void;
  onChangeRounds: (rounds: number) => void;
  onChangeDrawWinTarget: (points: number) => void;
  onChangeDrawSeconds: (seconds: number) => void;
  onToggleCategory: (id: string) => void;
  onAddCustomCategory: (label: string) => void;
  onRemoveCustomCategory: (id: string) => void;
  onToggleReady: () => void;
  onStartGame: () => void;
  onStartNextRound: () => void;
  // Host only: ends the room for every player in it.
  onCloseRoom: () => void;
  onLeave: () => void;
  // Asks before leaving the room; false means there was nothing to guard.
  onRequestLeave: (destination?: string, after?: () => void | Promise<void>) => boolean;
  onKick: (userId: string) => void;
  // Host only: hands the room over, so the player picked runs it from then on.
  onTransferHost: (userId: string) => void;
  onRefresh: () => void;
  onCopyLink: () => void;
  onBackHome: () => void;
};

export function RoomView({
  room,
  players,
  currentUserId,
  isHost,
  currentPlayer,
  allReady,
  actionLoading,
  error,
  endMode,
  durationSeconds,
  roundsPerMatch,
  categoryIds,
  customCategories,
  gameLanguage,
  settingsSaving,
  drawWinTarget,
  drawSeconds,
  drawCategoryOptions,
  linkCopied,
  linkCopyFailed,
  onChangeLanguage,
  onChangeEndMode,
  onChangeDuration,
  onChangeRounds,
  onChangeDrawWinTarget,
  onChangeDrawSeconds,
  onToggleCategory,
  onAddCustomCategory,
  onRemoveCustomCategory,
  onToggleReady,
  onStartGame,
  onStartNextRound,
  onCloseRoom,
  onLeave,
  onRequestLeave,
  onKick,
  onTransferHost,
  onRefresh,
  onCopyLink,
  onBackHome,
}: RoomViewProps) {
  const { t, language } = useLanguage();
  const isDesktop = useIsDesktop();
  // A room action that failed is said over the page, not in it.
  useErrorToast(error);

  if (!room) {
    return (
      <View style={{ flex: 1 }}>
        <Screen
          scroll
          onRefresh={onRefresh}
          edges={["top"]}
          pinnedTop={
            <ScreenHeader title={t("roomTitle")} onBack={onBackHome} />
          }
        >
          <View style={{ padding: spacing.md, gap: spacing.md }}>
            <Card style={{ gap: spacing.sm, alignItems: "center" }}>
              <Icon name='meeting-room' size={28} tone='muted' />
              <AppText variant='titleMd' align='center'>
                {error || t("roomMissing")}
              </AppText>
              <Button label={t("retry")} variant='secondary' onPress={onRefresh} />
            </Card>
          </View>
        </Screen>
      </View>
    );
  }

  const playing = room.status === "playing";

  // The two columns the design splits the lobby into: the host's setup on the
  // wide side, the invite and the players on the narrow one. On the phone the
  // same blocks stack, invite and players first.
  const rail = (
    <View style={{ gap: spacing.lg }}>
      <InviteCard
        room={room}
        linkCopied={linkCopied}
        linkCopyFailed={linkCopyFailed}
        onCopyLink={onCopyLink}
      />

      <PlayersCard
        room={room}
        players={players}
        currentUserId={currentUserId}
        isHost={isHost}
        readyBusy={actionLoading}
        onToggleReady={onToggleReady}
        onKick={onKick}
        onTransferHost={onTransferHost}
      />
    </View>
  );

  // A draw room sets two rules of its own and no end mode at all.
  const isDrawRoom = room?.game_type === "draw_guess";

  const setup = (
    <View style={{ gap: spacing.lg }}>
      {isDrawRoom ? (
        playing ? (
          // A round is running, so there is nothing to set: everyone reads the
          // rules as a line, the host included.
          <DrawSettingsView
            winTarget={drawWinTarget}
            drawSeconds={drawSeconds}
            categoryIds={categoryIds}
            language={gameLanguage}
          />
        ) : (
          // The host sets the rules. Everyone else reads the same cards, with his
          // picks marked as chosen and every control inert.
          <DrawSettings
            winTarget={drawWinTarget}
            drawSeconds={drawSeconds}
            categoryIds={categoryIds}
            options={drawCategoryOptions}
            language={gameLanguage}
            saving={settingsSaving}
            locked={!isHost}
            onChangeLanguage={isHost ? onChangeLanguage : undefined}
            onChangeWinTarget={isHost ? onChangeDrawWinTarget : undefined}
            onChangeDrawSeconds={isHost ? onChangeDrawSeconds : undefined}
            onToggleCategory={isHost ? onToggleCategory : undefined}
          />
        )
      ) : playing ? (
        // A round is running, so there is nothing to set: everyone reads the
        // rules as a summary, the host included.
        <PlayerSettings
          endMode={endMode}
          durationSeconds={durationSeconds}
          roundsPerMatch={roundsPerMatch}
          categoryIds={categoryIds}
          customCategories={customCategories}
          gameLanguage={gameLanguage}
        />
      ) : (
        // The host sets the rules. Everyone else reads the same cards, with his
        // picks marked as chosen and every control inert.
        <HostSettings
          endMode={endMode}
          durationSeconds={durationSeconds}
          roundsPerMatch={roundsPerMatch}
          categoryIds={categoryIds}
          customCategories={customCategories}
          gameLanguage={gameLanguage}
          saving={settingsSaving}
          locked={!isHost}
          onChangeLanguage={isHost ? onChangeLanguage : undefined}
          onChangeEndMode={isHost ? onChangeEndMode : undefined}
          onChangeDuration={isHost ? onChangeDuration : undefined}
          onChangeRounds={isHost ? onChangeRounds : undefined}
          onToggleCategory={isHost ? onToggleCategory : undefined}
          onAddCustomCategory={isHost ? onAddCustomCategory : undefined}
          onRemoveCustomCategory={isHost ? onRemoveCustomCategory : undefined}
        />
      )}

      {isHost ? (
        <View style={{ gap: spacing.sm }}>
          <Button
            label={playing ? t("nextRound") : t("startGameWithCount", { count: players.length })}
            icon='play-arrow'
            iconMirror={language === "ar"}
            disabled={!allReady || actionLoading}
            loading={actionLoading}
            onPress={playing ? onStartNextRound : onStartGame}
          />
          {/* The design draws this button with everyone ready, so it never shows
              a reason. It is disabled until they are, and this says why. */}
          {allReady ? null : (
            <AppText variant='labelMd' tone='muted' align='center'>
              {t("waitingReady")}
            </AppText>
          )}
          {/* The way out for a room nobody is going to play in any more: it ends
              the room for everyone instead of leaving it standing until the
              players are sent home by the idle sweep. */}
          <Button
            label={t("closeRoom")}
            variant='secondary'
            disabled={actionLoading}
            onPress={onCloseRoom}
          />
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Button
            label={currentPlayer?.is_ready ? t("gettingReady") : t("imReady")}
            variant={currentPlayer?.is_ready ? "secondary" : "success"}
            icon={currentPlayer?.is_ready ? "check-circle" : "pan-tool"}
            loading={actionLoading}
            onPress={onToggleReady}
          />
          <AppText variant='labelMd' tone='muted' align='center'>
            {t("waitingHost", { name: hostName(players) })}
          </AppText>
          {/* The guest's own way out, where the host has his close button: it
              asks first, then really leaves the room and lands in the lobby. */}
          <Button
            label={t("leaveRoom")}
            variant='secondary'
            icon='logout'
            disabled={actionLoading}
            onPress={() => {
              if (!onRequestLeave("/play")) onBackHome();
            }}
          />
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen
        scroll
        onRefresh={onRefresh}
        edges={["top"]}
        pinnedTop={
          <ScreenHeader title={t("gameRoomTitle", { game: t(gameNameKey(room.game_type)) })} onBack={() => { if (!onRequestLeave("/")) onBackHome(); }} />
        }
      >
        <View
          style={{
            paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
            paddingTop: spacing.lg,
            paddingBottom: spacing.lg,
            gap: spacing.lg,
          }}
        >
          {isDesktop ? (
            <View style={{ flexDirection: "row", gap: spacing.xl, alignItems: "flex-start" }}>
              <View style={{ flex: 2, minWidth: 0 }}>{setup}</View>
              <View style={{ flex: 1, minWidth: 0 }}>{rail}</View>
            </View>
          ) : (
            <>
              {rail}
              {setup}
            </>
          )}
        </View>
      </Screen>
    </View>
  );
}

function hostName(players: RoomPlayer[]) {
  return players.find((player) => player.is_host)?.display_name ?? "صاحب الغرفة";
}

function InviteCard({
  room,
  linkCopied,
  linkCopyFailed,
  onCopyLink,
}: {
  room: Room;
  linkCopied: boolean;
  linkCopyFailed: boolean;
  onCopyLink: () => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  return (
    <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
      <View style={{ gap: 2 }}>
        <AppText variant='titleLg'>{t("inviteFriends")}</AppText>
        <AppText variant='labelMd' tone='muted'>
          {t("inviteHint")}
        </AppText>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.md,
          padding: spacing.sm,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          backgroundColor: colors.containerLow,
        }}
      >
        <AppText variant='monoLg' tone='primary' numberOfLines={1} style={{ flex: 1 }}>
          {formatRoomCode(room.code)}
        </AppText>

        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t("copyLink")}
          onPress={onCopyLink}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.xs,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.containerLowest,
            opacity: pressed ? 0.8 : 1,
            flexShrink: 0,
          })}
        >
          <Icon name={linkCopied ? "check" : "content-copy"} size={16} tone='accent' />
          <AppText variant='labelMd'>
            {linkCopied ? t("linkCopied") : t("copyLink")}
          </AppText>
        </Pressable>
      </View>

      {linkCopyFailed ? (
        <AppText variant='labelSm' tone='muted'>
          {t("copyLinkFailed")}
        </AppText>
      ) : null}
    </Card>
  );
}

function PlayersCard({
  room,
  players,
  currentUserId,
  isHost,
  readyBusy,
  onToggleReady,
  onKick,
  onTransferHost,
}: {
  room: Room;
  players: RoomPlayer[];
  currentUserId?: string;
  isHost: boolean;
  readyBusy: boolean;
  onToggleReady: () => void;
  onKick: (userId: string) => void;
  onTransferHost: (userId: string) => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  // One row's menu at a time: the row that was open closes as another opens.
  const [menu, setMenu] = useState<(MenuAnchor & { userId: string }) | null>(null);

  return (
    <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <AppText variant='titleLg' numberOfLines={1} style={{ flexShrink: 1 }}>
          {t("playersInRoom")}
        </AppText>
        <Badge
          label={`${players.length}/${room.max_players}`}
          tone={players.length >= room.max_players ? "warning" : "primary"}
        />
      </View>

      <View style={{ gap: spacing.sm }}>
        {players.map((player) => {
          const isYou = player.user_id === currentUserId;

          return (
            <PlayerRow
              key={player.id}
              player={player}
              isYou={isYou}
              // The host's own row carries no menu: the design gives the ⋮ to
              // the rows he can act on, and he cannot act on himself.
              canManage={isHost && !isYou}
              menuOpen={menu?.userId === player.user_id}
              // The player's own row carries the switch for his state, the host's
              // included: the design gives every row a state pill and no one else
              // can set it for him.
              onToggleReady={isYou ? onToggleReady : undefined}
              readyBusy={readyBusy}
              onOpenMenu={(anchor) =>
                setMenu({ ...anchor, userId: player.user_id })
              }
              onCloseMenu={() => setMenu(null)}
            />
          );
        })}
      </View>

      {menu ? (
        <PlayerRowMenu
          anchor={menu}
          userId={menu.userId}
          onTransferHost={onTransferHost}
          onKick={onKick}
          onClose={() => setMenu(null)}
        />
      ) : null}

      {players.length === 1 ? (
        <AppText variant='labelMd' tone='muted'>
          {t("inviteHint")}
        </AppText>
      ) : null}
    </Card>
  );
}

// Where the ⋮ sits on the page, read off the button when it is pressed, so its
// menu hangs from the button rather than from a corner of the window.
type MenuAnchor = { x: number; y: number; width: number; height: number };

function PlayerRow({
  player,
  isYou,
  canManage,
  readyBusy,
  menuOpen,
  onToggleReady,
  onOpenMenu,
  onCloseMenu,
}: {
  player: RoomPlayer;
  isYou: boolean;
  canManage: boolean;
  readyBusy: boolean;
  menuOpen: boolean;
  onToggleReady?: () => void;
  onOpenMenu: (anchor: MenuAnchor) => void;
  onCloseMenu: () => void;
}) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const isHost = player.is_host;
  const menuButton = useRef<ComponentRef<typeof View>>(null);

  const toggleMenu = () => {
    if (menuOpen) {
      onCloseMenu();
      return;
    }

    menuButton.current?.measureInWindow((x, y, width, height) =>
      onOpenMenu({ x, y, width, height }),
    );
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: spacing.sm,
        paddingHorizontal: spacing.sm,
        paddingVertical: isHost ? 12 : 10,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: isHost ? colors.primary : colors.outlineVariant,
        backgroundColor: isHost ? colors.container : colors.containerLow,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 }}>
        <View>
          <View
            style={{
              borderRadius: radius.full,
              borderWidth: isHost ? 2 : 1,
              borderColor: isHost ? colors.primary : colors.outlineVariant,
            }}
          >
            <Avatar
              avatarKey={player.avatar_key ?? defaultAvatarKey(player.user_id)}
              size={isHost ? 38 : 34}
            />
          </View>

          {isHost ? (
            <View
              style={{
                position: "absolute",
                top: -4,
                end: -4,
                width: 18,
                height: 18,
                borderRadius: radius.full,
                backgroundColor: colors.primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name='workspace-premium' size={11} tone='onPrimary' />
            </View>
          ) : null}
        </View>

        <View style={{ gap: 1, flexShrink: 1, alignItems: "flex-start" }}>
          <AppText variant='labelLg' numberOfLines={1}>
            {withYouTag(player.display_name, isYou, t("you"))}
          </AppText>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 0 }}>
        <StatePill
          ready={player.is_ready}
          label={player.is_ready ? t("ready") : t("gettingReady")}
          onPress={onToggleReady}
          disabled={readyBusy}
        />

        {/* What the host can do to this player lives behind one ⋮, the way the
            design draws it, instead of a button per action on the row. */}
        {canManage ? (
          <Pressable
            ref={menuButton}
            accessibilityRole='button'
            accessibilityLabel={t("playerOptions", { name: player.display_name })}
            accessibilityState={{ expanded: menuOpen }}
            onPress={toggleMenu}
            style={({ pressed }) => ({
              width: 32,
              height: 32,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              backgroundColor: pressed ? colors.container : colors.containerLowest,
              alignItems: "center",
              justifyContent: "center",
              ...elevation.raised(isDark),
            })}
          >
            <Icon name='more-vert' size={18} tone='muted' />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// The row's ⋮ menu: a 160 card under the button with the two things the host can
// do to a player. It floats over the rows below it, and a tap anywhere else
// closes it.
function PlayerRowMenu({
  anchor,
  userId,
  onTransferHost,
  onKick,
  onClose,
}: {
  anchor: MenuAnchor;
  userId: string;
  onTransferHost: (userId: string) => void;
  onKick: (userId: string) => void;
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const { width: windowWidth } = useWindowDimensions();

  const MENU_WIDTH = 160;
  const EDGE = spacing.sm;
  // The design hangs the menu off the button's left edge, which is the side it
  // opens towards in Arabic. In English that button sits at the other end of the
  // row, so the menu lines its other edge up with it instead of running off the
  // window; either way it stays on the screen.
  const wanted =
    language === "ar" ? anchor.x : anchor.x + anchor.width - MENU_WIDTH;
  const left = Math.max(EDGE, Math.min(wanted, windowWidth - MENU_WIDTH - EDGE));
  const top = anchor.y + anchor.height + 6;

  const item = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.sm,
  };

  return (
    <Modal transparent visible animationType='none' onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1 }}
        accessibilityLabel={t("dismiss")}
        onPress={onClose}
      >
        <View
          style={{
            position: "absolute",
            top,
            left,
            width: MENU_WIDTH,
            direction: language === "ar" ? "rtl" : "ltr",
            padding: 4,
            gap: 2,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.containerLowest,
            ...elevation.lifted(isDark),
          }}
        >
          <Pressable
            accessibilityRole='button'
            onPress={() => {
              onClose();
              onTransferHost(userId);
            }}
            style={({ pressed }) => ({
              ...item,
              backgroundColor: pressed ? colors.container : "transparent",
            })}
          >
            <Icon name='workspace-premium' size={18} tone='primary' />
            <AppText variant='labelMd' numberOfLines={1} style={{ flexShrink: 1 }}>
              {t("setAsHost")}
            </AppText>
          </Pressable>

          <Pressable
            accessibilityRole='button'
            onPress={() => {
              onClose();
              onKick(userId);
            }}
            style={({ pressed }) => ({
              ...item,
              backgroundColor: pressed ? colors.errorContainer : "transparent",
            })}
          >
            <Icon name='person-remove' size={18} tone='error' />
            <AppText variant='labelMd' tone='error' numberOfLines={1} style={{ flexShrink: 1 }}>
              {t("removePlayer")}
            </AppText>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}

// The ready state as the design draws it: a small pill on the row. On the
// player's own row it is also the switch.
function StatePill({
  ready,
  label,
  onPress,
  disabled,
}: {
  ready: boolean;
  label: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();

  const body = (
    <AppText
      variant='labelMd'
      numberOfLines={1}
      style={{ color: ready ? colors.onSuccessContainer : colors.onWarningContainer }}
    >
      {label}
    </AppText>
  );

  const pill = {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: ready ? colors.successContainer : colors.warningContainer,
    opacity: disabled ? 0.7 : 1,
  } as const;

  if (!onPress) return <View style={pill}>{body}</View>;

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={pill}
    >
      {body}
    </Pressable>
  );
}

function HostSettings({
  endMode,
  durationSeconds,
  roundsPerMatch,
  categoryIds,
  customCategories,
  gameLanguage,
  saving,
  locked = false,
  onChangeLanguage,
  onChangeEndMode,
  onChangeDuration,
  onChangeRounds,
  onToggleCategory,
  onAddCustomCategory,
  onRemoveCustomCategory,
}: {
  endMode: RoundEndMode;
  durationSeconds: number;
  roundsPerMatch: number;
  categoryIds: string[];
  customCategories: RoomCategory[];
  gameLanguage: BusLanguage;
  saving: boolean;
  // A player who is not the host reads the host's rules on the same cards, with
  // the same labels and the same values. Locked draws every control, marks the
  // host's pick as chosen, and makes it inert: no handler is called and nothing
  // here writes to the room.
  locked?: boolean;
  onChangeLanguage?: (language: BusLanguage) => void;
  onChangeEndMode?: (mode: RoundEndMode) => void;
  onChangeDuration?: (seconds: number) => void;
  onChangeRounds?: (rounds: number) => void;
  onToggleCategory?: (id: string) => void;
  onAddCustomCategory?: (label: string) => void;
  onRemoveCustomCategory?: (id: string) => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const [newCategory, setNewCategory] = useState("");
  // Nothing on these cards is the guest's to change; it is the host's rules, read.
  const inert = saving || locked;

  const handleAdd = () => {
    if (newCategory.trim().length === 0) return;

    onAddCustomCategory?.(newCategory);
    setNewCategory("");
  };

  // Nothing is timing the round when the bus ends it, so its length is not a
  // setting the room has in that mode.
  const showDuration = endMode !== "bus";

  return (
    <View style={{ gap: spacing.lg }}>
      {locked ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
          <Icon name='lock' size={16} tone='muted' />
          <AppText variant='labelMd' tone='muted'>
            {t("hostSettingsHint")}
          </AppText>
        </View>
      ) : null}
      <Card style={{ gap: spacing.md, borderRadius: radius.xl }}>
        <View style={{ gap: 2 }}>
          <AppText variant='titleLg' numberOfLines={2}>
            {t("gameLanguage")}
          </AppText>
          <AppText variant='labelMd' tone='muted'>
            {t("gameLanguageHint")}
          </AppText>
        </View>

        <Segmented
          value={gameLanguage}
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
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: spacing.sm,
          }}
        >
          <View style={{ gap: 2, flexShrink: 1 }}>
            <AppText variant='titleLg' numberOfLines={2}>
              {t("roundEndMode")}
            </AppText>
            {isDesktop ? (
              <AppText variant='labelMd' tone='muted'>
                {t("roundEndHint")}
              </AppText>
            ) : null}
          </View>

          <View
            style={{
              paddingHorizontal: isDesktop ? 12 : 0,
              paddingVertical: isDesktop ? 4 : 0,
              borderRadius: radius.full,
              backgroundColor: isDesktop ? colors.container : "transparent",
              flexShrink: 0,
            }}
          >
            <AppText variant='labelMd' numberOfLines={1} style={{ color: colors.accentText }}>
              {t("hostControls")}
            </AppText>
          </View>
        </View>

        <Segmented
          value={endMode}
          disabled={inert}
          row={isDesktop}
          onChange={onChangeEndMode}
          options={[
            {
              value: "timer",
              label: t("endByTimer"),
              icon: "timer",
              hint: isDesktop ? t("endByTimerHint") : undefined,
            },
            {
              value: "bus",
              label: t("endByBus"),
              icon: "directions-bus",
              hint: isDesktop ? t("endByBusHint") : undefined,
            },
            {
              value: "both",
              label: t("endByBoth"),
              icon: "all-inclusive",
              hint: isDesktop ? t("endByBothHint") : undefined,
            },
          ]}
        />
      </Card>

      <View style={{ flexDirection: "row", alignItems: "stretch", gap: spacing.sm }}>
        {showDuration ? (
          <SettingStepper
            label={t("roundDuration")}
            hint={isDesktop ? t("roundDurationHint") : undefined}
            value={durationSeconds}
            onChange={(next) => onChangeDuration?.(next)}
            min={15}
            max={300}
            step={15}
            disabled={inert}
          />
        ) : null}

        <SettingStepper
          label={t("roundsCount")}
          hint={isDesktop ? t("roundsHint") : undefined}
          value={roundsPerMatch}
          onChange={(next) => onChangeRounds?.(next)}
          min={1}
          max={10}
          step={1}
          disabled={inert}
        />
      </View>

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
            <AppText variant='titleLg' numberOfLines={2}>
              {t("categoriesTitle")}
            </AppText>
            {isDesktop ? (
              <AppText variant='labelMd' tone='muted'>
                {t("categoriesHint")}
              </AppText>
            ) : null}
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
            <AppText variant='labelMd' numberOfLines={1} style={{ color: colors.accentText }}>
              {t("categoriesSelectedCount", { count: categoryIds.length })}
            </AppText>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {BUS_CATEGORIES.map((category) => {
            const selected = categoryIds.includes(category.id);

            return (
              <Chip
                key={category.id}
                label={builtInLabel(category, gameLanguage)}
                selected={selected}
                icon={selected ? "check" : "add"}
                disabled={inert}
                onPress={() => onToggleCategory?.(category.id)}
              />
            );
          })}

          {customCategories.map((category) => (
            <CustomCategoryChip
              key={category.id}
              label={category.label}
              disabled={inert}
              onRemove={locked ? undefined : () => onRemoveCustomCategory?.(category.id)}
            />
          ))}
        </View>

        {/* Typing a new category is the host's alone: a guest has nothing to
            type it into. */}
        {locked ? null : (
          <AddCategoryRow
            value={newCategory}
            placeholder={t("newCategoryPlaceholder")}
            addLabel={t("addCategory")}
            disabled={saving}
            onChange={setNewCategory}
            onAdd={handleAdd}
          />
        )}
      </Card>
    </View>
  );
}

function PlayerSettings({
  endMode,
  durationSeconds,
  roundsPerMatch,
  categoryIds,
  customCategories,
  gameLanguage,
}: {
  endMode: RoundEndMode;
  durationSeconds: number;
  roundsPerMatch: number;
  categoryIds: string[];
  customCategories: RoomCategory[];
  gameLanguage: BusLanguage;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  return (
    <Section title={t("hostSettings")}>
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
          <Icon name='lock' size={16} tone='muted' />
          <AppText variant='labelMd' tone='muted'>
            {t("roundEndMode")}
          </AppText>
        </View>
        <AppText variant='titleMd'>
          {endMode === "timer" ? t("endByTimer") : endMode === "bus" ? t("endByBus") : t("endByBoth")}
        </AppText>

        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {endMode === "bus" ? null : (
            <SettingValue label={t("roundDuration")} value={`${durationSeconds} ${t("secondsShort")}`} />
          )}
          <SettingValue label={t("roundsCount")} value={String(roundsPerMatch)} />
          <SettingValue
            label={t("gameLanguage")}
            value={gameLanguage === "en" ? t("gameLanguageEnglish") : t("gameLanguageArabic")}
          />
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {BUS_CATEGORIES.filter((category) => categoryIds.includes(category.id)).map((category) => (
            <Chip key={category.id} label={builtInLabel(category, gameLanguage)} selected icon='check' />
          ))}

          {customCategories
            .filter((category) => categoryIds.includes(category.id))
            .map((category) => (
              <CustomCategoryChip key={category.id} label={category.label} />
            ))}
        </View>

        <AppText variant='labelSm' tone='muted' style={{ color: colors.onSurfaceVariant }}>
          {t("categoriesLockedHint")}
        </AppText>
      </Card>
    </Section>
  );
}

// One of the two number cards under the round-end choice: the label, then the
// value between a minus and a plus. On the web the label sits at the start of
// the card with the stepper at its end; on the phone they stack.
function SettingStepper({
  label,
  hint,
  value,
  onChange,
  min,
  max,
  step,
  disabled,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  const move = (direction: -1 | 1) => {
    const next = Math.min(max, Math.max(min, value + direction * step));

    if (next !== value) onChange(next);
  };

  const control = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <StepButton
        icon='remove'
        label={t("decrease")}
        onPress={() => move(-1)}
        disabled={disabled || value <= min}
      />
      <AppText variant='headlineLg' align='center'>
        {value}
      </AppText>
      <StepButton
        icon='add'
        label={t("increase")}
        onPress={() => move(1)}
        disabled={disabled || value >= max}
      />
    </View>
  );

  return (
    <Card
      style={{
        flex: 1,
        gap: spacing.sm,
        borderRadius: radius.xl,
        ...(isDesktop
          ? { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }
          : null),
      }}
    >
      <View style={{ gap: 2, flexShrink: 1 }}>
        <AppText variant='labelMd' numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant='labelSm' numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>
            {hint}
          </AppText>
        ) : null}
      </View>

      <View style={isDesktop ? { width: 150 } : undefined}>{control}</View>
    </Card>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: "add" | "remove";
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 36,
        height: 36,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: colors.containerLow,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

// The player sees the host's numbers without the buttons.
function SettingValue({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ flex: 1, gap: spacing.xs }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
        <Icon name='lock' size={14} tone='muted' />
        <AppText variant='labelSm' tone='muted' numberOfLines={1}>
          {label}
        </AppText>
      </View>
      <AppText variant='headlineMd' align='center'>
        {value}
      </AppText>
    </Card>
  );
}
