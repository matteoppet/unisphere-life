import React, { useEffect, useRef, useState } from "react";
import {
  createUserWithEmailAndPassword,
  GithubAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { ArrowLeft, Calendar, CheckSquare, ChevronDown, ChevronUp, Clock, Moon, Shield, Sun } from "lucide-react";
import { Button, Modal } from "@heroui/react";
import { CalendarIntegrationsHub } from "@/components/integrations/CalendarIntegrationsHub";
import { TurnstileCaptcha } from "@/components/auth/TurnstileCaptcha";
import { BrandColoredText } from "@/components/ui/BrandColoredText";
import { UniSphereLogoMark, UNISPHERE_QUOTE } from "@/components/ui/UniSphereLogo";
import { verifyCaptchaWithServer } from "@/lib/turnstileClient";
import {
  DEFAULT_CALENDAR_INTEGRATIONS,
  sanitizeCalendarIntegrations,
  toFirestoreCourses,
  writePrivateCalendarSecrets,
} from "@/lib/firestoreAdapter";
import { syncAppleFeedSnapshot } from "@/lib/appleCalendarService";
import { buildCoursesFromMoodleCandidates } from "@/lib/moodleService";
import { DEFAULT_PREFERENCES } from "@/utils/settingsPreferences.js";
import { GITHUB_ISSUES_URL, SUPPORT_EMAIL } from "@/utils/feedbackLinks.js";
import { auth as rawAuth, db as rawDb } from "../lib/firebase.js";
import type { Auth, User } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import {
  getOAuthProviderKey,
  isAcademicProfileComplete,
  isUserAuthVerified,
  loginRateLimiter,
  sanitizeEmailInput,
  sanitizeResourceUrl,
  sanitizeTextInput,
  stripUndefinedDeep,
  writeOnboardingUserDoc,
} from "../lib/authService.js";
import { syncFriendProfileAndLookup } from "../lib/squadService.js";
import {
  COUNTRY_PRESET_MAP,
  DEFAULT_COUNTRY_CODE,
  resolveGradingSystem,
  sanitizeCustomGrading,
} from "../utils/gradingSystems.js";
import { buildFriendProfilePayload } from "../utils/telemetry.js";
import {
  formatProgramLength,
  getDefaultProgramYears,
  parseProgramLengthYears,
} from "../utils/courseMetadata.js";
import { resolveEffectiveTheme } from "@/utils/settingsPreferences.js";
import { resolveIntroHomeHref } from "@/utils/introRouting.js";
import type {
  CalendarIntegrationsConfig,
  Course,
  EffectiveTheme,
  MoodleCourseCandidate,
  ThemePreference,
} from "@/types/academic";

const auth = rawAuth as Auth | null;
const db = rawDb as Firestore | null;
const resolveSystem = resolveGradingSystem as (code: string, custom?: unknown) => {
  degreeTypes: { value: string; label: string }[];
  defaultCourseCredits?: number;
};
const buildFriendPayload = buildFriendProfilePayload as (p: Record<string, unknown>) => Record<string, unknown>;
const syncFriendLookup = syncFriendProfileAndLookup as (p: Record<string, unknown>) => Promise<void>;

const THEME_KEY = "unisphere_theme";
const SESSION_EMAIL_KEY = "unisphere_workspace_session_email";

function isLocalhostOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (
      stored === "her" ||
      stored === "dark" ||
      stored === "light" ||
      stored === "system"
    ) {
      return stored;
    }
  } catch {
    // Ignore
  }
  return "system";
}

function readSystemPrefersDark(): boolean {
  try {
    return Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  } catch {
    return false;
  }
}

function readInitialMode(): "login" | "register" {
  const hash = window.location.hash.toLowerCase();
  if (hash.includes("register") || hash.includes("setup")) {
    return "register";
  }
  return "login";
}

function readOverviewHref(): string {
  try {
    return resolveIntroHomeHref(window.localStorage.getItem(SESSION_EMAIL_KEY) || "");
  } catch {
    return "/";
  }
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function AuthPage() {
  const [mode, setMode] = useState<"login" | "register">(readInitialMode);
  const [registerMethod, setRegisterMethod] = useState<"oauth" | "manual">("oauth");
  const [oauthBusy, setOauthBusy] = useState<"google" | "github" | null>(null);
  const [oauthSetupUser, setOauthSetupUser] = useState<User | null>(null);
  const [oauthSetupProvider, setOauthSetupProvider] = useState<"google" | "github" | null>(null);
  const [oauthExistingDoc, setOauthExistingDoc] = useState<Record<string, unknown> | null>(null);
  const [oauthSetupBusy, setOauthSetupBusy] = useState(false);
  const [oauthSetupStep, setOauthSetupStep] = useState<1 | 2>(1);
  const oauthInFlightRef = useRef(false);

  const [onboardingCourses, setOnboardingCourses] = useState<Course[]>([]);
  const [onboardingIntegrations, setOnboardingIntegrations] =
    useState<CalendarIntegrationsConfig>(() => ({
      ...DEFAULT_CALENDAR_INTEGRATIONS,
      externalFeeds: [],
      moodle: { ...DEFAULT_CALENDAR_INTEGRATIONS.moodle },
    }));
  const [onboardingMoodleToken, setOnboardingMoodleToken] = useState("");
  const [showManualIntegrations, setShowManualIntegrations] = useState(false);

  const [themePref, setThemePref] = useState<ThemePreference>(readThemePreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(readSystemPrefersDark);
  const effectiveTheme: EffectiveTheme = resolveEffectiveTheme(
    themePref,
    systemPrefersDark
  );
  const overviewHref = readOverviewHref();

  // Sign in state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [showResendLogin, setShowResendLogin] = useState(false);

  // Register state
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regCountry, setRegCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [regDegree, setRegDegree] = useState("");
  const [regInstitution, setRegInstitution] = useState("");
  const [regCredits, setRegCredits] = useState(
    COUNTRY_PRESET_MAP[DEFAULT_COUNTRY_CODE]?.defaultTargetCredits ?? 180
  );
  const [regProgramYears, setRegProgramYears] = useState<number>(() =>
    getDefaultProgramYears(DEFAULT_COUNTRY_CODE)
  );
  const [regPassword, setRegPassword] = useState("");
  const [regTerms, setRegTerms] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regCaptchaToken, setRegCaptchaToken] = useState<string | null>(null);
  const [regCaptchaResetKey, setRegCaptchaResetKey] = useState(0);

  // Custom grading state (when regCountry === "CUSTOM")
  const [customCountry, setCustomCountry] = useState("");
  const [customDirection, setCustomDirection] = useState<"asc" | "desc">("asc");
  const [customMin, setCustomMin] = useState(0);
  const [customMax, setCustomMax] = useState(100);
  const [customPassing, setCustomPassing] = useState(50);
  const [customCreditLabel, setCustomCreditLabel] = useState("Credits");
  const [customMidtermLabel, setCustomMidtermLabel] = useState("Midterm");
  const [customPercentage, setCustomPercentage] = useState(true);

  const [notice, setNotice] = useState<{
    kind: "error" | "info";
    text: string;
  } | null>(null);

  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState("");
  const [pendingVerifyPassword, setPendingVerifyPassword] = useState("");
  const [verifyModalNotice, setVerifyModalNotice] = useState("");

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetCaptchaToken, setResetCaptchaToken] = useState<string | null>(null);
  const [resetCaptchaResetKey, setResetCaptchaResetKey] = useState(0);
  const [resetModalNotice, setResetModalNotice] = useState<{
    kind: "error" | "info";
    text: string;
  } | null>(null);

  const resetRegCaptcha = () => {
    setRegCaptchaToken(null);
    setRegCaptchaResetKey((k) => k + 1);
  };

  const resetPasswordResetCaptcha = () => {
    setResetCaptchaToken(null);
    setResetCaptchaResetKey((k) => k + 1);
  };

  useEffect(() => {
    if (!isLocalhostOrigin()) return;
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash.toLowerCase();
    if (
      params.get("stay") !== "1" &&
      !hash.includes("register") &&
      !hash.includes("setup")
    ) {
      window.location.replace("/pages/dashboard.html");
    }
  }, []);

  useEffect(() => {
    const darkQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!darkQuery) return;
    const onDarkChange = (e: MediaQueryListEvent) =>
      setSystemPrefersDark(e.matches);
    if (typeof darkQuery.addEventListener === "function") {
      darkQuery.addEventListener("change", onDarkChange);
      return () => darkQuery.removeEventListener("change", onDarkChange);
    }
    darkQuery.addListener(onDarkChange);
    return () => darkQuery.removeListener(onDarkChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", effectiveTheme);
    root.classList.toggle("dark", effectiveTheme === "dark");
  }, [effectiveTheme]);

  const handleToggleTheme = () => {
    const next: ThemePreference = effectiveTheme === "dark" ? "light" : "dark";
    setThemePref(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const onHash = () => setMode(readInitialMode());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const enterOAuthSetup = (
    user: User,
    provider: "google" | "github",
    existingDoc?: Record<string, unknown> | null
  ) => {
    const rawCountry =
      typeof existingDoc?.country === "string"
        ? existingDoc.country.trim().toUpperCase()
        : "";
    const nextCountry =
      rawCountry && rawCountry in COUNTRY_PRESET_MAP
        ? rawCountry
        : DEFAULT_COUNTRY_CODE;
    const parsedYears = parseProgramLengthYears(existingDoc);
    const nextYears = parsedYears ?? getDefaultProgramYears(nextCountry);
    const nextCredits =
      Number(existingDoc?.totalTargetCFU) ||
      COUNTRY_PRESET_MAP[nextCountry]?.defaultTargetCredits ||
      180;

    setRegName(
      typeof existingDoc?.name === "string" && existingDoc.name.trim()
        ? existingDoc.name.trim()
        : user.displayName || ""
    );
    setRegCountry(nextCountry);
    setRegDegree(
      typeof existingDoc?.degreeName === "string" ? existingDoc.degreeName : ""
    );
    setRegInstitution(
      typeof existingDoc?.institution === "string" ? existingDoc.institution : ""
    );
    setRegProgramYears(nextYears);
    setRegCredits(nextCredits);
    setOauthSetupStep(1);
    setOnboardingCourses([]);
    setOnboardingMoodleToken("");
    setOnboardingIntegrations(
      sanitizeCalendarIntegrations(existingDoc?.calendarIntegrations)
    );
    setRegTerms(false);
    setOauthExistingDoc(existingDoc ?? null);
    setOauthSetupUser(user);
    setOauthSetupProvider(provider);
    setNotice(null);
    window.history.replaceState(null, "", "/pages/login.html#setup");
  };

  const persistSessionAndRedirect = (user: User) => {
    try {
      if (user.email) {
        window.localStorage.setItem(
          SESSION_EMAIL_KEY,
          user.email.toLowerCase().trim()
        );
      }
    } catch {
      // Ignore
    }
    window.location.replace("/pages/dashboard.html");
  };

  const checkUserAndRoute = async (
    user: User,
    providerHint?: "google" | "github" | null
  ) => {
    const detectedProvider = providerHint ?? getOAuthProviderKey(user);
    if (db) {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        const existing = snap.exists()
          ? (snap.data() as Record<string, unknown>)
          : null;
        if (detectedProvider && (!existing || !isAcademicProfileComplete(existing))) {
          enterOAuthSetup(user, detectedProvider, existing);
          return;
        }
      } catch {
        setNotice({
          kind: "error",
          text: "Could not load your account profile. Check your connection and try again.",
        });
        return;
      }
    } else if (detectedProvider) {
      enterOAuthSetup(user, detectedProvider, null);
      return;
    }

    persistSessionAndRedirect(user);
  };

  useEffect(() => {
    if (!auth) return;
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, (user) => {
      if (cancelled || oauthInFlightRef.current) return;
      if (user && isUserAuthVerified(user)) {
        void checkUserAndRoute(user);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    if (next === "register") {
      setRegisterMethod("oauth");
    }
    resetRegCaptcha();
    setNotice(null);
    setShowResendLogin(false);
    window.history.replaceState(null, "", `/pages/login.html#${next}`);
  };

  const handleCountryChange = (code: string) => {
    setRegCountry(code);
    setRegProgramYears(getDefaultProgramYears(code));
    const preset = COUNTRY_PRESET_MAP[code];
    if (preset) {
      setRegCredits(preset.defaultTargetCredits);
    }
  };

  const activeCreditLabel =
    regCountry === "CUSTOM"
      ? customCreditLabel || "Credits"
      : COUNTRY_PRESET_MAP[regCountry]?.creditLabel || "CFU";

  const sendVerificationSafe = async (user: User | null) => {
    if (!user) return;
    const continueUrl = `${window.location.origin}/pages/login.html#login`;
    try {
      await sendEmailVerification(user, {
        url: continueUrl,
        handleCodeInApp: false,
      });
    } catch {
      await sendEmailVerification(user);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setShowResendLogin(false);

    const normalizedEmail = sanitizeEmailInput(loginEmail);
    if (!normalizedEmail || !loginPassword) {
      setNotice({
        kind: "error",
        text: "Please enter a valid email address and password.",
      });
      return;
    }

    const rate = loginRateLimiter.check(normalizedEmail);
    if (!rate.allowed) {
      setNotice({
        kind: "error",
        text: `Too many failed sign-in attempts. Wait ${rate.retryAfterSeconds}s before trying again.`,
      });
      return;
    }

    if (!auth) {
      setNotice({
        kind: "error",
        text: "Authentication service is not configured.",
      });
      return;
    }

    setLoginBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(
        auth,
        normalizedEmail,
        loginPassword
      );
      if (!cred.user.emailVerified) {
        await cred.user.reload().catch(() => {});
      }
      if (!cred.user.emailVerified) {
        setPendingVerifyEmail(normalizedEmail);
        setPendingVerifyPassword(loginPassword);
        await signOut(auth).catch(() => {});
        loginRateLimiter.reset(normalizedEmail);
        setShowResendLogin(true);
        setNotice({
          kind: "error",
          text: "Verify your email address before signing in. Check your inbox or spam folder for the verification link.",
        });
        return;
      }

      loginRateLimiter.reset(normalizedEmail);
      try {
        window.localStorage.setItem(SESSION_EMAIL_KEY, normalizedEmail);
      } catch {
        // Ignore
      }
      window.location.replace("/pages/dashboard.html");
    } catch (err: any) {
      const code = String(err?.code || "");
      const consumed = loginRateLimiter.consume(normalizedEmail);
      if (code === "auth/too-many-requests") {
        setNotice({
          kind: "error",
          text: "Account temporarily locked due to too many failed attempts. Try again later.",
        });
      } else if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential" ||
        code === "auth/user-not-found"
      ) {
        setNotice({
          kind: "error",
          text: consumed.allowed
            ? `Incorrect email or password (${consumed.remaining} attempts remaining).`
            : `Too many failed attempts. Wait ${consumed.retryAfterSeconds}s.`,
        });
      } else {
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Sign-in failed.",
        });
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleOpenResetModal = () => {
    setNotice(null);
    setResetEmail(loginEmail);
    setResetModalNotice(null);
    resetPasswordResetCaptcha();
    setResetModalOpen(true);
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetModalNotice(null);

    const normalizedEmail = sanitizeEmailInput(resetEmail);
    if (!normalizedEmail) {
      setResetModalNotice({
        kind: "error",
        text: "Please enter a valid email address.",
      });
      return;
    }
    if (!auth) {
      setResetModalNotice({
        kind: "error",
        text: "Authentication service is not configured.",
      });
      return;
    }
    if (!resetCaptchaToken) {
      setResetModalNotice({
        kind: "error",
        text: "Complete the CAPTCHA verification before sending a reset link.",
      });
      return;
    }

    setResetBusy(true);
    try {
      const captchaCheck = await verifyCaptchaWithServer(
        resetCaptchaToken,
        "password_reset"
      );
      if (!captchaCheck.ok) {
        setResetModalNotice({
          kind: "error",
          text: captchaCheck.error,
        });
        resetPasswordResetCaptcha();
        return;
      }

      await sendPasswordResetEmail(auth, normalizedEmail);
      setResetModalOpen(false);
      setLoginEmail(normalizedEmail);
      resetPasswordResetCaptcha();
      setNotice({
        kind: "info",
        text: `Password reset email sent to ${normalizedEmail}.`,
      });
    } catch (err: unknown) {
      setResetModalNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not send password reset email.",
      });
      resetPasswordResetCaptcha();
    } finally {
      setResetBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth) return;
    const email = sanitizeEmailInput(pendingVerifyEmail || loginEmail);
    const pwd = pendingVerifyPassword || loginPassword;
    if (!email || !pwd) {
      setVerifyModalNotice("Enter your email and password on Sign in to resend.");
      return;
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pwd);
      await sendVerificationSafe(cred.user);
      await signOut(auth).catch(() => {});
      setVerifyModalNotice(`Verification link re-sent to ${email}.`);
      setNotice({
        kind: "info",
        text: `Verification link re-sent to ${email}.`,
      });
    } catch (err: any) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not resend verification email.";
      setVerifyModalNotice(msg);
      setNotice({ kind: "error", text: msg });
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const cleanName = sanitizeTextInput(regName, 120);
    const cleanEmail = sanitizeEmailInput(regEmail);
    const cleanDegree = sanitizeTextInput(regDegree, 160);
    const cleanInstitution = sanitizeTextInput(regInstitution, 160);

    if (!cleanName || !cleanEmail || !cleanDegree || !cleanInstitution) {
      setNotice({
        kind: "error",
        text: "Complete all required profile fields.",
      });
      return;
    }
    if (regPassword.length < 6) {
      setNotice({
        kind: "error",
        text: "Password must be at least 6 characters.",
      });
      return;
    }
    if (!regTerms) {
      setNotice({
        kind: "error",
        text: "Accept the Terms & Conditions before creating your account.",
      });
      return;
    }
    if (!auth) {
      setNotice({
        kind: "error",
        text: "Authentication service is not configured.",
      });
      return;
    }
    if (!regCaptchaToken) {
      setNotice({
        kind: "error",
        text: "Complete the CAPTCHA verification before creating your account.",
      });
      return;
    }

    const customGradingObj =
      regCountry === "CUSTOM"
        ? sanitizeCustomGrading({
            countryName: customCountry || "Custom",
            direction: customDirection,
            min: customMin,
            max: customMax,
            passing: customPassing,
            creditLabel: customCreditLabel || "Credits",
            midtermLabel: customMidtermLabel || "Midterm",
            isPercentage: customPercentage,
          })
        : null;

    const system = resolveSystem(regCountry, customGradingObj);

    setRegBusy(true);
    try {
      const captchaCheck = await verifyCaptchaWithServer(
        regCaptchaToken,
        "register"
      );
      if (!captchaCheck.ok) {
        setNotice({
          kind: "error",
          text: captchaCheck.error,
        });
        resetRegCaptcha();
        return;
      }

      const cred = await createUserWithEmailAndPassword(
        auth,
        cleanEmail,
        regPassword
      );
      const uid = cred.user.uid;
      const nowIso = new Date().toISOString();
      const cleanOnboardingIntegrations = sanitizeCalendarIntegrations(
        onboardingIntegrations
      );
      const fsCourses = toFirestoreCourses(onboardingCourses, new Map());

      const newRecord = stripUndefinedDeep({
        uid,
        authUid: uid,
        email: cleanEmail,
        name: cleanName,
        studentId: "",
        authProvider: "email",
        emailVerified: false,
        country: regCountry,
        customGrading: customGradingObj,
        degreeName: cleanDegree,
        institution: cleanInstitution,
        degreeLevel: formatProgramLength(regProgramYears),
        degreeType: system.degreeTypes[0]?.value || "Bachelor",
        totalTargetCFU: Math.min(600, Math.max(30, Number(regCredits) || 180)),
        academicYear: "Year 1",
        calendarIntegrations: cleanOnboardingIntegrations,
        courses: fsCourses,
        studyLogs: [],
        assignments: [],
        quickNotes: "",
        checklist: [],
        resourceLinks: [],
        createdAt: nowIso,
        updatedAt: Date.now(),
      });

      const friendProfile = buildFriendPayload({
        uid,
        profile: newRecord,
        courses: fsCourses,
        studyLogs: [],
        assignments: [],
      });

      const writeInitialUserDoc = async () => {
        if (!db) return;
        const userRef = doc(db, "users", uid);
        await writeOnboardingUserDoc({
          newRecord,
          existingDoc: null,
          setUserDoc: (
            data: Record<string, unknown>,
            options?: { merge: boolean }
          ) =>
            options ? setDoc(userRef, data, options) : setDoc(userRef, data),
        }).catch(() => {});
      };

      const persistOnboardingExtras = async () => {
        if (onboardingMoodleToken.trim()) {
          await writePrivateCalendarSecrets(uid, {
            moodleToken: onboardingMoodleToken.trim(),
          }).catch(() => {});
        }
        if (
          cleanOnboardingIntegrations.appleFeedEnabled &&
          cleanOnboardingIntegrations.appleFeedToken
        ) {
          await syncAppleFeedSnapshot({
            uid,
            token: cleanOnboardingIntegrations.appleFeedToken,
            courses: onboardingCourses,
            exams: [],
            sessions: [],
            preferences: DEFAULT_PREFERENCES,
          }).catch(() => {});
        }
      };

      await Promise.all([
        updateProfile(cred.user, { displayName: cleanName }).catch(() => {}),
        writeInitialUserDoc(),
        persistOnboardingExtras(),
        db
          ? syncFriendLookup({
              uid,
              email: cleanEmail,
              friendProfile,
            }).catch(() => {})
          : Promise.resolve(),
        sendVerificationSafe(cred.user),
      ]);

      await signOut(auth).catch(() => {});
      setPendingVerifyEmail(cleanEmail);
      setPendingVerifyPassword(regPassword);
      setVerifyModalNotice("");
      setVerifyModalOpen(true);
      setRegPassword("");
      resetRegCaptcha();
    } catch (err: any) {
      resetRegCaptcha();
      if (err?.code === "auth/email-already-in-use") {
        setNotice({
          kind: "error",
          text: "An account with this email already exists. Sign in instead.",
        });
      } else {
        setNotice({
          kind: "error",
          text:
            err instanceof Error ? err.message : "Could not create account.",
        });
      }
    } finally {
      setRegBusy(false);
    }
  };

  const handleOAuthSignIn = async (providerKind: "google" | "github") => {
    setNotice(null);
    if (!auth) {
      setNotice({
        kind: "error",
        text: "Authentication service is not configured.",
      });
      return;
    }

    oauthInFlightRef.current = true;
    setOauthBusy(providerKind);
    try {
      const provider =
        providerKind === "google"
          ? (() => {
              const p = new GoogleAuthProvider();
              p.setCustomParameters({ prompt: "select_account" });
              return p;
            })()
          : (() => {
              const p = new GithubAuthProvider();
              p.addScope("read:user");
              p.addScope("user:email");
              return p;
            })();

      const cred = await signInWithPopup(auth, provider);
      await checkUserAndRoute(cred.user, providerKind);
    } catch (err: any) {
      const code = String(err?.code || "");
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        return;
      }
      if (code === "auth/popup-blocked") {
        setNotice({
          kind: "error",
          text: "Pop-up was blocked by your browser. Allow pop-ups for this site and try again.",
        });
      } else if (code === "auth/account-exists-with-different-credential") {
        setNotice({
          kind: "error",
          text: "An account already exists with this email using a different sign-in method. Sign in with that method instead.",
        });
      } else if (code === "auth/operation-not-allowed") {
        setNotice({
          kind: "error",
          text: "This sign-in provider is not enabled in Firebase Authentication yet.",
        });
      } else if (code === "auth/unauthorized-domain") {
        setNotice({
          kind: "error",
          text: "This domain is not authorized for OAuth sign-in in Firebase Console.",
        });
      } else {
        setNotice({
          kind: "error",
          text:
            err instanceof Error
              ? err.message
              : "Could not sign in with provider.",
        });
      }
    } finally {
      oauthInFlightRef.current = false;
      setOauthBusy(null);
    }
  };

  const handleImportOnboardingMoodleCourses = (
    candidates: readonly MoodleCourseCandidate[]
  ): number => {
    const existingNames = new Set(
      onboardingCourses.map((c) => c.name.trim().toLowerCase())
    );
    const fresh = candidates.filter(
      (cand) => !existingNames.has(cand.name.trim().toLowerCase())
    );
    if (fresh.length === 0) return 0;
    const created = buildCoursesFromMoodleCandidates(
      fresh,
      onboardingCourses.length
    ).map((c, idx) => ({
      id: `course-moodle-${Date.now()}-${idx}`,
      ...c,
    }));
    setOnboardingCourses((prev) => [...created, ...prev]);
    return created.length;
  };

  const handleOAuthAdvanceToStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const cleanName = sanitizeTextInput(regName, 120);
    const cleanDegree = sanitizeTextInput(regDegree, 160);
    const cleanInstitution = sanitizeTextInput(regInstitution, 160);
    if (!cleanName || !cleanDegree || !cleanInstitution) {
      setNotice({
        kind: "error",
        text: "Complete your full name, degree name, and university.",
      });
      return;
    }
    if (!regTerms) {
      setNotice({
        kind: "error",
        text: "Accept the Terms & Conditions before continuing.",
      });
      return;
    }
    setOauthSetupStep(2);
  };

  const finalizeOAuthSetup = async (skipIntegrations = false) => {
    setNotice(null);
    if (!oauthSetupUser || !auth) return;

    const cleanName = sanitizeTextInput(regName, 120);
    const cleanDegree = sanitizeTextInput(regDegree, 160);
    const cleanInstitution = sanitizeTextInput(regInstitution, 160);

    if (!cleanName || !cleanDegree || !cleanInstitution) {
      setNotice({
        kind: "error",
        text: "Complete your full name, degree name, and university.",
      });
      setOauthSetupStep(1);
      return;
    }
    if (!regTerms) {
      setNotice({
        kind: "error",
        text: "Accept the Terms & Conditions before continuing.",
      });
      setOauthSetupStep(1);
      return;
    }

    const customGradingObj =
      regCountry === "CUSTOM"
        ? sanitizeCustomGrading({
            countryName: customCountry || "Custom",
            direction: customDirection,
            min: customMin,
            max: customMax,
            passing: customPassing,
            creditLabel: customCreditLabel || "Credits",
            midtermLabel: customMidtermLabel || "Midterm",
            isPercentage: customPercentage,
          })
        : null;

    const system = resolveSystem(regCountry, customGradingObj);
    const uid = oauthSetupUser.uid;
    const cleanEmail = sanitizeEmailInput(oauthSetupUser.email || "");
    const safeAvatarUrl = sanitizeResourceUrl(oauthSetupUser.photoURL || "");
    const nowIso = new Date().toISOString();

    const existingCoursesRaw = Array.isArray(oauthExistingDoc?.courses)
      ? (oauthExistingDoc.courses as Record<string, unknown>[])
      : [];
    const importedFsCourses = skipIntegrations
      ? []
      : toFirestoreCourses(onboardingCourses, new Map());
    const mergedCourses = [...importedFsCourses, ...existingCoursesRaw];

    const cleanIntegrations = skipIntegrations
      ? sanitizeCalendarIntegrations(oauthExistingDoc?.calendarIntegrations)
      : sanitizeCalendarIntegrations(onboardingIntegrations);

    const defaultCollectionFields = {
      ...(mergedCourses.length > 0 || !oauthExistingDoc || !("courses" in oauthExistingDoc)
        ? { courses: mergedCourses }
        : {}),
      ...(!oauthExistingDoc || !("studyLogs" in oauthExistingDoc) ? { studyLogs: [] } : {}),
      ...(!oauthExistingDoc || !("assignments" in oauthExistingDoc) ? { assignments: [] } : {}),
      ...(!oauthExistingDoc || !("quickNotes" in oauthExistingDoc) ? { quickNotes: "" } : {}),
      ...(!oauthExistingDoc || !("checklist" in oauthExistingDoc) ? { checklist: [] } : {}),
      ...(!oauthExistingDoc || !("resourceLinks" in oauthExistingDoc) ? { resourceLinks: [] } : {}),
    };

    const newRecord = stripUndefinedDeep({
      uid,
      authUid: uid,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      name: cleanName,
      studentId: "",
      authProvider: oauthSetupProvider || "google",
      emailVerified: true,
      ...(safeAvatarUrl ? { avatarUrl: safeAvatarUrl } : {}),
      country: regCountry,
      customGrading: customGradingObj,
      degreeName: cleanDegree,
      institution: cleanInstitution,
      degreeLevel: formatProgramLength(regProgramYears),
      degreeType: system.degreeTypes[0]?.value || "Bachelor",
      totalTargetCFU: Math.min(600, Math.max(30, Number(regCredits) || 180)),
      academicYear: "Year 1",
      calendarIntegrations: cleanIntegrations,
      ...defaultCollectionFields,
      ...(!(oauthExistingDoc &&
      Object.prototype.hasOwnProperty.call(oauthExistingDoc, "createdAt"))
        ? { createdAt: nowIso }
        : {}),
      updatedAt: Date.now(),
    });

    const friendProfile = buildFriendPayload({
      uid,
      profile: newRecord,
      courses: mergedCourses,
      studyLogs: Array.isArray(oauthExistingDoc?.studyLogs) ? oauthExistingDoc.studyLogs : [],
      assignments: Array.isArray(oauthExistingDoc?.assignments) ? oauthExistingDoc.assignments : [],
    });

    setOauthSetupBusy(true);
    try {
      const writeUserDoc = async () => {
        if (!db) return;
        const userRef = doc(db, "users", uid);
        await writeOnboardingUserDoc({
          newRecord,
          existingDoc: oauthExistingDoc,
          setUserDoc: (
            data: Record<string, unknown>,
            options?: { merge: boolean }
          ) =>
            options ? setDoc(userRef, data, options) : setDoc(userRef, data),
        });
      };

      const persistOAuthExtras = async () => {
        if (skipIntegrations) return;
        if (onboardingMoodleToken.trim()) {
          await writePrivateCalendarSecrets(uid, {
            moodleToken: onboardingMoodleToken.trim(),
          }).catch(() => {});
        }
        if (
          cleanIntegrations.appleFeedEnabled &&
          cleanIntegrations.appleFeedToken
        ) {
          await syncAppleFeedSnapshot({
            uid,
            token: cleanIntegrations.appleFeedToken,
            courses: onboardingCourses,
            exams: [],
            sessions: [],
            preferences: DEFAULT_PREFERENCES,
          }).catch(() => {});
        }
      };

      await Promise.all([
        updateProfile(oauthSetupUser, { displayName: cleanName }).catch(() => {}),
        writeUserDoc(),
        persistOAuthExtras(),
        db && cleanEmail
          ? syncFriendLookup({
              uid,
              email: cleanEmail,
              friendProfile,
            }).catch(() => {})
          : Promise.resolve(),
      ]);

      persistSessionAndRedirect(oauthSetupUser);
    } catch (err: any) {
      setNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not save your academic profile.",
      });
    } finally {
      setOauthSetupBusy(false);
    }
  };

  const handleCancelOAuthSetup = async () => {
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    setOauthSetupUser(null);
    setOauthSetupProvider(null);
    setOauthExistingDoc(null);
    setRegTerms(false);
    setMode("register");
    setRegisterMethod("oauth");
    setNotice(null);
    window.history.replaceState(null, "", "/pages/login.html#register");
  };

  const renderOAuthButtons = (contextLabel: string) => (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        disabled={oauthBusy !== null || loginBusy || regBusy}
        onClick={() => void handleOAuthSignIn("google")}
        className="flex h-[40px] w-full items-center justify-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span>
          <BrandColoredText
            text={
              oauthBusy === "google"
                ? "Connecting Google…"
                : `${contextLabel} with Google`
            }
          />
        </span>
      </button>
      <button
        type="button"
        disabled={oauthBusy !== null || loginBusy || regBusy}
        onClick={() => void handleOAuthSignIn("github")}
        className="flex h-[40px] w-full items-center justify-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GitHubIcon />
        <span>
          {oauthBusy === "github"
            ? "Connecting GitHub…"
            : `${contextLabel} with GitHub`}
        </span>
      </button>
    </div>
  );

  const renderAcademicSetupFields = (idPrefix: string) => (
    <>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={`${idPrefix}-country`}
          className="text-xs font-medium text-[var(--color-ink-2)]"
        >
          Country and grading system
        </label>
        <select
          id={`${idPrefix}-country`}
          value={regCountry}
          onChange={(e) => handleCountryChange(e.target.value)}
          className="gh-select"
        >
          <option value="IT">Italy (0–30, /110, CFU)</option>
          <option value="US">United States (4.0 GPA, Credits)</option>
          <option value="GB">United Kingdom (0–100%, Credits)</option>
          <option value="DE">Germany (1.0–5.0, ECTS)</option>
          <option value="FR">France (0–20, ECTS)</option>
          <option value="ES">Spain (0–10, ECTS)</option>
          <option value="NL">Netherlands (1–10, ECTS)</option>
          <option value="CH">Switzerland (1–6, ECTS)</option>
          <option value="CA">Canada (4.0 GPA, Credits)</option>
          <option value="AU">Australia (0–100%, CP)</option>
          <option value="CUSTOM">Other or custom scale</option>
        </select>
      </div>

      {regCountry === "CUSTOM" && (
        <div className="flex flex-col gap-3 rounded-[var(--radius-md)] bg-[var(--color-paper-2)] p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-country`}
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Region name
              </label>
              <input
                id={`${idPrefix}-custom-country`}
                type="text"
                value={customCountry}
                onChange={(e) => setCustomCountry(e.target.value)}
                placeholder="e.g. Brazil, Poland"
                className="gh-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-direction`}
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Scale direction
              </label>
              <select
                id={`${idPrefix}-custom-direction`}
                value={customDirection}
                onChange={(e) =>
                  setCustomDirection(e.target.value as "asc" | "desc")
                }
                className="gh-select"
              >
                <option value="asc">Higher is better</option>
                <option value="desc">Lower is better</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-min`}
                className="text-xs text-[var(--color-ink-2)]"
              >
                Min
              </label>
              <input
                id={`${idPrefix}-custom-min`}
                type="number"
                step="0.1"
                value={customMin}
                onChange={(e) => setCustomMin(Number(e.target.value))}
                className="gh-input font-mono-tabular"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-max`}
                className="text-xs text-[var(--color-ink-2)]"
              >
                Max
              </label>
              <input
                id={`${idPrefix}-custom-max`}
                type="number"
                step="0.1"
                value={customMax}
                onChange={(e) => setCustomMax(Number(e.target.value))}
                className="gh-input font-mono-tabular"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-pass`}
                className="text-xs text-[var(--color-ink-2)]"
              >
                Passing
              </label>
              <input
                id={`${idPrefix}-custom-pass`}
                type="number"
                step="0.1"
                value={customPassing}
                onChange={(e) => setCustomPassing(Number(e.target.value))}
                className="gh-input font-mono-tabular"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-credit-lbl`}
                className="text-xs text-[var(--color-ink-2)]"
              >
                Credit unit
              </label>
              <input
                id={`${idPrefix}-custom-credit-lbl`}
                type="text"
                value={customCreditLabel}
                onChange={(e) => setCustomCreditLabel(e.target.value)}
                className="gh-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${idPrefix}-custom-midterm-lbl`}
                className="text-xs text-[var(--color-ink-2)]"
              >
                Midterm label
              </label>
              <input
                id={`${idPrefix}-custom-midterm-lbl`}
                type="text"
                value={customMidtermLabel}
                onChange={(e) => setCustomMidtermLabel(e.target.value)}
                className="gh-input"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--color-ink-2)]">
            <input
              type="checkbox"
              checked={customPercentage}
              onChange={(e) => setCustomPercentage(e.target.checked)}
            />
            <span>Display grades as percentage</span>
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idPrefix}-degree`}
            className="text-xs font-medium text-[var(--color-ink-2)]"
          >
            Degree name
          </label>
          <input
            id={`${idPrefix}-degree`}
            type="text"
            required
            value={regDegree}
            onChange={(e) => setRegDegree(e.target.value)}
            placeholder="Computer Science"
            className="gh-input"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idPrefix}-institution`}
            className="text-xs font-medium text-[var(--color-ink-2)]"
          >
            University / Institution
          </label>
          <input
            id={`${idPrefix}-institution`}
            type="text"
            autoComplete="organization"
            required
            value={regInstitution}
            onChange={(e) => setRegInstitution(e.target.value)}
            placeholder="University name"
            className="gh-input"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idPrefix}-program-years`}
            className="text-xs font-medium text-[var(--color-ink-2)]"
          >
            Program length
          </label>
          <select
            id={`${idPrefix}-program-years`}
            value={regProgramYears}
            onChange={(e) => setRegProgramYears(Number(e.target.value) || 3)}
            className="gh-select"
          >
            <option value={1}>1 year</option>
            <option value={2}>2 years</option>
            <option value={3}>3 years</option>
            <option value={4}>4 years</option>
            <option value={5}>5 years</option>
            <option value={6}>6 years</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`${idPrefix}-credits`}
            className="text-xs font-medium text-[var(--color-ink-2)]"
          >
            Target {activeCreditLabel}
          </label>
          <input
            id={`${idPrefix}-credits`}
            type="number"
            min={30}
            max={600}
            required
            value={regCredits}
            onChange={(e) => setRegCredits(Number(e.target.value) || 180)}
            className="gh-input font-mono-tabular"
          />
        </div>
      </div>
    </>
  );

  const renderTermsCheckbox = () => (
    <label className="flex items-start gap-2 text-xs text-[var(--color-ink-2)]">
      <input
        type="checkbox"
        checked={regTerms}
        onChange={(e) => setRegTerms(e.target.checked)}
        required
        className="mt-0.5"
      />
      <span>
        I agree to the{" "}
        <a
          href="/pages/terms.html"
          className="text-[var(--color-link)] hover:underline"
        >
          Terms &amp; Conditions
        </a>{" "}
        and{" "}
        <a
          href="/pages/privacy.html"
          className="text-[var(--color-link)] hover:underline"
        >
          Privacy Policy
        </a>
        , and confirm I am at least 16 years old (14+ in Italy).
      </span>
    </label>
  );

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--color-paper)] text-[var(--color-ink)]">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[4px] focus:border focus:border-[var(--color-ink)] focus:bg-[var(--color-surface)] focus:px-3 focus:py-1.5 focus:text-xs focus:font-semibold focus:text-[var(--color-ink)]"
      >
        Skip to main content
      </a>

      {/* GitLab-style Light/Dark Hairline Header (68px) */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-rule)] bg-[var(--color-paper)]">
        <div className="mx-auto flex h-[68px] max-w-[1170px] items-center justify-between gap-4 px-4 sm:px-6">
          <a
            href={overviewHref}
            className="flex items-center gap-2.5 text-[var(--color-ink)] no-underline hover:opacity-80"
          >
            <UniSphereLogoMark size={26} className="shrink-0" />
            <span className="font-[var(--font-display)] text-[16px] font-[660] tracking-[-0.02em]">
              UniSphere Life
            </span>
          </a>

          <div className="flex items-center gap-3">
            <a
              href={overviewHref}
              className="inline-flex h-[40px] items-center gap-1.5 rounded-[4px] px-3 text-[15px] font-medium text-[var(--color-ink-2)] no-underline hover:text-[var(--color-link)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Overview</span>
            </a>
            <Button
              variant="outline"
              size="sm"
              isIconOnly
              onPress={handleToggleTheme}
              aria-label={
                effectiveTheme === "dark"
                  ? "Switch to light appearance"
                  : "Switch to dark appearance"
              }
              className="h-[40px] w-[40px] rounded-[4px] border-[var(--color-rule-strong)] bg-[var(--color-paper)] text-[var(--color-ink)]"
            >
              {effectiveTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* GitLab 50/50 Sales Split Layout */}
      <div className="mx-auto grid min-h-[calc(100dvh-68px)] max-w-[1380px] grid-cols-1 lg:grid-cols-2">
        {/* Left Info Column */}
        <aside className="hidden flex-col justify-between border-r border-[var(--color-rule)] px-10 py-14 lg:flex xl:px-14">
          <div className="max-w-lg space-y-8">
            <div className="space-y-4">
              <p className="gl-eyebrow text-[var(--color-muted)]">
                [ UNISPHERE ACCOUNT ]
              </p>
              <h2 className="font-[var(--font-display)] text-[44px] font-[660] leading-[1.06] tracking-[-0.03em] text-[var(--color-ink)]">
                {UNISPHERE_QUOTE}
              </h2>
              <p className="text-[16px] leading-[1.55] text-[var(--color-muted)]">
                A flat, engineering-grade workspace for your courses, exams, and study sessions.
                Completely free for students with zero ad tracking.
              </p>
            </div>

            {/* sales-accordion-row highlights */}
            <div className="divide-y divide-[var(--color-rule)] border-y border-[var(--color-rule)]">
              {[
                { icon: Calendar, label: "Two-way Google Calendar, Apple webcal:// & Moodle sync" },
                { icon: CheckSquare, label: "Country-adapted grading scales and credit progress" },
                { icon: Clock, label: "Daily, weekly, monthly, and 52-week study activity logs" },
                { icon: Shield, label: "Solo by default, with optional Squads isolated in /squads" },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.label} className="flex min-h-[64px] items-center gap-4 py-3">
                    <Icon className="h-5 w-5 shrink-0 text-[var(--gl-brand-orange)]" aria-hidden="true" />
                    <span className="font-[var(--font-display)] text-[16px] font-[580] text-[var(--color-ink)]">
                      {row.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="gl-eyebrow-sm flex flex-wrap items-center gap-x-6 gap-y-2 text-[var(--color-muted)]">
            <span>[ €0 FREE ]</span>
            <span>[ MIT LICENSE ]</span>
            <span>[ ZERO ADS ]</span>
          </div>
        </aside>

        {/* Right Halftone Dither Form Half */}
        <div className="gl-dither-panel flex flex-col justify-center px-4 py-10 sm:px-8 lg:px-12">
          <main
            id="auth-main"
            tabIndex={-1}
            className="mx-auto w-full max-w-[490px] rounded-b-[16px] border border-[var(--color-rule)] border-t-[3px] border-t-[var(--color-ink)] bg-[var(--color-paper)] p-6 text-[var(--color-ink)] shadow-[var(--shadow-level-1)] sm:p-8 flex flex-col gap-5"
          >
        {oauthSetupUser ? (
          <>
            <div>
              <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-[var(--color-muted)]">
                <span className={oauthSetupStep === 1 ? "text-[var(--color-link)]" : ""}>
                  1. Academic profile
                </span>
                <span>·</span>
                <span className={oauthSetupStep === 2 ? "text-[var(--color-link)]" : ""}>
                  2. Moodle &amp; Calendars (Optional)
                </span>
              </div>
              <h1 className="text-xl font-semibold text-[var(--color-ink)]">
                {oauthSetupStep === 1
                  ? "Complete your academic profile"
                  : "Connect Moodle & Calendars"}
              </h1>
              <p className="mt-1 text-sm text-[var(--color-muted)]">
                {oauthSetupStep === 1 ? (
                  <>
                    Signed in with{" "}
                    <strong className="font-medium text-[var(--color-ink-2)]">
                      {oauthSetupProvider === "github" ? "GitHub" : "Google"}
                    </strong>
                    {oauthSetupUser.email ? ` (${oauthSetupUser.email})` : ""}. Set
                    up your university and degree to continue.
                  </>
                ) : (
                  "Link Moodle to import your courses automatically or connect Google & Apple Calendar. You can always skip and do this later in Settings → Calendars & Moodle."
                )}
              </p>
            </div>

            {notice && (
              <div
                role="alert"
                className={`rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs ${
                  notice.kind === "error"
                    ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
                }`}
              >
                {notice.text}
              </div>
            )}

            {isLocalhostOrigin() && (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-accent)] bg-[var(--color-accent-soft)] px-3.5 py-2.5 text-xs">
                <span className="font-medium text-[var(--color-ink)]">
                  Localhost dev mode: skip authentication to test the workspace locally.
                </span>
                <a
                  href="/pages/dashboard.html"
                  className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--color-accent)] px-2.5 py-1 font-medium text-[var(--color-accent-ink)] hover:opacity-90"
                >
                  Open Dashboard
                </a>
              </div>
            )}

            {oauthSetupStep === 1 ? (
              <section className="gh-panel p-5">
                <form
                  onSubmit={handleOAuthAdvanceToStep2}
                  className="flex flex-col gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="setup-name"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Full name
                    </label>
                    <input
                      id="setup-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Mario Rossi"
                      className="gh-input"
                    />
                  </div>

                  {renderAcademicSetupFields("setup")}
                  {renderTermsCheckbox()}

                  <div className="flex flex-col gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      className="h-[38px] w-full rounded-[var(--radius-md)] text-sm font-medium"
                    >
                      Continue
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleCancelOAuthSetup()}
                      className="text-center text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    >
                      Use a different account
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <div className="flex flex-col gap-4">
                <CalendarIntegrationsHub
                  compact
                  uid={oauthSetupUser.uid}
                  courses={onboardingCourses}
                  exams={[]}
                  sessions={[]}
                  preferences={DEFAULT_PREFERENCES}
                  defaultCredits={
                    resolveSystem(regCountry).defaultCourseCredits ?? 6
                  }
                  integrations={onboardingIntegrations}
                  onUpdateIntegrations={(patchOrUpdater) => {
                    setOnboardingIntegrations((prev) =>
                      sanitizeCalendarIntegrations(
                        typeof patchOrUpdater === "function"
                          ? patchOrUpdater(prev)
                          : { ...prev, ...patchOrUpdater }
                      )
                    );
                  }}
                  onImportMoodleCourses={handleImportOnboardingMoodleCourses}
                  onSaveMoodleTokenDraft={setOnboardingMoodleToken}
                />

                <div className="gh-panel flex flex-col gap-2 p-4">
                  <Button
                    type="button"
                    variant="primary"
                    isDisabled={oauthSetupBusy}
                    onPress={() => void finalizeOAuthSetup(false)}
                    className="h-[38px] w-full rounded-[var(--radius-md)] text-sm font-medium"
                  >
                    {oauthSetupBusy
                      ? "Setting up workspace…"
                      : onboardingCourses.length > 0
                        ? `Finish & import ${onboardingCourses.length} course${onboardingCourses.length === 1 ? "" : "s"}`
                        : "Finish & open workspace"}
                  </Button>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setOauthSetupStep(1)}
                      className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    >
                      ← Back to profile
                    </button>
                    <button
                      type="button"
                      disabled={oauthSetupBusy}
                      onClick={() => void finalizeOAuthSetup(true)}
                      className="whitespace-nowrap text-xs font-medium text-[var(--color-link)] hover:underline"
                    >
                      Skip for now, set up later
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <h1 className="text-xl font-semibold text-[var(--color-ink)]">
                {mode === "login"
                  ? "Sign in to UniSphere"
                  : "Create your UniSphere account"}
              </h1>
              <p className="mt-1 text-sm text-[var(--color-muted)]">
                {UNISPHERE_QUOTE}
              </p>
            </div>

            {/* Mode Tabs */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => switchMode("login")}
                className={`rounded-[var(--radius-sm)] py-1.5 text-xs font-medium ${
                  mode === "login"
                    ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                    : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => switchMode("register")}
                className={`rounded-[var(--radius-sm)] py-1.5 text-xs font-medium ${
                  mode === "register"
                    ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                    : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                }`}
              >
                Create account
              </button>
            </div>

            {notice && (
              <div
                role="alert"
                className={`rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs ${
                  notice.kind === "error"
                    ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
                }`}
              >
                {notice.text}
              </div>
            )}

            {isLocalhostOrigin() && (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-accent)] bg-[var(--color-accent-soft)] px-3.5 py-2.5 text-xs">
                <span className="font-medium text-[var(--color-ink)]">
                  Localhost dev mode: skip authentication to test the workspace locally.
                </span>
                <a
                  href="/pages/dashboard.html"
                  className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--color-accent)] px-2.5 py-1 font-medium text-[var(--color-accent-ink)] hover:opacity-90"
                >
                  Open Dashboard
                </a>
              </div>
            )}

            {mode === "login" ? (
              <section className="gh-panel flex flex-col gap-4 p-5">
                {renderOAuthButtons("Continue")}

                <div className="flex items-center gap-3 text-xs text-[var(--color-muted)]">
                  <span className="h-px flex-1 bg-[var(--color-rule)]" />
                  <span>Or sign in with email</span>
                  <span className="h-px flex-1 bg-[var(--color-rule)]" />
                </div>

                <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="login-email"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="student@university.edu"
                      className="gh-input"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="login-password"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={handleOpenResetModal}
                        className="text-xs font-medium text-[var(--color-link)] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Password"
                      className="gh-input"
                    />
                  </div>

                  {showResendLogin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onPress={() => void handleResendVerification()}
                    >
                      Resend verification email
                    </Button>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    isDisabled={loginBusy}
                    className="h-[38px] w-full rounded-[var(--radius-md)] text-sm font-medium"
                  >
                    {loginBusy ? "Signing in…" : "Sign in"}
                  </Button>
                </form>
              </section>
            ) : registerMethod === "oauth" ? (
              <section className="gh-panel flex flex-col gap-4 p-5">
                {renderOAuthButtons("Continue")}

                <p className="text-center text-xs text-[var(--color-muted)]">
                  Quick sign up — next you&apos;ll set your university, degree,
                  and grading scale.
                </p>

                <div className="flex items-center gap-3 text-xs text-[var(--color-muted)]">
                  <span className="h-px flex-1 bg-[var(--color-rule)]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[var(--color-rule)]" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onPress={() => {
                    setNotice(null);
                    resetRegCaptcha();
                    setRegisterMethod("manual");
                  }}
                  className="h-[38px] w-full rounded-[var(--radius-md)] text-xs font-medium"
                >
                  Register manually with email
                </Button>
              </section>
            ) : (
              <section className="gh-panel p-5">
                <div className="mb-4 flex items-center justify-between border-b border-[var(--color-rule)] pb-3">
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      resetRegCaptcha();
                      setRegisterMethod("oauth");
                    }}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back to Google &amp; GitHub</span>
                  </button>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    Manual registration
                  </span>
                </div>

                <form
                  onSubmit={handleRegisterSubmit}
                  className="flex flex-col gap-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="reg-name"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Full name
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Mario Rossi"
                        className="gh-input"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="reg-email"
                        className="text-xs font-medium text-[var(--color-ink-2)]"
                      >
                        Email
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="student@university.edu"
                        className="gh-input"
                      />
                    </div>
                  </div>

                  {renderAcademicSetupFields("reg")}

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="reg-password"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Password (min 6 chars)
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={6}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Password"
                      className="gh-input"
                    />
                  </div>

                  <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                    <button
                      type="button"
                      onClick={() => setShowManualIntegrations((v) => !v)}
                      aria-expanded={showManualIntegrations}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-[var(--color-ink)]"
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <Calendar className="h-3.5 w-3.5 text-[var(--color-link)]" aria-hidden="true" />
                        <span>Connect Moodle &amp; Calendars (Optional)</span>
                        {onboardingCourses.length > 0 && (
                          <span className="rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 text-[10px] text-[var(--color-link)]">
                            {onboardingCourses.length} courses ready
                          </span>
                        )}
                      </span>
                      {showManualIntegrations ? (
                        <ChevronUp className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
                      )}
                    </button>

                    {showManualIntegrations && (
                      <div className="border-t border-[var(--color-rule)] p-3">
                        <p className="mb-3 text-[11px] text-[var(--color-muted)]">
                          Skip anytime — you can always connect Moodle, Google Calendar, and Apple Calendar later in Settings → Calendars &amp; Moodle.
                        </p>
                        <CalendarIntegrationsHub
                          compact
                          hideGoogle
                          hideSyncDefaults
                          courses={onboardingCourses}
                          exams={[]}
                          sessions={[]}
                          preferences={DEFAULT_PREFERENCES}
                          defaultCredits={
                            resolveSystem(regCountry).defaultCourseCredits ?? 6
                          }
                          integrations={onboardingIntegrations}
                          onUpdateIntegrations={(patchOrUpdater) => {
                            setOnboardingIntegrations((prev) =>
                              sanitizeCalendarIntegrations(
                                typeof patchOrUpdater === "function"
                                  ? patchOrUpdater(prev)
                                  : { ...prev, ...patchOrUpdater }
                              )
                            );
                          }}
                          onImportMoodleCourses={handleImportOnboardingMoodleCourses}
                          onSaveMoodleTokenDraft={setOnboardingMoodleToken}
                        />
                      </div>
                    )}
                  </div>

                  {renderTermsCheckbox()}

                  <TurnstileCaptcha
                    action="register"
                    theme={effectiveTheme === "dark" ? "dark" : "light"}
                    resetKey={regCaptchaResetKey}
                    onTokenChange={setRegCaptchaToken}
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    isDisabled={regBusy || !regCaptchaToken}
                    className="h-[38px] w-full rounded-[var(--radius-md)] text-sm font-medium"
                  >
                    {regBusy ? "Creating account…" : "Create account"}
                  </Button>
                </form>
              </section>
            )}
          </>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4 text-xs text-[var(--color-muted)]">
          <a href={overviewHref} className="hover:text-[var(--color-ink)]">
            Overview
          </a>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--color-ink)]"
            >
              GitHub Issues
            </a>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="hover:text-[var(--color-ink)]"
            >
              Support
            </a>
            <a
              href="/pages/privacy.html"
              className="hover:text-[var(--color-ink)]"
            >
              Privacy
            </a>
            <a
              href="/pages/terms.html"
              className="hover:text-[var(--color-ink)]"
            >
              Terms
            </a>
          </div>
        </footer>
      </main>
        </div>
      </div>

      <Modal.Backdrop
        isOpen={resetModalOpen}
        onOpenChange={(open) => {
          setResetModalOpen(open);
          if (!open) {
            setResetModalNotice(null);
            resetPasswordResetCaptcha();
          }
        }}
        isDismissable
      >
        <Modal.Container size="sm">
          <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
            <form onSubmit={handlePasswordResetSubmit}>
              <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
                <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                  Reset your password
                </Modal.Heading>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-3 px-5 py-4 text-sm text-[var(--color-ink-2)]">
                <p className="text-xs text-[var(--color-muted)]">
                  Enter your account email and complete the verification check to receive a password reset link.
                </p>

                {resetModalNotice && (
                  <div
                    role="alert"
                    className={`rounded-[var(--radius-md)] border px-3 py-2 text-xs ${
                      resetModalNotice.kind === "error"
                        ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                        : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
                    }`}
                  >
                    {resetModalNotice.text}
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reset-email"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Email
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="gh-input"
                  />
                </div>

                {resetModalOpen && (
                  <TurnstileCaptcha
                    action="password_reset"
                    theme={effectiveTheme === "dark" ? "dark" : "light"}
                    resetKey={resetCaptchaResetKey}
                    onTokenChange={setResetCaptchaToken}
                  />
                )}
              </Modal.Body>
              <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  isDisabled={resetBusy}
                  onPress={() => {
                    setResetModalOpen(false);
                    setResetModalNotice(null);
                    resetPasswordResetCaptcha();
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isDisabled={resetBusy || !resetCaptchaToken}
                >
                  {resetBusy ? "Sending…" : "Send reset link"}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <Modal.Backdrop
        isOpen={verifyModalOpen}
        onOpenChange={setVerifyModalOpen}
        isDismissable
      >
        <Modal.Container size="sm">
          <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                Verify your email
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-3 px-5 py-4 text-sm text-[var(--color-ink-2)]">
              <p>
                Your account for{" "}
                <strong className="text-[var(--color-ink)]">
                  {pendingVerifyEmail}
                </strong>{" "}
                has been created.
              </p>
              <p className="text-xs text-[var(--color-muted)]">
                Open the verification link in your inbox before signing in.
              </p>
              {verifyModalNotice && (
                <p role="status" className="text-xs text-[var(--color-link)]">
                  {verifyModalNotice}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
              <Button
                variant="outline"
                size="sm"
                onPress={() => void handleResendVerification()}
              >
                Resend email
              </Button>
              <Button
                variant="primary"
                size="sm"
                onPress={() => {
                  setVerifyModalOpen(false);
                  setLoginEmail(pendingVerifyEmail);
                  switchMode("login");
                }}
              >
                Go to sign in
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
