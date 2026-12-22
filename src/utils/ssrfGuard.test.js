import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isPrivateOrReservedIp, validateExternalHttpsUrl } from "./ssrfGuard.js";

describe("ssrfGuard helpers", () => {
  it("normalizes webcal:// to https:// and allows valid public HTTPS URLs", () => {
    const webcal = validateExternalHttpsUrl("webcal://p123-caldav.icloud.com/published/2/abc");
    assert.equal(webcal.ok, true);
    if (webcal.ok) {
      assert.equal(webcal.url.startsWith("https://p123-caldav.icloud.com/"), true);
    }

    const moodle = validateExternalHttpsUrl("https://elearning.uniroma1.it/webservice");
    assert.equal(moodle.ok, true);
  });

  it("blocks non-HTTPS, credentials, localhost, internal suffixes, and IP literals", () => {
    assert.equal(validateExternalHttpsUrl("http://moodle.edu/feed.ics").ok, false);
    assert.equal(validateExternalHttpsUrl("https://user:pass@moodle.edu/feed.ics").ok, false);
    assert.equal(validateExternalHttpsUrl("https://localhost/feed.ics").ok, false);
    assert.equal(validateExternalHttpsUrl("https://moodle.local/feed.ics").ok, false);
    assert.equal(validateExternalHttpsUrl("https://169.254.169.254/latest/meta-data").ok, false);
    assert.equal(validateExternalHttpsUrl("https://127.0.0.1/feed.ics").ok, false);
    assert.equal(validateExternalHttpsUrl("https://[::1]/feed.ics").ok, false);
  });

  it("identifies private and reserved IPv4/IPv6 addresses", () => {
    assert.equal(isPrivateOrReservedIp("10.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("172.16.5.4"), true);
    assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("fc00::1"), true);
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  });
});
