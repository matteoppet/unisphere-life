import React, { useMemo, useRef, useState } from "react";
import { Check, Copy, Lock, Plus, Search, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { Avatar, AvatarGroup, Button, ProgressBar } from "@heroui/react";
import { PageHeader } from "@/components/21st/page-header";
import type { Friend, FriendRequestItem, StudyGroup } from "@/types/academic";
import { formatDuration } from "@/lib/dateUtils";

interface SquadPageProps {
  socialDiscoveryEnabled: boolean;
  onEnableSocialDiscovery: () => Promise<{ ok: boolean; error?: string }>;
  friends: Friend[];
  friendRequests: FriendRequestItem[];
  studyGroups: StudyGroup[];
  onOpenCreateGroup: () => void;
  onJoinGroupByCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onLeaveGroup: (group: StudyGroup) => Promise<void> | void;
  onPostCheckIn: (groupId: string, text: string, durationMinutes: number) => Promise<void>;
  onSendFriendRequest: (email: string) => Promise<{ ok: boolean; status?: string; error?: string }>;
  onAcceptFriendRequest: (friendshipId: string) => Promise<void>;
  onRemoveFriendship: (friendshipId: string, friendName?: string) => Promise<void> | void;
}

type SquadSubTab = "groups" | "friends";

function readInitialSquadTab(): SquadSubTab {
  try {
    const raw = new URLSearchParams(window.location.search).get("tab");
    if (raw === "friends" || raw === "groups") return raw;
  } catch {
    // Ignore
  }
  return "groups";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function SquadPage({
  socialDiscoveryEnabled,
  onEnableSocialDiscovery,
  friends,
  friendRequests,
  studyGroups,
  onOpenCreateGroup,
  onJoinGroupByCode,
  onLeaveGroup,
  onPostCheckIn,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
}: SquadPageProps) {
  const [enablingSocial, setEnablingSocial] = useState(false);
  const [enableError, setEnableError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<SquadSubTab>(readInitialSquadTab);
  const subTabListRef = useRef<HTMLDivElement | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    () => studyGroups[0]?.id ?? ""
  );
  const [joinCode, setJoinCode] = useState("");
  const [joiningGroup, setJoiningGroup] = useState(false);
  const [groupNotice, setGroupNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [checkInText, setCheckInText] = useState("");
  const [checkInMinutes, setCheckInMinutes] = useState(45);
  const [postingCheckIn, setPostingCheckIn] = useState(false);

  const [friendQuery, setFriendQuery] = useState("");
  const [friendEmailInput, setFriendEmailInput] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);
  const [busyFriendshipId, setBusyFriendshipId] = useState<string | null>(null);
  const [friendNotice, setFriendNotice] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  const updateSubTab = (next: SquadSubTab) => {
    setSubTab(next);
    try {
      const url = new URL(window.location.href);
      if (next === "groups") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch {
      // Ignore
    }
  };

  const handleSubTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const order: SquadSubTab[] = ["groups", "friends"];
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      nextIdx = idx === 0 ? 1 : 0;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = 1;
    }
    if (nextIdx < 0) return;
    e.preventDefault();
    updateSubTab(order[nextIdx]);
    const tabs = subTabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[nextIdx]?.focus();
  };

  const activeGroup = useMemo(
    () =>
      studyGroups.find((g) => g.id === selectedGroupId) ??
      studyGroups[0] ??
      null,
    [studyGroups, selectedGroupId]
  );

  const incomingRequests = useMemo(
    () => friendRequests.filter((r) => r.direction === "incoming"),
    [friendRequests]
  );
  const outgoingRequests = useMemo(
    () => friendRequests.filter((r) => r.direction === "outgoing"),
    [friendRequests]
  );

  const filteredFriends = useMemo(() => {
    const q = friendQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.handle.toLowerCase().includes(q) ||
        f.major.toLowerCase().includes(q)
    );
  }, [friends, friendQuery]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joiningGroup) return;
    setGroupNotice(null);
    setJoiningGroup(true);
    try {
      const res = await onJoinGroupByCode(joinCode);
      if (!res.ok) {
        setGroupNotice(res.error || "Could not join group.");
      } else {
        setJoinCode("");
        setGroupNotice("Joined study group.");
      }
    } catch {
      setGroupNotice("Could not join group. Check your connection and try again.");
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !checkInText.trim() || postingCheckIn) return;
    setGroupNotice(null);
    setPostingCheckIn(true);
    try {
      await onPostCheckIn(activeGroup.id, checkInText.trim(), checkInMinutes);
      setCheckInText("");
    } catch {
      setGroupNotice("Could not post check-in. Check your connection and try again.");
    } finally {
      setPostingCheckIn(false);
    }
  };

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRequest) return;
    setFriendNotice(null);
    const clean = friendEmailInput.trim();
    if (!clean) return;
    setSendingRequest(true);
    try {
      const res = await onSendFriendRequest(clean);
      if (!res.ok) {
        setFriendNotice({
          kind: "error",
          text: res.error || "Could not send friend request.",
        });
      } else {
        setFriendEmailInput("");
        setFriendNotice({
          kind: "info",
          text:
            res.status === "accepted"
              ? "Friend request accepted."
              : res.status === "already_friends"
                ? "You are already friends."
                : "Friend request sent.",
        });
      }
    } catch {
      setFriendNotice({
        kind: "error",
        text: "Could not send friend request. Check your connection and try again.",
      });
    } finally {
      setSendingRequest(false);
    }
  };

  const handleAcceptRequest = async (friendshipId: string) => {
    if (busyFriendshipId) return;
    setFriendNotice(null);
    setBusyFriendshipId(friendshipId);
    try {
      await onAcceptFriendRequest(friendshipId);
    } catch {
      setFriendNotice({
        kind: "error",
        text: "Could not accept friend request. Try again.",
      });
    } finally {
      setBusyFriendshipId(null);
    }
  };

  const handleDeclineRequest = async (friendshipId: string) => {
    if (busyFriendshipId) return;
    setFriendNotice(null);
    setBusyFriendshipId(friendshipId);
    try {
      await onRemoveFriendship(friendshipId);
    } catch {
      setFriendNotice({
        kind: "error",
        text: "Could not decline friend request. Try again.",
      });
    } finally {
      setBusyFriendshipId(null);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!socialDiscoveryEnabled) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold text-[var(--color-ink)]">
            Squad
          </h1>
        </div>

        <section className="gh-panel mx-auto w-full max-w-2xl overflow-hidden">
          <div className="gh-panel-header flex items-center gap-2.5">
            <Shield className="h-4 w-4 text-[var(--color-link)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--color-ink)]">
              Squads &amp; Friends are private and disabled by default
            </h2>
          </div>

          <div className="flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 text-xs leading-relaxed text-[var(--color-ink-2)]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--color-ink)]">
                  Your account is currently 100% invisible.
                </p>
                <p className="mt-1 text-[var(--color-muted)]">
                  No friend lookup entry or public friend profile exists for your account. Other users cannot find you by email or see any of your activity.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-3.5">
                <div className="flex items-center gap-2 font-semibold text-[var(--color-ink)]">
                  <UserPlus className="h-3.5 w-3.5 text-[var(--color-link)]" aria-hidden="true" />
                  <span>What gets shared if enabled</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--color-muted)]">
                  Allows classmates who already know your exact email address to send a friend request, and lets accepted friends or joined squadmates see your display name, weekly study hours, and grade-free course list.
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-3.5">
                <div className="flex items-center gap-2 font-semibold text-[var(--color-ink)]">
                  <Users className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
                  <span>What stays strictly private</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--color-muted)]">
                  Your grades, exam scores, notes, calendars, Google/Moodle feeds, and email are never shared. You can turn this off anytime in Settings → Data &amp; Privacy to delete your lookup profile immediately.
                </p>
              </div>
            </div>

            {enableError && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3.5 py-2 text-xs text-[var(--color-danger)]"
              >
                {enableError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-rule)] pt-4">
              <Button
                type="button"
                variant="primary"
                size="sm"
                isDisabled={enablingSocial}
                onPress={async () => {
                  setEnableError(null);
                  setEnablingSocial(true);
                  try {
                    const res = await onEnableSocialDiscovery();
                    if (!res.ok) {
                      setEnableError(
                        res.error || "Could not enable Squads & Friends."
                      );
                    }
                  } finally {
                    setEnablingSocial(false);
                  }
                }}
              >
                <span>
                  {enablingSocial
                    ? "Enabling Squads & Friends…"
                    : "Enable Squads & Friends"}
                </span>
              </Button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Squad"
        description="Optional invite-only study groups and friends. Strictly isolated from your solo workspace."
        actions={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onPress={onOpenCreateGroup}
            className="gap-1.5 rounded-[var(--radius-md)] text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New study group</span>
          </Button>
        }
      />

      {/* Sub-tabs */}
      <div
        ref={subTabListRef}
        role="tablist"
        aria-label="Squad sections"
        className="flex items-center gap-4 border-b border-[var(--color-rule)]"
      >
        <button
          type="button"
          role="tab"
          tabIndex={subTab === "groups" ? 0 : -1}
          aria-selected={subTab === "groups"}
          onClick={() => updateSubTab("groups")}
          onKeyDown={(e) => handleSubTabKeyDown(e, 0)}
          className={`flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium ${
            subTab === "groups"
              ? "border-[var(--color-accent)] text-[var(--color-ink)]"
              : "border-transparent text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Study groups</span>
          <span className="font-mono-tabular rounded-full bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px]">
            {studyGroups.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          tabIndex={subTab === "friends" ? 0 : -1}
          aria-selected={subTab === "friends"}
          onClick={() => updateSubTab("friends")}
          onKeyDown={(e) => handleSubTabKeyDown(e, 1)}
          className={`flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium ${
            subTab === "friends"
              ? "border-[var(--color-accent)] text-[var(--color-ink)]"
              : "border-transparent text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
          }`}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Friends</span>
          <span className="font-mono-tabular rounded-full bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px]">
            {friends.length + incomingRequests.length}
          </span>
        </button>
      </div>

      {/* STUDY GROUPS */}
      {subTab === "groups" && (
        <div className="flex flex-col gap-5">
          <form
            onSubmit={handleJoinSubmit}
            className="gh-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="join-group-code"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Join by invite code
              </label>
              <input
                id="join-group-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="e.g. UNI-4K9A"
                className="gh-input font-mono-tabular w-44"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                isDisabled={joiningGroup}
                className="h-[34px] px-3 text-xs"
              >
                {joiningGroup ? "Joining…" : "Join group"}
              </Button>
            </div>
            {groupNotice && (
              <span role="status" className="text-xs text-[var(--color-ink-2)]">
                {groupNotice}
              </span>
            )}
          </form>

          {studyGroups.length === 0 ? (
            <div className="gh-panel flex flex-col items-start gap-3 p-6">
              <p className="text-sm font-medium text-[var(--color-ink)]">
                No study groups yet.
              </p>
              <Button variant="secondary" size="sm" onPress={onOpenCreateGroup}>
                Create study group
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              <aside className="gh-panel overflow-hidden">
                <div className="gh-panel-header flex items-center justify-between text-xs font-medium text-[var(--color-ink-2)]">
                  <span>Your groups</span>
                  <span className="font-mono-tabular text-[var(--color-muted)]">
                    {studyGroups.length} joined
                  </span>
                </div>
                <div className="divide-y divide-[var(--color-rule)]">
                  {studyGroups.map((group) => {
                    const isSelected = activeGroup?.id === group.id;
                    const safeGoal = Math.max(1, group.weeklyGoalHours || 1);
                    const pct = Math.min(
                      100,
                      Math.round((group.loggedHoursThisWeek / safeGoal) * 100)
                    );
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => setSelectedGroupId(group.id)}
                        className={`flex w-full flex-col gap-1.5 whitespace-nowrap px-4 py-3 text-left transition-colors duration-[var(--dur-micro)] ${
                          isSelected
                            ? "bg-[var(--color-accent-soft)]"
                            : "hover:bg-[var(--color-paper-2)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                            {group.code || group.courseCode}
                          </span>
                        </div>
                        <div className="w-full truncate text-sm font-semibold text-[var(--color-ink)]">
                          {group.name}
                        </div>
                        <div className="flex w-full items-center justify-between text-xs text-[var(--color-muted)]">
                          <span className="font-mono-tabular">
                            {group.members?.length ?? group.memberIds.length} members
                          </span>
                          <span className="font-mono-tabular">
                            {pct}% weekly goal
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {activeGroup && (
                <div className="flex min-w-0 flex-col gap-5">
                  <section className="gh-panel p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeGroup.code && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyInviteCode(activeGroup.code || "")
                              }
                              className="font-mono-tabular inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                              title="Copy invite code"
                            >
                              <span>Code: {activeGroup.code}</span>
                              {copiedCode ? (
                                <Check className="h-3 w-3 text-[var(--color-success)]" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                          )}
                          <h2 className="text-lg font-semibold text-[var(--color-ink)]">
                            {activeGroup.name}
                          </h2>
                        </div>
                        <p className="mt-1.5 text-sm text-[var(--color-muted)]">
                          {activeGroup.description}
                        </p>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onPress={() => void onLeaveGroup(activeGroup)}
                        className="h-[34px] px-3 text-xs font-medium text-[var(--color-danger)]"
                      >
                        Leave group
                      </Button>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[var(--color-rule)] pt-4 sm:grid-cols-2">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--color-ink-2)]">
                            Group weekly study goal
                          </span>
                          <span className="font-mono-tabular font-semibold text-[var(--color-ink)]">
                            {formatDuration(
                              activeGroup.loggedMinutesThisWeek ??
                                Math.round(activeGroup.loggedHoursThisWeek * 60)
                            )}{" "}
                            / {formatDuration(Math.round(activeGroup.weeklyGoalHours * 60))}
                          </span>
                        </div>
                        <ProgressBar
                          aria-label="Group weekly goal"
                          value={Math.min(
                            100,
                            Math.round(
                              (activeGroup.loggedHoursThisWeek /
                                Math.max(1, activeGroup.weeklyGoalHours || 1)) *
                                100
                            )
                          )}
                          size="sm"
                        >
                          <ProgressBar.Track className="h-2 rounded-full bg-[var(--color-paper-3)]">
                            <ProgressBar.Fill className="rounded-full bg-[var(--color-success)]" />
                          </ProgressBar.Track>
                        </ProgressBar>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="text-xs text-[var(--color-muted)]">
                          Active roster
                        </span>
                        <AvatarGroup size="sm" max={5}>
                          {(activeGroup.members ?? []).map((m) => (
                            <Avatar
                              key={m.uid}
                              size="sm"
                              className="border border-[var(--color-surface)]"
                            >
                              <Avatar.Fallback className="bg-[var(--color-paper-3)] text-xs font-medium text-[var(--color-ink)]">
                                {getInitials(m.name)}
                              </Avatar.Fallback>
                            </Avatar>
                          ))}
                        </AvatarGroup>
                      </div>
                    </div>
                  </section>

                  <form
                    onSubmit={handleCheckInSubmit}
                    className="gh-panel flex flex-wrap items-center gap-2.5 px-4 py-3"
                  >
                    <input
                      type="text"
                      aria-label="Post a study check-in"
                      value={checkInText}
                      onChange={(e) => setCheckInText(e.target.value)}
                      placeholder="Share a completed study milestone with this group…"
                      className="gh-input min-w-[200px] flex-1"
                    />
                    <select
                      aria-label="Check-in duration"
                      value={checkInMinutes}
                      onChange={(e) => setCheckInMinutes(Number(e.target.value))}
                      className="gh-select font-mono-tabular text-xs"
                    >
                      <option value={25}>25m</option>
                      <option value={45}>45m</option>
                      <option value={60}>60m</option>
                      <option value={90}>90m</option>
                    </select>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      isDisabled={postingCheckIn || !checkInText.trim()}
                      className="h-[34px] px-3 text-xs"
                    >
                      {postingCheckIn ? "Posting…" : "Post check-in"}
                    </Button>
                  </form>

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <section className="gh-panel overflow-hidden">
                      <div className="gh-panel-header text-xs font-semibold text-[var(--color-ink)]">
                        Group members
                      </div>
                      <div className="divide-y divide-[var(--color-rule)]">
                        {(activeGroup.members ?? []).length === 0 ? (
                          <div className="p-4 text-xs text-[var(--color-muted)]">
                            Share your invite code above so classmates can join.
                          </div>
                        ) : (
                          (activeGroup.members ?? []).map((m) => (
                            <div
                              key={m.uid}
                              className="flex items-center justify-between gap-3 px-4 py-3"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Avatar size="sm">
                                  <Avatar.Fallback className="bg-[var(--color-paper-2)] text-xs font-medium text-[var(--color-ink)]">
                                    {getInitials(m.name)}
                                  </Avatar.Fallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-medium text-[var(--color-ink)]">
                                    {m.name}
                                  </div>
                                  <div className="truncate text-xs text-[var(--color-muted)]">
                                    {m.currentActivity || m.status}
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono-tabular shrink-0 text-xs text-[var(--color-ink-2)]">
                                {formatDuration(
                                  m.weeklyMinutes ?? Math.round(m.weeklyHours * 60)
                                )}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </section>

                    <section className="gh-panel overflow-hidden">
                      <div className="gh-panel-header text-xs font-semibold text-[var(--color-ink)]">
                        Recent group activity
                      </div>
                      <div className="divide-y divide-[var(--color-rule)]">
                        {activeGroup.recentActivity.length === 0 ? (
                          <div className="p-4 text-xs text-[var(--color-muted)]">
                            No activity posted yet.
                          </div>
                        ) : (
                          activeGroup.recentActivity.map((act) => (
                            <div key={act.id} className="flex flex-col gap-0.5 px-4 py-3">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-[var(--color-ink)]">
                                  {act.memberName}
                                </span>
                                <span className="font-mono-tabular text-[var(--color-muted)]">
                                  {act.when}
                                </span>
                              </div>
                              <div className="text-xs text-[var(--color-ink-2)]">
                                {act.text}
                                {act.durationMinutes > 0 && (
                                  <span className="font-mono-tabular ml-1.5 text-[var(--color-muted)]">
                                    ({formatDuration(act.durationMinutes)})
                                  </span>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </section>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* FRIENDS */}
      {subTab === "friends" && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={friendQuery}
                onChange={(e) => setFriendQuery(e.target.value)}
                placeholder="Search friends by name or degree…"
                aria-label="Search friends"
                className="gh-input pl-8"
              />
            </div>

            <form
              onSubmit={handleAddFriendSubmit}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="email"
                aria-label="Friend UniSphere email"
                value={friendEmailInput}
                onChange={(e) => setFriendEmailInput(e.target.value)}
                placeholder="friend@university.edu"
                className="gh-input w-56"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                isDisabled={sendingRequest}
                className="h-[34px] px-3 text-xs"
              >
                {sendingRequest ? "Sending…" : "Send request"}
              </Button>
            </form>
          </div>

          {friendNotice && (
            <div
              role="status"
              className={`rounded-[var(--radius-md)] border px-3.5 py-2 text-xs ${
                friendNotice.kind === "error"
                  ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
              }`}
            >
              {friendNotice.text}
            </div>
          )}

          {incomingRequests.length > 0 && (
            <section className="gh-panel overflow-hidden">
              <div className="gh-panel-header text-xs font-semibold text-[var(--color-ink)]">
                Incoming friend requests ({incomingRequests.length})
              </div>
              <div className="divide-y divide-[var(--color-rule)]">
                {incomingRequests.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="text-sm font-medium text-[var(--color-ink)]">
                      {req.requesterName}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        isDisabled={busyFriendshipId === req.friendshipId}
                        onPress={() => void handleAcceptRequest(req.friendshipId)}
                        className="h-[30px] px-2.5 text-xs"
                      >
                        {busyFriendshipId === req.friendshipId ? "Accepting…" : "Accept"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        isDisabled={busyFriendshipId === req.friendshipId}
                        onPress={() => void handleDeclineRequest(req.friendshipId)}
                        className="h-[30px] px-2.5 text-xs"
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
                {filteredFriends.length}{" "}
                {filteredFriends.length === 1 ? "friend" : "friends"}
              </span>
              {outgoingRequests.length > 0 && (
                <span className="text-[var(--color-muted)]">
                  {outgoingRequests.length} pending sent
                </span>
              )}
            </div>

            {filteredFriends.length === 0 ? (
              <div className="p-6 text-sm text-[var(--color-muted)]">
                No friends connected yet. Enter a classmate's UniSphere email above to send a request.
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {filteredFriends.map((friend) => (
                  <div
                    key={friend.id}
                    className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar size="md">
                        <Avatar.Fallback className="bg-[var(--color-paper-2)] text-xs font-semibold text-[var(--color-ink)]">
                          {getInitials(friend.name)}
                        </Avatar.Fallback>
                      </Avatar>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--color-ink)]">
                            {friend.name}
                          </span>
                          <span
                            role="status"
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                              friend.status === "studying"
                                ? "bg-[var(--color-success-soft)] text-[var(--color-success)]"
                                : friend.status === "online"
                                  ? "bg-[var(--color-accent-soft)] text-[var(--color-link)]"
                                  : "bg-[var(--color-paper-2)] text-[var(--color-muted)]"
                            }`}
                          >
                            {friend.status}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                          <span>{friend.major}</span>
                          {friend.mutualCourses.length > 0 && (
                            <span className="font-mono-tabular">
                              Courses: {friend.mutualCourses.join(", ")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 pl-11 sm:pl-0">
                      <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                        {formatDuration(
                          friend.weeklyMinutes ??
                            Math.round(friend.weeklyHours * 60)
                        )}{" "}
                        this week
                      </span>
                      {friend.friendshipId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          isIconOnly
                          onPress={() =>
                            void onRemoveFriendship(friend.friendshipId!, friend.name)
                          }
                          aria-label={`Remove ${friend.name}`}
                          className="h-[30px] w-[30px] text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
