(function () {
  var statusEl = document.getElementById("status");
  var payloadEl = document.getElementById("unisphere-gcal-oauth-payload");
  if (!payloadEl || !payloadEl.textContent) return;

  var data;
  try {
    data = JSON.parse(payloadEl.textContent);
  } catch (_e) {
    if (statusEl) {
      statusEl.textContent = "Could not parse Google Calendar authorization response.";
    }
    return;
  }

  var payload = (data && data.payload) || {};
  if (statusEl) {
    statusEl.textContent = payload.ok
      ? "Google Calendar connected. Returning to UniSphere…"
      : payload.error || "Could not connect Google Calendar.";
  }

  if (
    data &&
    typeof data.targetOrigin === "string" &&
    data.targetOrigin &&
    window.opener &&
    typeof window.opener.postMessage === "function"
  ) {
    try {
      window.opener.postMessage(
        Object.assign({ type: "unisphere-gcal-oauth-result" }, payload),
        data.targetOrigin
      );
      window.close();
      return;
    } catch (_err) {
      // Fall through to same-tab storage fallback
    }
  }

  if (payload.ok) {
    try {
      window.sessionStorage.setItem(
        "unisphere_gcal_oauth_pending",
        JSON.stringify(payload)
      );
    } catch (_err) {
      // Ignore storage failures
    }
    window.location.replace("/pages/dashboard.html");
  }
})();
