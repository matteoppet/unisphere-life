import {
  generateIcsFromSanitizedFeedEvents,
  type SanitizedFeedEventLike,
} from "../../src/utils/icsUtils.js";
import type { ApiRequest, ApiResponse } from "./ics-fetch.js";

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  mapValue?: { fields?: Record<string, FirestoreValue> };
  arrayValue?: { values?: FirestoreValue[] };
}

function decodeFirestoreFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v.stringValue !== undefined) out[k] = v.stringValue;
    else if (v.integerValue !== undefined) out[k] = Number(v.integerValue);
    else if (v.doubleValue !== undefined) out[k] = v.doubleValue;
    else if (v.booleanValue !== undefined) out[k] = v.booleanValue;
    else if (v.mapValue) out[k] = decodeFirestoreFields(v.mapValue.fields);
    else if (v.arrayValue) {
      out[k] = (v.arrayValue.values || []).map((item) =>
        item.mapValue
          ? decodeFirestoreFields(item.mapValue.fields)
          : item.stringValue ?? item.integerValue ?? item.doubleValue ?? item.booleanValue ?? null
      );
    }
  }
  return out;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== "GET") {
    res.status(405).send("Method not allowed");
    return;
  }

  const rawToken = req.query?.token;
  const token = (Array.isArray(rawToken) ? rawToken[0] : rawToken || "").trim().toLowerCase();
  if (!/^[a-f0-9]{48,128}$/.test(token)) {
    res.status(400).send("Invalid calendar feed token.");
    return;
  }

  const projectId = String(process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  const apiKey = String(process.env.VITE_FIREBASE_API_KEY || "").trim();
  const databaseId = String(
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || "(default)"
  ).trim();

  if (!projectId || !apiKey) {
    res.status(503).send("Calendar feed service is not configured.");
    return;
  }

  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    databaseId
  )}/documents/calendarFeeds/${encodeURIComponent(token)}?key=${encodeURIComponent(apiKey)}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(firestoreUrl, { signal: controller.signal }).finally(() =>
      clearTimeout(timer)
    );

    if (resp.status === 404) {
      res.status(404).send("Calendar feed not found or revoked.");
      return;
    }
    if (!resp.ok) {
      res.status(502).send("Could not load calendar feed.");
      return;
    }

    const docJson = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
    const decoded = decodeFirestoreFields(docJson.fields);
    const rawEvents = Array.isArray(decoded.events) ? decoded.events : [];
    const events: SanitizedFeedEventLike[] = rawEvents
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
      .map((e) => ({
        uid: String(e.uid || ""),
        kind:
          e.kind === "exam" || e.kind === "session" ? e.kind : "class",
        title: String(e.title || "UniSphere Event"),
        date: String(e.date || ""),
        startTime: typeof e.startTime === "string" ? e.startTime : undefined,
        endTime: typeof e.endTime === "string" ? e.endTime : undefined,
        byDay: typeof e.byDay === "string" ? e.byDay : undefined,
        location: typeof e.location === "string" ? e.location : undefined,
        untilDate: typeof e.untilDate === "string" ? e.untilDate : undefined,
      }));

    const icsBody = generateIcsFromSanitizedFeedEvents(events);
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="unisphere.ics"');
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Pragma", "no-cache");
    res.status(200).send(icsBody);
  } catch {
    res.status(502).send("Could not generate calendar feed.");
  }
}
