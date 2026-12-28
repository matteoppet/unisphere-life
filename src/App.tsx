import { useEffect, useRef, useState } from "react";
import { useAcademicStore } from "@/state/useAcademicStore";
import { TopNavShell, type UndoBannerState } from "@/components/layout/TopNavShell";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { ConfirmModal } from "@/components/modals/ConfirmModal";
import { LogSessionModal } from "@/components/modals/LogSessionModal";
import { CourseModal } from "@/components/modals/CourseModal";
import { ExamModal } from "@/components/modals/ExamModal";
import { SchoolLinkModal } from "@/components/modals/SchoolLinkModal";
import { StudyGroupModal } from "@/components/modals/StudyGroupModal";
import { FeedbackModal } from "@/components/modals/FeedbackModal";
import { CalendarConnectModal } from "@/components/modals/CalendarConnectModal";
import type { FeedbackKind } from "@/utils/feedbackLinks.js";
import {
  resolvePassedExamCoursePrompt,
  toggleSplitExamCompletion,
  toggleSplitExamPartCompletion,
  type PassedExamCoursePrompt,
} from "./utils/examEsoneri.js";
import { DashboardPage } from "@/pages/DashboardPage";
import { CoursesPage } from "@/pages/CoursesPage";
import { CourseWorkspacePage } from "@/pages/CourseWorkspacePage";
import { getActiveCourseSidebarItems } from "@/utils/courseSidebar.js";
import { resolveAccentColorByHue } from "@/lib/cardPalette";
import { StudyLogPage } from "@/pages/StudyLogPage";
import { ExamsPage } from "@/pages/ExamsPage";
import { SquadPage } from "@/pages/SquadPage";
import { SettingsPage } from "@/pages/SettingsPage";
import type {
  Course,
  CourseStatus,
  Exam,
  NavTab,
  StudyGroup,
  StudySession,
} from "@/types/academic";

type ConfirmDeleteTarget =
  | { kind: "course"; item: Course }
  | { kind: "exam"; item: Exam }
  | { kind: "group"; item: StudyGroup }
  | { kind: "friend"; friendshipId: string; name: string };

export function App({ initialTab }: { initialTab?: NavTab }) {
  const store = useAcademicStore(initialTab);
  const [commandOpen, setCommandOpen] = useState(false);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [logDefaultCourseId, setLogDefaultCourseId] = useState<string | undefined>();
  const [logDefaultDateIso, setLogDefaultDateIso] = useState<string | undefined>();

  const [confirmTarget, setConfirmTarget] = useState<ConfirmDeleteTarget | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [passedCoursePrompt, setPassedCoursePrompt] =
    useState<PassedExamCoursePrompt | null>(null);
  const [passedPromptBusy, setPassedPromptBusy] = useState(false);
  const [passedPromptError, setPassedPromptError] = useState<string | null>(null);

  const [undoBanner, setUndoBanner] = useState<UndoBannerState | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseFilterHint, setCourseFilterHint] = useState<{
    key: number;
    status: CourseStatus;
  } | null>(null);

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [feedbackKind, setFeedbackKind] = useState<FeedbackKind>("bug");

  if (store.authStatus === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--color-paper)] text-sm text-[var(--color-muted)]">
        Loading UniSphere workspace…
      </div>
    );
  }

  if (store.authStatus === "unauthenticated") {
    return null;
  }

  const showUndoBanner = (message: string, onUndo: () => void) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    const dismiss = () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      setUndoBanner(null);
    };
    setUndoBanner({
      message,
      onUndo: () => {
        onUndo();
        dismiss();
      },
      onDismiss: dismiss,
    });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoBanner(null);
      undoTimerRef.current = null;
    }, 6000);
  };

  const openLogModal = (courseId?: string, dateIso?: string) => {
    setEditingSession(null);
    setLogDefaultCourseId(courseId);
    setLogDefaultDateIso(dateIso);
    setLogModalOpen(true);
  };

  const openEditSession = (session: StudySession) => {
    setEditingSession(session);
    setLogDefaultCourseId(undefined);
    setLogDefaultDateIso(undefined);
    setLogModalOpen(true);
  };

  const handleDeleteSession = (session: StudySession) => {
    store.deleteSession(session.id);
    showUndoBanner(`Deleted study session "${session.topic}".`, () => {
      store.restoreSession(session);
    });
  };

  const handleDeleteSchoolLink = (id: string) => {
    const link = store.data.schoolLinks.find((l) => l.id === id);
    store.deleteSchoolLink(id);
    if (link) {
      showUndoBanner(`Removed link "${link.label}".`, () => {
        store.restoreSchoolLink(link);
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmTarget || confirmBusy) return;
    setConfirmError(null);
    setConfirmBusy(true);
    try {
      if (confirmTarget.kind === "course") {
        store.deleteCourse(confirmTarget.item.id);
      } else if (confirmTarget.kind === "exam") {
        store.deleteExam(confirmTarget.item.id);
      } else if (confirmTarget.kind === "group") {
        await store.toggleJoinGroup(confirmTarget.item.id);
      } else if (confirmTarget.kind === "friend") {
        await store.removeOrDeclineFriend(confirmTarget.friendshipId);
      }
      setConfirmTarget(null);
    } catch (err: unknown) {
      setConfirmError(
        err instanceof Error && err.message
          ? err.message
          : "Action failed. Check your connection and try again."
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const openAddCourse = () => {
    setEditingCourse(null);
    setCourseModalOpen(true);
  };

  const openEditCourse = (course: Course) => {
    setEditingCourse(course);
    setCourseModalOpen(true);
  };

  const openAddExam = () => {
    setEditingExam(null);
    setExamModalOpen(true);
  };

  const openEditExam = (exam: Exam) => {
    setEditingExam(exam);
    setExamModalOpen(true);
  };

  const maybePromptForPassedExam = (prevExam: Exam | null, nextExam: Exam) => {
    const prompt = resolvePassedExamCoursePrompt({
      prevExam,
      nextExam,
      courses: store.data.courses,
      gradingSystem: store.gradingSystem,
    });
    if (prompt) {
      setPassedPromptError(null);
      setPassedCoursePrompt(prompt);
    }
  };

  const handleToggleExamCompleteWithPrompt = (id: string) => {
    const prevExam = store.data.exams.find((e) => e.id === id) ?? null;
    store.toggleExamComplete(id);
    if (prevExam) {
      maybePromptForPassedExam(prevExam, toggleSplitExamCompletion(prevExam));
    }
  };

  const handleToggleExamPartCompleteWithPrompt = (
    id: string,
    partIndex: 0 | 1
  ) => {
    const prevExam = store.data.exams.find((e) => e.id === id) ?? null;
    store.toggleExamPartComplete(id, partIndex);
    if (prevExam) {
      maybePromptForPassedExam(
        prevExam,
        toggleSplitExamPartCompletion(prevExam, partIndex)
      );
    }
  };

  const handleConfirmPassedCourseCleanup = async () => {
    if (!passedCoursePrompt || passedPromptBusy) return;
    setPassedPromptError(null);
    setPassedPromptBusy(true);
    try {
      const res = await store.completeCourseAndRemoveLectures(
        passedCoursePrompt.course.id
      );
      if (res.googleNeedsReconnect) {
        setPassedPromptError(
          "Marked course completed and removed lectures locally, but Google Calendar needs reconnection in Settings → Integrations to delete them from Google."
        );
        return;
      }
      setPassedCoursePrompt(null);
    } catch (err: unknown) {
      setPassedPromptError(
        err instanceof Error && err.message
          ? err.message
          : "Could not update course calendar events. Please try again."
      );
    } finally {
      setPassedPromptBusy(false);
    }
  };

  const openFeedbackModal = (kind: FeedbackKind = "bug") => {
    setFeedbackKind(kind);
    setFeedbackModalOpen(true);
  };

  const selectedCourse = store.activeCourseId
    ? store.data.courses.find((c) => c.id === store.activeCourseId) ?? null
    : null;
  const selectedCourseColor = selectedCourse
    ? (getActiveCourseSidebarItems(store.data.courses).find(
        (item) => item.course.id === selectedCourse.id
      )?.color ?? resolveAccentColorByHue(selectedCourse.colorHue))
    : "#eab308";
  const activeCoursesCount = store.data.courses.filter(
    (c) => c.status === "active"
  ).length;
  const upcomingExamsCount = store.data.exams.filter(
    (e) => !e.completed
  ).length;
  const joinedGroupsCount = store.data.studyGroups.length;
  const weekStartsOn: 0 | 1 = store.preferences.startOfWeek === "sun" ? 0 : 1;

  return (
    <>
      <TopNavShell
        activeTab={store.activeTab}
        onSelectTab={(tab) => store.navigate(tab)}
        onOpenSettings={() => store.navigateToSettings()}
        onOpenLogSession={() => openLogModal()}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onOpenFeedback={openFeedbackModal}
        theme={store.theme}
        resolvedTheme={store.resolvedTheme}
        onToggleTheme={store.toggleTheme}
        onSignOut={() => void store.signOutUser()}
        userDisplayName={
          store.profileMeta.name || store.userInfo?.displayName || "Student"
        }
        userEmail={store.userInfo?.email ?? ""}
        studentId={store.profileMeta.studentId}
        degreeName={store.profileMeta.degreeName}
        syncStatus={store.syncStatus}
        syncError={store.syncError}
        onRetrySync={store.retrySync}
        undoBanner={undoBanner}
        counts={{
          courses: activeCoursesCount,
          upcomingExams: upcomingExamsCount,
          joinedGroups: joinedGroupsCount,
        }}
        courses={store.data.courses}
        selectedCourseId={selectedCourse?.id ?? null}
        onSelectCourse={store.navigateToCourse}
        onOpenAddCourse={openAddCourse}
      >
        {store.activeTab === "dashboard" && (
          <DashboardPage
            data={store.data}
            profileMeta={store.profileMeta}
            preferences={store.preferences}
            gradingSystem={store.gradingSystem}
            totalTargetCFU={store.totalTargetCFU}
            weeklyGoalHours={store.profileMeta.weeklyGoalHours}
            weekStartsOn={weekStartsOn}
            examUrgentDays={store.preferences.examUrgentDays}
            examWarnDays={store.preferences.examWarnDays}
            onNavigate={store.navigate}
            onOpenLogSession={openLogModal}
            onOpenAddLink={() => setLinkModalOpen(true)}
            onDeleteSchoolLink={handleDeleteSchoolLink}
            calendarIntegrations={store.calendarIntegrations}
            externalCalendarEvents={store.externalCalendarEvents}
            syncingCalendars={store.syncingCalendars}
            googleNeedsReconnect={store.googleNeedsReconnect}
            onSyncExternalCalendars={store.syncExternalCalendars}
            onReconnectGoogle={store.reconnectGoogleCalendar}
            onOpenCalendarConnect={() => setCalendarModalOpen(true)}
            onOpenSettingsIntegrations={() => store.navigateToSettings("integrations")}
            onOpenEditCourse={openEditCourse}
            onOpenCourseWorkspace={store.navigateToCourse}
          />
        )}

        {store.activeTab === "courses" &&
          (selectedCourse ? (
            <CourseWorkspacePage
              course={selectedCourse}
              folderColor={selectedCourseColor}
              sessions={store.data.sessions}
              exams={store.data.exams}
              gradingSystem={store.gradingSystem}
              weekStartsOn={weekStartsOn}
              calendarSynced={
                store.calendarIntegrations.googleConnected ||
                store.calendarIntegrations.appleFeedEnabled
              }
              onOpenEditCourse={openEditCourse}
              onOpenLogSession={(courseId) => openLogModal(courseId)}
              onOpenEditExam={openEditExam}
              onOpenAddExam={openAddExam}
              onUpdateCourseNotes={store.updateCourseNotes}
              onBackToCourses={() => store.navigate("courses")}
            />
          ) : (
            <CoursesPage
              courses={store.data.courses}
              sessions={store.data.sessions}
              weekStartsOn={weekStartsOn}
              statusFilterHint={courseFilterHint}
              onOpenAddCourse={openAddCourse}
              onOpenEditCourse={openEditCourse}
              onOpenLogSession={(courseId) => openLogModal(courseId)}
              onSetCourseStatus={store.setCourseStatus}
              onDeleteCourse={(course) => {
                setConfirmError(null);
                setConfirmTarget({ kind: "course", item: course });
              }}
              onOpenCourseWorkspace={store.navigateToCourse}
            />
          ))}

        {store.activeTab === "study" && (
          <StudyLogPage
            courses={store.data.courses}
            sessions={store.data.sessions}
            view={store.studyView}
            onChangeView={store.setStudyView}
            selectedDate={store.selectedStudyDate}
            onChangeSelectedDate={store.setSelectedStudyDate}
            weekStartsOn={weekStartsOn}
            onOpenLogSession={openLogModal}
            onOpenEditSession={openEditSession}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {store.activeTab === "exams" && (
          <ExamsPage
            exams={store.data.exams}
            courses={store.data.courses}
            gradingSystem={store.gradingSystem}
            isItalianSystem={store.isItalianSystem}
            totalTargetCFU={store.totalTargetCFU}
            examUrgentDays={store.preferences.examUrgentDays}
            examWarnDays={store.preferences.examWarnDays}
            onOpenAddExam={openAddExam}
            onOpenEditExam={openEditExam}
            onToggleComplete={handleToggleExamCompleteWithPrompt}
            onTogglePartComplete={handleToggleExamPartCompleteWithPrompt}
            onUpdatePrepStatus={store.updateExamPrepStatus}
            onDeleteExam={(exam) => {
              setConfirmError(null);
              setConfirmTarget({ kind: "exam", item: exam });
            }}
          />
        )}

        {store.activeTab === "squad" && (
          <SquadPage
            socialDiscoveryEnabled={store.preferences.socialDiscoveryEnabled}
            onEnableSocialDiscovery={() => store.setSocialDiscoveryEnabled(true)}
            friends={store.data.friends}
            friendRequests={store.data.friendRequests ?? []}
            studyGroups={store.data.studyGroups}
            onOpenCreateGroup={() => setGroupModalOpen(true)}
            onJoinGroupByCode={store.joinStudyGroupByCode}
            onLeaveGroup={(group) => {
              setConfirmError(null);
              setConfirmTarget({ kind: "group", item: group });
            }}
            onPostCheckIn={store.postGroupCheckIn}
            onSendFriendRequest={store.sendFriendRequestByEmail}
            onAcceptFriendRequest={store.acceptFriend}
            onRemoveFriendship={async (friendshipId, friendName) => {
              if (friendName) {
                setConfirmError(null);
                setConfirmTarget({
                  kind: "friend",
                  friendshipId,
                  name: friendName,
                });
                return;
              }
              await store.removeOrDeclineFriend(friendshipId);
            }}
          />
        )}

        {store.activeTab === "settings" && (
          <SettingsPage
            section={store.settingsSection}
            onSelectSection={store.setSettingsSection}
            uid={store.userInfo?.uid}
            data={store.data}
            profileMeta={store.profileMeta}
            preferences={store.preferences}
            gradingSystem={store.gradingSystem}
            calendarIntegrations={store.calendarIntegrations}
            googleNeedsReconnect={store.googleNeedsReconnect}
            hasPasswordProvider={store.hasPasswordProvider}
            oauthProvider={store.oauthProvider}
            onUpdateProfileMeta={store.updateProfileMeta}
            onUpdatePreferences={store.updatePreferences}
            onSetSocialDiscoveryEnabled={store.setSocialDiscoveryEnabled}
            onUpdateCalendarIntegrations={store.updateCalendarIntegrations}
            onImportMoodleCourses={store.importMoodleCourses}
            onSyncExternalCalendars={store.syncExternalCalendars}
            onImportWorkspaceBackup={store.importWorkspaceBackup}
            onChangeUserPassword={store.changeUserPassword}
            onSendPasswordReset={store.sendPasswordReset}
            onDeleteCurrentUserAccount={store.deleteCurrentUserAccount}
          />
        )}
      </TopNavShell>

      <CommandPalette
        isOpen={commandOpen}
        onOpenChange={setCommandOpen}
        data={store.data}
        onNavigate={store.navigate}
        onNavigateToSettings={store.navigateToSettings}
        onOpenFeedback={openFeedbackModal}
      />

      <LogSessionModal
        isOpen={logModalOpen}
        onOpenChange={setLogModalOpen}
        courses={store.data.courses}
        initialSession={editingSession}
        defaultCourseId={logDefaultCourseId}
        defaultDateIso={logDefaultDateIso}
        defaultDurationMinutes={store.preferences.defaultSessionMinutes}
        defaultSyncToCalendar={store.preferences.calendarSyncSessions}
        onSave={(session, existingId) => {
          if (existingId) {
            store.updateSession(existingId, session);
          } else {
            store.addSession(session);
          }
        }}
      />

      <ConfirmModal
        isOpen={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmError(null);
            setConfirmTarget(null);
          }
        }}
        title={
          confirmTarget?.kind === "course"
            ? `Delete ${confirmTarget.item.code}?`
            : confirmTarget?.kind === "exam"
              ? `Delete "${confirmTarget.item.title}"?`
              : confirmTarget?.kind === "group"
                ? `Leave "${confirmTarget.item.name}"?`
                : confirmTarget?.kind === "friend"
                  ? `Remove ${confirmTarget.name}?`
                  : "Confirm"
        }
        description={
          confirmTarget?.kind === "course"
            ? `This removes "${confirmTarget.item.name}" from your courses list. Existing study logs and exams remain intact.`
            : confirmTarget?.kind === "exam"
              ? "This permanently removes the exam and any recorded grades or split-exam scores."
              : confirmTarget?.kind === "group"
                ? "You will leave this study group and stop seeing its activity feed unless you rejoin with the invite code."
                : confirmTarget?.kind === "friend"
                  ? "This disconnects your friend link and hides your shared weekly study progress from each other."
                  : ""
        }
        confirmLabel={
          confirmTarget?.kind === "group"
            ? "Leave group"
            : confirmTarget?.kind === "friend"
              ? "Remove friend"
              : "Delete"
        }
        busy={confirmBusy}
        error={confirmError}
        onConfirm={handleConfirmDelete}
      />

      <CourseModal
        isOpen={courseModalOpen}
        onOpenChange={setCourseModalOpen}
        initialCourse={editingCourse}
        programLengthYears={store.programLengthYears}
        onSave={(course, existingId) => {
          if (existingId) {
            store.updateCourse(existingId, course);
          } else {
            store.addCourse(course);
            setCourseFilterHint({ key: Date.now(), status: course.status });
          }
        }}
      />

      <ExamModal
        isOpen={examModalOpen}
        onOpenChange={setExamModalOpen}
        courses={store.data.courses}
        existingExams={store.data.exams}
        totalTargetCFU={store.totalTargetCFU}
        initialExam={editingExam}
        isItalianSystem={store.isItalianSystem}
        gradingSystem={store.gradingSystem}
        defaultSyncToCalendar={store.preferences.calendarSyncExams}
        onSave={(exam, existingId) => {
          const prevExam = existingId
            ? store.data.exams.find((e) => e.id === existingId) ?? null
            : null;
          if (existingId) {
            store.updateExam(existingId, exam);
          } else {
            store.addExam(exam);
          }
          maybePromptForPassedExam(prevExam, {
            id: existingId ?? "__new__",
            ...exam,
          });
        }}
      />

      <ConfirmModal
        isOpen={passedCoursePrompt !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPassedPromptError(null);
            setPassedCoursePrompt(null);
          }
        }}
        tone="primary"
        title={
          passedCoursePrompt
            ? passedCoursePrompt.hasSyncedLectures
              ? `Exam passed — remove ${passedCoursePrompt.course.code} lectures?`
              : `Exam passed — mark ${passedCoursePrompt.course.code} as completed?`
            : "Exam passed"
        }
        description={(() => {
          if (!passedCoursePrompt) return "";
          const { course, hasSyncedLectures } = passedCoursePrompt;
          const calendarNames = [
            "UniSphere Calendar",
            ...(store.calendarIntegrations.googleConnected
              ? ["Google Calendar"]
              : []),
            ...(store.calendarIntegrations.appleFeedEnabled
              ? ["Apple Calendar feed"]
              : []),
          ];
          const formattedCalendars =
            calendarNames.length === 1
              ? calendarNames[0]
              : calendarNames.length === 2
                ? `${calendarNames[0]} and ${calendarNames[1]}`
                : `${calendarNames.slice(0, -1).join(", ")}, and ${
                    calendarNames[calendarNames.length - 1]
                  }`;
          if (hasSyncedLectures) {
            return `This will mark ${course.code} (${course.name}) as completed and remove its recurring lecture events from ${formattedCalendars}. Your study sessions and exam records stay intact for your yearly review.`;
          }
          return `This will mark ${course.code} (${course.name}) as completed while keeping all study sessions and exam records intact for your yearly review.`;
        })()}
        confirmLabel={
          passedCoursePrompt?.hasSyncedLectures
            ? "Remove lectures & mark passed"
            : "Mark course completed"
        }
        cancelLabel={
          passedPromptError
            ? "Close"
            : passedCoursePrompt?.hasSyncedLectures
              ? "Keep on calendar"
              : "Keep active"
        }
        busy={passedPromptBusy}
        error={passedPromptError}
        onConfirm={handleConfirmPassedCourseCleanup}
      />

      <SchoolLinkModal
        isOpen={linkModalOpen}
        onOpenChange={setLinkModalOpen}
        onSave={store.addSchoolLink}
      />

      <StudyGroupModal
        isOpen={groupModalOpen}
        onOpenChange={setGroupModalOpen}
        onCreate={(input) => store.createStudyGroup(input)}
      />

      <FeedbackModal
        isOpen={feedbackModalOpen}
        onOpenChange={setFeedbackModalOpen}
        initialKind={feedbackKind}
        activeTab={store.activeTab}
      />

      <CalendarConnectModal
        isOpen={calendarModalOpen}
        onOpenChange={setCalendarModalOpen}
        uid={store.userInfo?.uid}
        courses={store.data.courses}
        exams={store.data.exams}
        sessions={store.data.sessions}
        preferences={store.preferences}
        defaultCredits={store.gradingSystem.defaultCourseCredits}
        integrations={store.calendarIntegrations}
        googleNeedsReconnect={store.googleNeedsReconnect}
        onUpdatePreferences={store.updatePreferences}
        onUpdateIntegrations={store.updateCalendarIntegrations}
        onImportMoodleCourses={store.importMoodleCourses}
        onSyncNow={store.syncExternalCalendars}
        onOpenSettingsIntegrations={() => store.navigateToSettings("integrations")}
      />
    </>
  );
}

export default App;
