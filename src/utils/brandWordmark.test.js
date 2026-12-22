import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GOOGLE_LETTER_COLOR_VARS,
  tokenizeBrandText,
} from "./brandWordmark.js";

describe("brandWordmark helpers", () => {
  it("exposes the 6-letter Google CSS variable sequence", () => {
    assert.equal(GOOGLE_LETTER_COLOR_VARS.length, 6);
    assert.deepEqual(GOOGLE_LETTER_COLOR_VARS, [
      "var(--brand-google-blue)",
      "var(--brand-google-red)",
      "var(--brand-google-yellow)",
      "var(--brand-google-blue)",
      "var(--brand-google-green)",
      "var(--brand-google-red)",
    ]);
  });

  it("matches exact brand names case-insensitively while preserving casing", () => {
    assert.deepEqual(tokenizeBrandText("Google"), [
      { type: "brand", brand: "google", text: "Google" },
    ]);
    assert.deepEqual(tokenizeBrandText("google"), [
      { type: "brand", brand: "google", text: "google" },
    ]);
    assert.deepEqual(tokenizeBrandText("Apple"), [
      { type: "brand", brand: "apple", text: "Apple" },
    ]);
    assert.deepEqual(tokenizeBrandText("APPLE"), [
      { type: "brand", brand: "apple", text: "APPLE" },
    ]);
    assert.deepEqual(tokenizeBrandText("Moodle"), [
      { type: "brand", brand: "moodle", text: "Moodle" },
    ]);
    assert.deepEqual(tokenizeBrandText("moodle"), [
      { type: "brand", brand: "moodle", text: "moodle" },
    ]);
  });

  it("splits compound labels into text and brand segments", () => {
    assert.deepEqual(tokenizeBrandText("Google Calendar"), [
      { type: "brand", brand: "google", text: "Google" },
      { type: "text", text: " Calendar" },
    ]);
    assert.deepEqual(tokenizeBrandText("Apple Calendar & iCal Feeds"), [
      { type: "brand", brand: "apple", text: "Apple" },
      { type: "text", text: " Calendar & iCal Feeds" },
    ]);
    assert.deepEqual(tokenizeBrandText("Connect Calendars & Moodle"), [
      { type: "text", text: "Connect Calendars & " },
      { type: "brand", brand: "moodle", text: "Moodle" },
    ]);
    assert.deepEqual(tokenizeBrandText("Choose Google & Apple"), [
      { type: "text", text: "Choose " },
      { type: "brand", brand: "google", text: "Google" },
      { type: "text", text: " & " },
      { type: "brand", brand: "apple", text: "Apple" },
    ]);
  });

  it("returns plain text or empty array for non-brand and empty inputs", () => {
    assert.deepEqual(tokenizeBrandText("Lectures"), [
      { type: "text", text: "Lectures" },
    ]);
    assert.deepEqual(tokenizeBrandText("Exams"), [
      { type: "text", text: "Exams" },
    ]);
    assert.deepEqual(tokenizeBrandText("Study sessions"), [
      { type: "text", text: "Study sessions" },
    ]);
    assert.deepEqual(tokenizeBrandText(""), []);
    assert.deepEqual(tokenizeBrandText(null), []);
    assert.deepEqual(tokenizeBrandText(undefined), []);
  });

  it("enforces word boundaries so partial words are not matched", () => {
    assert.deepEqual(tokenizeBrandText("pineapple"), [
      { type: "text", text: "pineapple" },
    ]);
    assert.deepEqual(tokenizeBrandText("googled"), [
      { type: "text", text: "googled" },
    ]);
    assert.deepEqual(tokenizeBrandText("moodle2"), [
      { type: "text", text: "moodle2" },
    ]);
  });
});
