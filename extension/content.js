(() => {
  const EXTENSION_MARKER = "yvqaInjected";
  const BUTTON_CLASS = "yvqa-analyze-button";
  let processedRenderers = new WeakSet();
  const activeRequests = new Map();
  const compareItems = new Map();
  let observer;
  let scanTimer;
  let modalRoot;

  const SELECTORS = [
    "ytd-video-renderer",
    "ytd-rich-item-renderer",
    "ytd-grid-video-renderer",
    "ytd-compact-video-renderer"
  ].join(",");

  start();

  function start() {
    scheduleScan(100);
    observer = new MutationObserver(() => scheduleScan(220));
    observer.observe(document.documentElement, { childList: true, subtree: true });

    // YouTube is a single-page application. Its action toolbar is often reused
    // when moving from one video to another, so remove the previous video's
    // extension control as soon as navigation starts.
    document.addEventListener("yt-navigate-start", () => {
      cleanupWatchPageButtons();
      closeModal();
    });

    document.addEventListener("yt-navigate-finish", () => {
      processedRenderers = new WeakSet();
      scheduleScan(300);
    });

    window.addEventListener("popstate", () => {
      cleanupWatchPageButtons();
      scheduleScan(300);
    });
  }

  function scheduleScan(delay = 150) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      injectSearchButtons();
      injectWatchPageButton();
    }, delay);
  }

  function injectSearchButtons() {
    document.querySelectorAll(SELECTORS).forEach((renderer) => {
      if (processedRenderers.has(renderer) || renderer.dataset[EXTENSION_MARKER] === "1") return;
      const video = findVideoInfo(renderer);
      if (!video) return;

      const host = renderer.querySelector("#meta, #details, #dismissible, ytd-video-meta-block") || renderer;
      if (host.querySelector(`.${BUTTON_CLASS}[data-video-id="${video.videoId}"]`)) return;

      const row = document.createElement("div");
      row.className = "yvqa-card-row";
      row.appendChild(createAnalyzeButton(video, "card"));
      host.appendChild(row);
      renderer.dataset[EXTENSION_MARKER] = "1";
      processedRenderers.add(renderer);
    });
  }

  function injectWatchPageButton() {
    const videoId = getVideoIdFromUrl(location.href);
    const isWatchPage = Boolean(videoId && location.pathname.startsWith("/watch"));

    if (!isWatchPage) {
      cleanupWatchPageButtons();
      return;
    }

    const actions = document.querySelector("ytd-watch-metadata #actions, #top-level-buttons-computed");
    if (!actions) return;

    // Keep exactly one watch-page button for the current video. YouTube can
    // preserve the same #actions element during SPA navigation, which caused
    // buttons from previously watched videos to accumulate.
    let currentButtonExists = false;
    document.querySelectorAll(".yvqa-watch-button-wrap").forEach((wrapper) => {
      const button = wrapper.querySelector(`.${BUTTON_CLASS}`);
      const belongsToCurrentVideo = button?.dataset.videoId === videoId;
      const isInsideCurrentActions = actions.contains(wrapper);

      if (belongsToCurrentVideo && isInsideCurrentActions && !currentButtonExists) {
        currentButtonExists = true;
        wrapper.dataset.videoId = videoId;
      } else {
        wrapper.remove();
      }
    });

    if (currentButtonExists) return;

    const title = document.querySelector("ytd-watch-metadata h1 yt-formatted-string, h1.title")?.textContent?.trim() || "Current video";
    const wrapper = document.createElement("div");
    wrapper.className = "yvqa-watch-button-wrap";
    wrapper.dataset.videoId = videoId;
    wrapper.appendChild(createAnalyzeButton({ videoId, title }, "watch"));
    actions.appendChild(wrapper);
  }

  function cleanupWatchPageButtons() {
    document.querySelectorAll(".yvqa-watch-button-wrap").forEach((wrapper) => wrapper.remove());
  }

  function createAnalyzeButton(video, placement) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `${BUTTON_CLASS} yvqa-${placement}`;
    button.dataset.videoId = video.videoId;
    button.dataset.videoTitle = video.title || "YouTube video";
    button.setAttribute("aria-label", `Run AI video analysis for ${video.title || "this video"}`);
    button.innerHTML = `${sparkIcon()}<span>AI Quality</span>`;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      analyzeFromButton(button, video);
    });
    return button;
  }

  async function analyzeFromButton(button, video) {
    const existing = activeRequests.get(video.videoId);
    if (existing) return;

    setButtonState(button, "loading");
    const request = sendMessage({
      type: "ANALYZE_VIDEO",
      payload: { videoId: video.videoId }
    });
    activeRequests.set(video.videoId, request);

    try {
      const response = await request;
      if (!response?.ok) throw response?.error || { message: "Unable to analyze the video." };
      updateAllButtons(video.videoId, response.result);
      showResultModal(response.result);
    } catch (error) {
      setButtonState(button, "error");
      showErrorModal(error);
    } finally {
      activeRequests.delete(video.videoId);
    }
  }

  function updateAllButtons(videoId, result) {
    document.querySelectorAll(`.${BUTTON_CLASS}[data-video-id="${videoId}"]`).forEach((button) => {
      const replacement = button.cloneNode(false);
      replacement.className = button.className;
      replacement.classList.remove("is-loading", "is-error");
      replacement.classList.add("has-score", scoreClass(result.score));
      replacement.dataset.videoId = videoId;
      replacement.dataset.videoTitle = result.video?.title || button.dataset.videoTitle || "YouTube video";
      replacement.setAttribute("aria-label", `Open quality analysis for ${replacement.dataset.videoTitle}`);
      replacement.innerHTML = `<span class="yvqa-mini-score">${result.score}</span><span>${result.label}</span>`;
      replacement.title = `${result.recommendation} Click for details.`;
      replacement.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        showResultModal(result);
      });
      button.replaceWith(replacement);
    });
  }

  function setButtonState(button, state) {
    button.classList.remove("is-loading", "is-error");
    if (state === "loading") {
      button.classList.add("is-loading");
      button.innerHTML = `<span class="yvqa-spinner"></span><span>Analyzing video</span>`;
    } else if (state === "error") {
      button.classList.add("is-error");
      button.innerHTML = `${warningIcon()}<span>Try again</span>`;
    }
  }

  function showResultModal(result) {
    closeModal();
    modalRoot = document.createElement("div");
    modalRoot.className = "yvqa-overlay";
    modalRoot.innerHTML = `
      <section class="yvqa-modal" role="dialog" aria-modal="true" aria-label="Video quality analysis">
        <header class="yvqa-modal-header">
          <div class="yvqa-brand">${sparkIcon()} <span>Video Quality Analyzer</span></div>
          <button class="yvqa-icon-button" data-action="close" aria-label="Close">${closeIcon()}</button>
        </header>
        <div class="yvqa-modal-body">
          <div class="yvqa-title-row">
            <div>
              <p class="yvqa-eyebrow">${escapeHtml(result.video?.channelTitle || "YouTube video")}</p>
              <h2>${escapeHtml(result.video?.title || "Video analysis")}</h2>
            </div>
            ${result.fromCache ? '<span class="yvqa-cache-badge">Cached</span>' : ""}
          </div>

          <div class="yvqa-hero-grid">
            <div class="yvqa-score-card ${scoreClass(result.score)}">
              <div class="yvqa-gauge" style="--score:${result.score}">
                <div><strong>${result.score}</strong><span>/100</span></div>
              </div>
              <div>
                <h3>${escapeHtml(result.label)}</h3>
                <p>Quality score</p>
              </div>
            </div>
            <div class="yvqa-summary-card">
              <div class="yvqa-confidence"><span>Confidence</span><strong>${escapeHtml(result.confidence)}</strong></div>
              <p>${escapeHtml(result.recommendation)}</p>
              <div class="yvqa-stat-line">
                <span>${numberFormat(result.stats.commentsAnalyzed)} meaningful comments</span>
                <span>${result.reliabilityScore}% evidence reliability</span>
              </div>
            </div>
          </div>

          ${result.summary ? `<div class="yvqa-section yvqa-ai-summary"><h3>AI summary</h3><p>${escapeHtml(result.summary)}</p>${result.intendedAudience ? `<small><strong>Best suited for:</strong> ${escapeHtml(result.intendedAudience)}</small>` : ""}</div>` : ""}

          <div class="yvqa-section">
            <h3>Score breakdown</h3>
            <div class="yvqa-dimensions">
              ${Object.values(result.dimensions).map((dimension) => dimensionRow(dimension)).join("")}
            </div>
          </div>

          <div class="yvqa-two-column">
            <div class="yvqa-list-card positive">
              <h3>${checkIcon()} What viewers liked</h3>
              ${renderList(result.positives, "No strong positive theme was detected.")}
            </div>
            <div class="yvqa-list-card negative">
              <h3>${warningIcon()} Concerns found</h3>
              ${renderList(result.concerns, "No repeated concern was detected.")}
            </div>
          </div>

          ${renderTimestampFindings(result.timestampFindings)}
          ${renderLimitations(result.limitations, result.fallbackReason)}

          <div class="yvqa-method-note">
            <strong>How this score was calculated</strong>
            <p>The secure backend combines Gemini analysis of the public video's audio and sampled visuals with multilingual comment analysis and deterministic weighted scoring. It is an AI estimate, not proof that every claim is factually correct.</p>
          </div>
        </div>
        <footer class="yvqa-modal-footer">
          <button class="yvqa-secondary" data-action="compare">${compareIcon()} Add to comparison</button>
          <button class="yvqa-secondary" data-action="refresh">Refresh analysis</button>
          <button class="yvqa-primary" data-action="close">Done</button>
        </footer>
      </section>
    `;

    document.body.appendChild(modalRoot);
    document.documentElement.classList.add("yvqa-no-scroll");

    modalRoot.addEventListener("click", async (event) => {
      const timestampButton = event.target.closest("[data-timestamp]");
      if (timestampButton) {
        seekVideo(timestampButton.dataset.timestamp);
        return;
      }
      if (event.target === modalRoot || event.target.closest('[data-action="close"]')) {
        closeModal();
        return;
      }
      if (event.target.closest('[data-action="compare"]')) {
        addToComparison(result);
        return;
      }
      if (event.target.closest('[data-action="refresh"]')) {
        const refreshButton = event.target.closest("button");
        refreshButton.disabled = true;
        refreshButton.textContent = "Refreshing…";
        const response = await sendMessage({
          type: "ANALYZE_VIDEO",
          payload: { videoId: result.video.id, forceRefresh: true }
        });
        if (response?.ok) {
          updateAllButtons(result.video.id, response.result);
          showResultModal(response.result);
        } else {
          showErrorModal(response?.error || { message: "Refresh failed." });
        }
      }
    });
  }

  function showErrorModal(error) {
    closeModal();
    const needsSettings = ["BACKEND_URL_MISSING", "BACKEND_OFFLINE", "BACKEND_NOT_CONFIGURED", "BACKEND_UNHEALTHY", "UNAUTHORIZED_EXTENSION"].includes(error?.code) || /backend|api key|token/i.test(error?.message || "");
    modalRoot = document.createElement("div");
    modalRoot.className = "yvqa-overlay";
    modalRoot.innerHTML = `
      <section class="yvqa-modal yvqa-error-modal" role="dialog" aria-modal="true">
        <header class="yvqa-modal-header">
          <div class="yvqa-brand">${warningIcon()} <span>Analysis unavailable</span></div>
          <button class="yvqa-icon-button" data-action="close" aria-label="Close">${closeIcon()}</button>
        </header>
        <div class="yvqa-modal-body">
          <div class="yvqa-error-box">
            <h2>Could not analyze this video</h2>
            <p>${escapeHtml(error?.message || "Something went wrong while analyzing comments.")}</p>
          </div>
        </div>
        <footer class="yvqa-modal-footer">
          ${needsSettings ? '<button class="yvqa-primary" data-action="settings">Open settings</button>' : ""}
          <button class="yvqa-secondary" data-action="close">Close</button>
        </footer>
      </section>
    `;
    document.body.appendChild(modalRoot);
    document.documentElement.classList.add("yvqa-no-scroll");
    modalRoot.addEventListener("click", (event) => {
      if (event.target === modalRoot || event.target.closest('[data-action="close"]')) closeModal();
      if (event.target.closest('[data-action="settings"]')) chrome.runtime.openOptionsPage();
    });
  }


  function renderTimestampFindings(findings) {
    if (!findings?.length) return "";
    return `<div class="yvqa-section yvqa-timestamps"><h3>Timestamp findings</h3><div class="yvqa-timestamp-list">${findings.map((item) => `<article class="${item.type === "concern" ? "concern" : "strength"}"><button type="button" data-timestamp="${escapeHtml(item.timestamp)}">${escapeHtml(item.timestamp)}</button><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div></article>`).join("")}</div></div>`;
  }

  function renderLimitations(limitations, fallbackReason) {
    const items = [...new Set([...(limitations || []), fallbackReason].filter(Boolean))];
    return items.length ? `<div class="yvqa-section yvqa-limitations"><h3>Limitations</h3>${renderList(items, "")}</div>` : "";
  }

  function seekVideo(timestamp) {
    const video = document.querySelector("video");
    if (!video) return;
    const parts = String(timestamp || "").split(":").map(Number);
    if (!parts.length || parts.some((part) => !Number.isFinite(part))) return;
    let seconds = 0;
    for (const part of parts) seconds = seconds * 60 + part;
    video.currentTime = seconds;
    video.play().catch(() => {});
    closeModal();
  }

  function addToComparison(result) {
    compareItems.set(result.video.id, result);
    closeModal();
    renderCompareTray();
  }

  function renderCompareTray() {
    document.querySelector(".yvqa-compare-tray")?.remove();
    const tray = document.createElement("aside");
    tray.className = "yvqa-compare-tray";
    tray.innerHTML = `
      <div class="yvqa-compare-header">
        <strong>Video comparison</strong>
        <button class="yvqa-icon-button" data-close>${closeIcon()}</button>
      </div>
      <div class="yvqa-compare-list">
        ${[...compareItems.values()].map((item) => `
          <article>
            <span class="yvqa-compare-score ${scoreClass(item.score)}">${item.score}</span>
            <div><strong>${escapeHtml(item.video.title)}</strong><small>${escapeHtml(item.label)} · ${escapeHtml(item.confidence)} confidence</small></div>
            <button data-remove="${item.video.id}" aria-label="Remove">${closeIcon()}</button>
          </article>
        `).join("")}
      </div>
      <div class="yvqa-compare-footer">
        <span>${compareItems.size} selected</span>
        <button class="yvqa-primary" data-show-comparison ${compareItems.size < 2 ? "disabled" : ""}>Compare now</button>
      </div>
    `;
    document.body.appendChild(tray);
    tray.querySelector("[data-close]").addEventListener("click", () => tray.remove());
    tray.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", () => {
      compareItems.delete(button.dataset.remove);
      renderCompareTray();
    }));
    tray.querySelector("[data-show-comparison]")?.addEventListener("click", showComparisonModal);
  }

  function showComparisonModal() {
    const items = [...compareItems.values()].sort((a, b) => b.score - a.score);
    if (items.length < 2) return;
    closeModal();
    modalRoot = document.createElement("div");
    modalRoot.className = "yvqa-overlay";
    modalRoot.innerHTML = `
      <section class="yvqa-modal yvqa-comparison-modal" role="dialog" aria-modal="true">
        <header class="yvqa-modal-header">
          <div class="yvqa-brand">${compareIcon()} <span>Video comparison</span></div>
          <button class="yvqa-icon-button" data-action="close">${closeIcon()}</button>
        </header>
        <div class="yvqa-modal-body">
          <div class="yvqa-winner">
            <span>Best comment evidence</span>
            <h2>${escapeHtml(items[0].video.title)}</h2>
            <p>${escapeHtml(items[0].recommendation)}</p>
          </div>
          <div class="yvqa-comparison-table-wrap">
            <table class="yvqa-comparison-table">
              <thead><tr><th>Video</th><th>Overall</th><th>Usefulness</th><th>Clarity</th><th>Freshness</th><th>Confidence</th></tr></thead>
              <tbody>${items.map((item) => `
                <tr>
                  <td>${escapeHtml(item.video.title)}</td>
                  <td><strong>${item.score}</strong></td>
                  <td>${item.dimensions.usefulness.score}</td>
                  <td>${item.dimensions.clarity.score}</td>
                  <td>${item.dimensions.freshness.score}</td>
                  <td>${escapeHtml(item.confidence)}</td>
                </tr>
              `).join("")}</tbody>
            </table>
          </div>
        </div>
        <footer class="yvqa-modal-footer"><button class="yvqa-primary" data-action="close">Done</button></footer>
      </section>
    `;
    document.body.appendChild(modalRoot);
    document.documentElement.classList.add("yvqa-no-scroll");
    modalRoot.addEventListener("click", (event) => {
      if (event.target === modalRoot || event.target.closest('[data-action="close"]')) closeModal();
    });
  }

  function closeModal() {
    modalRoot?.remove();
    modalRoot = null;
    document.documentElement.classList.remove("yvqa-no-scroll");
  }

  function findVideoInfo(renderer) {
    const link = [...renderer.querySelectorAll('a[href*="/watch?v="]')]
      .find((anchor) => getVideoIdFromUrl(anchor.href));
    if (!link) return null;
    const videoId = getVideoIdFromUrl(link.href);
    const titleNode = renderer.querySelector("#video-title, a#video-title-link, h3 a, yt-formatted-string#video-title");
    const title = titleNode?.getAttribute("title") || titleNode?.textContent?.trim() || "YouTube video";
    return { videoId, title };
  }

  function getVideoIdFromUrl(url) {
    try {
      const parsed = new URL(url, location.origin);
      const id = parsed.searchParams.get("v");
      return /^[a-zA-Z0-9_-]{11}$/.test(id || "") ? id : null;
    } catch {
      return null;
    }
  }

  function dimensionRow(dimension) {
    return `
      <div class="yvqa-dimension-row">
        <div><span>${escapeHtml(dimension.label)}</span><strong>${dimension.score}</strong></div>
        <div class="yvqa-progress"><span style="width:${dimension.score}%"></span></div>
      </div>
    `;
  }

  function renderList(items, fallback) {
    if (!items?.length) return `<p class="yvqa-empty">${escapeHtml(fallback)}</p>`;
    return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }

  function scoreClass(score) {
    if (score >= 85) return "score-excellent";
    if (score >= 70) return "score-good";
    if (score >= 55) return "score-average";
    if (score >= 40) return "score-weak";
    return "score-poor";
  }

  function numberFormat(value) {
    return new Intl.NumberFormat().format(Number(value || 0));
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(response);
      });
    });
  }

  function sparkIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.6 5.1L19 9l-5.4 1.9L12 16l-1.6-5.1L5 9l5.4-1.9L12 2zm6.5 12l.9 2.6L22 17.5l-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z"/></svg>';
  }
  function warningIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L1.8 20h20.4L12 3zm1 13h-2v2h2v-2zm0-6h-2v5h2v-5z"/></svg>';
  }
  function checkIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 16.2L4.9 12l-1.4 1.4 5.7 5.7L21 7.3l-1.4-1.4z"/></svg>';
  }
  function closeIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>';
  }
  function compareIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3H5a2 2 0 0 0-2 2v14h7V3zm-2 14H5V5h3v12zm11-8h-7v10a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2V11a2 2 0 0 0-2-2zm0 10h-5v-8h5v8z"/></svg>';
  }
})();
