(function () {
  const THEME_KEY = "mentux-theme";
  const VIEW_TITLES = {
    overview: "Account home",
    terminal: "Terminal",
    analytics: "Detailed analytics",
    services: "Services",
    processes: "Process manager",
    files: "Files",
    logs: "Logs",
    users: "Users",
    backups: "Backups",
    network: "Network",
    deployment: "Deployment",
    databases: "Databases",
    monitoring: "Monitoring",
    security: "Security",
    automation: "Automation",
    containers: "Containers",
    updates: "Updates",
    api: "API",
    settings: "Settings"
  };

  const state = {
    user: null,
    socket: null,
    terminal: null,
    fitAddon: null,
    activeSessionId: null,
    smartCopyMode: true,
    pendingPaste: "",
    activeView: "overview",
    theme: "light",
    currentFilePath: "",
    selectedService: "",
    currentLogEntries: [],
    charts: {},
    latestMetrics: null,
    metricSeries: {
      cpu: [],
      memory: [],
      diskRead: [],
      diskWrite: [],
      labels: []
    },
    hideRootProcesses: true,
    processIntervalId: null,
    sessionIntervalId: null,
    typewriters: new Map(),
    dialogResolver: null
  };

  const elements = {
    body: document.body,
    loginView: document.getElementById("login-view"),
    appView: document.getElementById("app-view"),
    loginForm: document.getElementById("login-form"),
    loginError: document.getElementById("login-error"),
    sidebarUser: document.getElementById("sidebar-user"),
    sessionMeta: document.getElementById("session-meta"),
    pageTitle: document.getElementById("page-title"),
    logoutButton: document.getElementById("logout-button"),
    globalSearchButton: document.getElementById("global-search-button"),
    newSessionButton: document.getElementById("new-session-button"),
    terminalNewSessionButton: document.getElementById("terminal-new-session-button"),
    attachTmuxButton: document.getElementById("attach-tmux-button"),
    rootSessionButton: document.getElementById("root-session-button"),
    navButtons: Array.from(document.querySelectorAll("[data-view-target]")),
    jumpButtons: Array.from(document.querySelectorAll("[data-view-jump]")),
    viewPanels: Array.from(document.querySelectorAll(".view-panel")),
    sessionList: document.getElementById("session-list"),
    terminalSessionList: document.getElementById("terminal-session-list"),
    serviceTable: document.getElementById("service-table"),
    bootstrapSystemButton: document.getElementById("bootstrap-system-button"),
    bootstrapWarning: document.getElementById("bootstrap-warning"),
    bootstrapToolingList: document.getElementById("bootstrap-tooling-list"),
    processTable: document.getElementById("process-table"),
    terminalContainer: document.getElementById("terminal-container"),
    terminalStatus: document.getElementById("terminal-status"),
    cpuStat: document.getElementById("cpu-stat"),
    memoryStat: document.getElementById("memory-stat"),
    diskStat: document.getElementById("disk-stat"),
    overviewCpu: document.getElementById("overview-cpu"),
    overviewMemory: document.getElementById("overview-memory"),
    overviewDisk: document.getElementById("overview-disk"),
    uptimeStat: document.getElementById("uptime-stat"),
    quickStatus: document.getElementById("quick-status"),
    onlineServicesStat: document.getElementById("online-services-stat"),
    overviewPortsStat: document.getElementById("overview-ports-stat"),
    overviewAlerts: document.getElementById("overview-alerts"),
    memoryDetail: document.getElementById("memory-detail"),
    loadStat: document.getElementById("load-stat"),
    processScope: document.getElementById("process-scope"),
    copyModeToggle: document.getElementById("copy-mode-toggle"),
    settingsCopyModeToggle: document.getElementById("settings-copy-mode-toggle"),
    rootProcessFilterToggle: document.getElementById("root-process-filter-toggle"),
    settingsRootProcessFilterToggle: document.getElementById("settings-root-process-filter-toggle"),
    restartPanelButton: document.getElementById("restart-panel-button"),
    restartWarning: document.getElementById("restart-warning"),
    restartStatus: document.getElementById("restart-status"),
    themeInputs: Array.from(document.querySelectorAll('input[name="theme"]')),
    ipv4List: document.getElementById("ipv4-list"),
    ipv6List: document.getElementById("ipv6-list"),
    portList: document.getElementById("port-list"),
    filePath: document.getElementById("file-path"),
    fileList: document.getElementById("file-list"),
    fileEditorTitle: document.getElementById("file-editor-title"),
    fileEditor: document.getElementById("file-editor"),
    saveFileButton: document.getElementById("save-file-button"),
    fileUpButton: document.getElementById("file-up-button"),
    fileUploadInput: document.getElementById("file-upload-input"),
    fileUploadButton: document.getElementById("file-upload-button"),
    newFolderButton: document.getElementById("new-folder-button"),
    downloadFileButton: document.getElementById("download-file-button"),
    chmodFileButton: document.getElementById("chmod-file-button"),
    zipFileButton: document.getElementById("zip-file-button"),
    unzipFileButton: document.getElementById("unzip-file-button"),
    logList: document.getElementById("log-list"),
    logSearchInput: document.getElementById("log-search-input"),
    auditLogButton: document.getElementById("audit-log-button"),
    serviceLogButton: document.getElementById("service-log-button"),
    logSourceLabel: document.getElementById("log-source-label"),
    addUserButton: document.getElementById("add-user-button"),
    userList: document.getElementById("user-list"),
    auditList: document.getElementById("audit-list"),
    backupList: document.getElementById("backup-list"),
    createBackupButton: document.getElementById("create-backup-button"),
    deploymentTemplates: document.getElementById("deployment-templates"),
    deploymentEnvFiles: document.getElementById("deployment-env-files"),
    deploymentWarning: document.getElementById("deployment-warning"),
    deploymentTooling: document.getElementById("deployment-tooling"),
    databasesWarning: document.getElementById("databases-warning"),
    databaseTools: document.getElementById("database-tools"),
    monitoringWarning: document.getElementById("monitoring-warning"),
    saveMonitoringButton: document.getElementById("save-monitoring-button"),
    alertEmail: document.getElementById("alert-email"),
    alertDiscord: document.getElementById("alert-discord"),
    alertWebhook: document.getElementById("alert-webhook"),
    alertCpu: document.getElementById("alert-cpu"),
    alertMemory: document.getElementById("alert-memory"),
    alertDisk: document.getElementById("alert-disk"),
    monitoringTimeline: document.getElementById("monitoring-timeline"),
    securityWarning: document.getElementById("security-warning"),
    saveSecurityButton: document.getElementById("save-security-button"),
    allowListInput: document.getElementById("allow-list-input"),
    denyListInput: document.getElementById("deny-list-input"),
    sshKeyList: document.getElementById("ssh-key-list"),
    loginHistoryList: document.getElementById("login-history-list"),
    firewallStatus: document.getElementById("firewall-status"),
    reverseProxyStatus: document.getElementById("reverse-proxy-status"),
    certificateStatus: document.getElementById("certificate-status"),
    automationWarning: document.getElementById("automation-warning"),
    saveCronButton: document.getElementById("save-cron-button"),
    cronEditor: document.getElementById("cron-editor"),
    containersWarning: document.getElementById("containers-warning"),
    dockerContainers: document.getElementById("docker-containers"),
    dockerImages: document.getElementById("docker-images"),
    dockerVolumes: document.getElementById("docker-volumes"),
    dockerNetworks: document.getElementById("docker-networks"),
    updatesWarning: document.getElementById("updates-warning"),
    updatesList: document.getElementById("updates-list"),
    panelUpdateStatus: document.getElementById("panel-update-status"),
    apiWarning: document.getElementById("api-warning"),
    createApiTokenButton: document.getElementById("create-api-token-button"),
    apiTokenList: document.getElementById("api-token-list"),
    healthCheckList: document.getElementById("health-check-list"),
    pasteModal: document.getElementById("paste-modal"),
    pastePreview: document.getElementById("paste-preview"),
    confirmPasteButton: document.getElementById("confirm-paste-button"),
    cancelPasteButton: document.getElementById("cancel-paste-button"),
    rootModal: document.getElementById("root-modal"),
    rootPassword: document.getElementById("root-password"),
    confirmRootButton: document.getElementById("confirm-root-button"),
    cancelRootButton: document.getElementById("cancel-root-button"),
    tmuxModal: document.getElementById("tmux-modal"),
    tmuxSessionList: document.getElementById("tmux-session-list"),
    cancelTmuxButton: document.getElementById("cancel-tmux-button"),
    dialogModal: document.getElementById("dialog-modal"),
    dialogTitle: document.getElementById("dialog-title"),
    dialogMessage: document.getElementById("dialog-message"),
    dialogForm: document.getElementById("dialog-form"),
    dialogFields: document.getElementById("dialog-fields"),
    dialogCancelButton: document.getElementById("dialog-cancel-button"),
    dialogConfirmButton: document.getElementById("dialog-confirm-button"),
    toastRoot: document.getElementById("toast-root")
  };

  function showToast(message, level = "info") {
    const item = document.createElement("div");
    item.className = `toast ${level}`;
    item.textContent = message;
    elements.toastRoot.appendChild(item);
    window.setTimeout(() => item.remove(), 4000);
  }

  function getErrorMessage(error, fallback = "Request failed") {
    if (error && typeof error === "object" && "message" in error && error.message) {
      return String(error.message);
    }

    if (typeof error === "string" && error) {
      return error;
    }

    return fallback;
  }

  function setDisabled(button, disabled, label) {
    if (!button) {
      return;
    }

    button.disabled = Boolean(disabled);
    button.title = disabled ? label || "" : "";
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "Request failed");
    }

    return response.json();
  }

  function getThemePalette() {
    const css = getComputedStyle(document.documentElement);
    return {
      text: css.getPropertyValue("--chart-text").trim(),
      grid: css.getPropertyValue("--grid").trim(),
      cpu: css.getPropertyValue("--accent").trim(),
      memory: "#22c55e",
      diskRead: "#0ea5e9",
      diskWrite: "#8b5cf6"
    };
  }

  function syncThemeControls() {
    elements.themeInputs.forEach((input) => {
      input.checked = input.value === state.theme;
    });
  }

  function syncCopyModeControls() {
    [elements.copyModeToggle, elements.settingsCopyModeToggle].forEach((toggle) => {
      toggle.classList.toggle("on", state.smartCopyMode);
      toggle.setAttribute("aria-pressed", String(state.smartCopyMode));
    });
  }

  function syncRootProcessFilterControls() {
    [elements.rootProcessFilterToggle, elements.settingsRootProcessFilterToggle].forEach((toggle) => {
      toggle.classList.toggle("on", state.hideRootProcesses);
      toggle.setAttribute("aria-pressed", String(state.hideRootProcesses));
    });
  }

  function applyTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    elements.body.setAttribute("data-theme", state.theme);
    localStorage.setItem(THEME_KEY, state.theme);
    syncThemeControls();
    updateChartTheme();
    updateTerminalTheme();
  }

  function clearTypewriter(target) {
    const existing = state.typewriters.get(target);
    if (existing) {
      window.clearTimeout(existing);
      state.typewriters.delete(target);
    }
    target.dataset.typing = "false";
  }

  function typeText(target, text, speed = 24) {
    clearTypewriter(target);
    target.dataset.typing = "true";
    let index = 0;

    function step() {
      target.textContent = text.slice(0, index);
      if (index < text.length) {
        index += 1;
        const timer = window.setTimeout(step, speed);
        state.typewriters.set(target, timer);
        return;
      }

      target.innerHTML = `${escapeHtml(text)}<span class="type-cursor">|</span>`;
      target.dataset.typing = "done";
      state.typewriters.delete(target);
    }

    step();
  }

  function setActiveView(viewName) {
    const view = VIEW_TITLES[viewName] ? viewName : "overview";
    state.activeView = view;
    elements.pageTitle.dataset.titleBase = VIEW_TITLES[view];
    typeText(elements.pageTitle, VIEW_TITLES[view], 18);

    elements.navButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.viewTarget === view);
    });

    elements.viewPanels.forEach((panel) => {
      panel.classList.toggle("active", panel.id === `view-${view}`);
    });

    if (view === "terminal") {
      window.setTimeout(resizeTerminal, 40);
    }
  }

  function setAuthenticated(user, tmuxAvailable) {
    state.user = user;
    elements.loginView.classList.add("hidden");
    elements.appView.classList.remove("hidden");
    elements.sidebarUser.textContent = user.username;
    elements.sessionMeta.textContent = tmuxAvailable
      ? "tmux persistence enabled"
      : "tmux unavailable, sessions are ephemeral";
  }

  function setLoggedOut() {
    state.user = null;
    state.activeSessionId = null;
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    if (state.processIntervalId) {
      window.clearInterval(state.processIntervalId);
      state.processIntervalId = null;
    }
    if (state.sessionIntervalId) {
      window.clearInterval(state.sessionIntervalId);
      state.sessionIntervalId = null;
    }
    elements.appView.classList.add("hidden");
    elements.loginView.classList.remove("hidden");
  }

  function getTerminalTheme() {
    return {
      background: getComputedStyle(document.documentElement).getPropertyValue("--terminal-bg").trim(),
      foreground: getComputedStyle(document.documentElement).getPropertyValue("--terminal-fg").trim(),
      cursor: getComputedStyle(document.documentElement).getPropertyValue("--terminal-cursor").trim()
    };
  }

  function initTerminal() {
    state.terminal = new window.Terminal({
      cursorBlink: true,
      fontFamily: '"SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: 14,
      theme: getTerminalTheme(),
      scrollback: 5000
    });
    state.fitAddon = new window.FitAddon.FitAddon();
    state.terminal.loadAddon(state.fitAddon);
    state.terminal.open(elements.terminalContainer);
    state.fitAddon.fit();

    state.terminal.onData((data) => {
      if (!state.activeSessionId || !state.socket) {
        return;
      }
      state.socket.emit("terminal:input", { sessionId: state.activeSessionId, data });
    });

    state.terminal.attachCustomKeyEventHandler((event) => {
      const key = event.key.toLowerCase();
      const hasModifier = event.ctrlKey || event.metaKey;
      const hasSelection = Boolean(state.terminal?.getSelection());

      if (!hasModifier || key !== "c") {
        return true;
      }

      if (!state.smartCopyMode) {
        if (state.activeSessionId && state.socket) {
          state.socket.emit("terminal:input", {
            sessionId: state.activeSessionId,
            data: "\u0003"
          });
        }
        return false;
      }

      if (hasSelection) {
        navigator.clipboard.writeText(state.terminal.getSelection()).catch(() => {});
      } else if (state.activeSessionId && state.socket) {
        state.socket.emit("terminal:input", {
          sessionId: state.activeSessionId,
          data: "\u0003"
        });
      }

      return false;
    });

    state.terminal.focus();
    window.addEventListener("resize", resizeTerminal);
  }

  function updateTerminalTheme() {
    if (!state.terminal) {
      return;
    }
    state.terminal.options.theme = getTerminalTheme();
    state.terminal.refresh(0, state.terminal.rows - 1);
  }

  function resizeTerminal() {
    if (!state.fitAddon || !state.terminal) {
      return;
    }

    state.fitAddon.fit();
    if (state.activeSessionId && state.socket) {
      state.socket.emit("terminal:resize", {
        sessionId: state.activeSessionId,
        cols: state.terminal.cols,
        rows: state.terminal.rows
      });
    }
  }

  function sendPaste(text) {
    if (!state.socket || !state.activeSessionId) {
      return;
    }
    state.socket.emit("terminal:input", { sessionId: state.activeSessionId, data: text });
  }

  function hidePasteModal() {
    state.pendingPaste = "";
    elements.pasteModal.classList.add("hidden");
  }

  function showTmuxModal(sessions) {
    if (!elements.tmuxModal || !elements.tmuxSessionList) {
      return;
    }

    elements.tmuxSessionList.innerHTML = sessions.length
      ? sessions
          .map(
            (item) => `
              <button type="button" class="session-card" data-tmux-session-name="${escapeHtml(item.name)}">
                <div class="session-card-head">
                  <strong>${escapeHtml(item.name)}</strong>
                  <span class="session-badge">${item.managed ? "panel" : "tmux"}</span>
                </div>
                <p class="muted-copy">${item.createdAt ? new Date(item.createdAt).toLocaleString() : "Session available"}</p>
              </button>
            `
          )
          .join("")
      : '<p class="muted-copy">No tmux sessions detected.</p>';

    elements.tmuxSessionList.querySelectorAll("[data-tmux-session-name]").forEach((button) => {
      button.addEventListener("click", async () => {
        const sessionName = button.dataset.tmuxSessionName;
        try {
          const terminalPayload = await request("/api/terminals/tmux", {
            method: "POST",
            body: JSON.stringify({ sessionName })
          });
          hideTmuxModal();
          await refreshSessions();
          attachSession(terminalPayload.terminal.id);
          setActiveView("terminal");
          showToast(`Attached tmux session ${sessionName}`);
        } catch (error) {
          showToast(getErrorMessage(error), "error");
        }
      });
    });

    elements.tmuxModal.classList.remove("hidden");
  }

  function hideTmuxModal() {
    if (!elements.tmuxModal || !elements.tmuxSessionList) {
      return;
    }

    elements.tmuxSessionList.innerHTML = "";
    elements.tmuxModal.classList.add("hidden");
  }

  function renderDialogFields(fields) {
    if (!elements.dialogFields) {
      return;
    }

    elements.dialogFields.innerHTML = (fields || [])
      .map((field, index) => {
        if (field.type === "checkbox") {
          return `
            <label class="dialog-checkbox">
              <input
                type="checkbox"
                name="${escapeHtml(field.name)}"
                ${field.value ? "checked" : ""}
              />
              <span>${escapeHtml(field.label || field.name)}</span>
            </label>
          `;
        }

        if (field.type === "select") {
          return `
            <label class="field">
              <span>${escapeHtml(field.label || field.name)}</span>
              <select name="${escapeHtml(field.name)}" class="dialog-input ${index === 0 ? "dialog-primary-input" : ""}">
                ${(field.options || [])
                  .map(
                    (option) => `
                      <option value="${escapeHtml(option.value)}" ${option.value === field.value ? "selected" : ""}>
                        ${escapeHtml(option.label)}
                      </option>
                    `
                  )
                  .join("")}
              </select>
            </label>
          `;
        }

        return `
          <label class="field">
            <span>${escapeHtml(field.label || field.name)}</span>
            <input
              name="${escapeHtml(field.name)}"
              type="${escapeHtml(field.type || "text")}"
              class="dialog-input ${index === 0 ? "dialog-primary-input" : ""}"
              value="${escapeHtml(field.value ?? "")}"
              placeholder="${escapeHtml(field.placeholder || "")}"
              ${field.required === false ? "" : "required"}
            />
          </label>
        `;
      })
      .join("");
  }

  function closeDialog(result = null) {
    if (elements.dialogModal) {
      elements.dialogModal.classList.add("hidden");
    }
    if (elements.dialogFields) {
      elements.dialogFields.innerHTML = "";
    }

    const resolver = state.dialogResolver;
    state.dialogResolver = null;
    if (resolver) {
      resolver(result);
    }
  }

  function openDialog(options = {}) {
    const {
      title = "Dialog",
      message = "",
      confirmLabel = "Confirm",
      cancelLabel = "Cancel",
      fields = [],
      danger = false
    } = options;

    if (!elements.dialogModal) {
      return Promise.resolve(null);
    }

    if (state.dialogResolver) {
      closeDialog(null);
    }

    elements.dialogTitle.textContent = title;
    elements.dialogMessage.textContent = message;
    elements.dialogConfirmButton.textContent = confirmLabel;
    elements.dialogCancelButton.textContent = cancelLabel;
    elements.dialogConfirmButton.classList.toggle("danger-button", danger);
    renderDialogFields(fields);
    elements.dialogModal.classList.remove("hidden");

    window.setTimeout(() => {
      const focusTarget =
        elements.dialogFields.querySelector(".dialog-primary-input") || elements.dialogConfirmButton;
      focusTarget?.focus();
      if (focusTarget?.select) {
        focusTarget.select();
      }
    }, 20);

    return new Promise((resolve) => {
      state.dialogResolver = resolve;
    });
  }

  async function confirmDialog(title, message, options = {}) {
    const result = await openDialog({
      title,
      message,
      confirmLabel: options.confirmLabel || "Confirm",
      cancelLabel: options.cancelLabel || "Cancel",
      danger: Boolean(options.danger),
      fields: []
    });
    return Boolean(result);
  }

  async function promptDialog(title, message, options = {}) {
    const result = await openDialog({
      title,
      message,
      confirmLabel: options.confirmLabel || "Save",
      cancelLabel: options.cancelLabel || "Cancel",
      fields: [
        {
          name: "value",
          label: options.label || "Value",
          type: options.type || "text",
          value: options.value ?? "",
          placeholder: options.placeholder || "",
          required: options.required !== false
        }
      ]
    });
    return result ? String(result.value ?? "") : null;
  }

  async function formDialog(title, message, fields, options = {}) {
    return openDialog({
      title,
      message,
      confirmLabel: options.confirmLabel || "Save",
      cancelLabel: options.cancelLabel || "Cancel",
      danger: Boolean(options.danger),
      fields
    });
  }

  function showRootModal() {
    elements.rootPassword.value = "";
    elements.rootModal.classList.remove("hidden");
    elements.rootPassword.focus();
  }

  function hideRootModal() {
    elements.rootPassword.value = "";
    elements.rootModal.classList.add("hidden");
  }

  function buildChart(canvasId, color, formatter) {
    const palette = getThemePalette();
    return new Chart(document.getElementById(canvasId), {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            data: [],
            borderColor: color,
            borderWidth: 2,
            tension: 0.25,
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            display: false,
            grid: { color: palette.grid }
          },
          y: {
            grid: { color: palette.grid },
            ticks: {
              color: palette.text,
              callback: formatter
            }
          }
        }
      }
    });
  }

  function initCharts() {
    const palette = getThemePalette();
    state.charts.cpu = buildChart("cpu-chart", palette.cpu, (value) => `${value}%`);
    state.charts.memory = buildChart("memory-chart", palette.memory, (value) => `${value}%`);
    state.charts.disk = new Chart(document.getElementById("disk-chart"), {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            data: [],
            borderColor: palette.diskRead,
            borderWidth: 2,
            tension: 0.25,
            pointRadius: 0,
            label: "Read"
          },
          {
            data: [],
            borderColor: palette.diskWrite,
            borderWidth: 2,
            tension: 0.25,
            pointRadius: 0,
            label: "Write"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: palette.text }
          }
        },
        scales: {
          x: {
            display: false,
            grid: { color: palette.grid }
          },
          y: {
            grid: { color: palette.grid },
            ticks: {
              color: palette.text,
              callback: (value) => `${value} MiB/s`
            }
          }
        }
      }
    });
  }

  function updateChartTheme() {
    if (!state.charts.cpu || !state.charts.memory || !state.charts.disk) {
      return;
    }

    const palette = getThemePalette();

    state.charts.cpu.data.datasets[0].borderColor = palette.cpu;
    state.charts.memory.data.datasets[0].borderColor = palette.memory;
    state.charts.disk.data.datasets[0].borderColor = palette.diskRead;
    state.charts.disk.data.datasets[1].borderColor = palette.diskWrite;

    [state.charts.cpu, state.charts.memory, state.charts.disk].forEach((chart) => {
      if (chart.options.plugins?.legend?.labels) {
        chart.options.plugins.legend.labels.color = palette.text;
      }
      chart.options.scales.x.grid.color = palette.grid;
      chart.options.scales.y.grid.color = palette.grid;
      chart.options.scales.y.ticks.color = palette.text;
      chart.update("none");
    });
  }

  function pushMetric(metrics) {
    state.latestMetrics = metrics;
    const limit = 30;
    const label = new Date(metrics.at).toLocaleTimeString();

    state.metricSeries.labels.push(label);
    state.metricSeries.cpu.push(metrics.cpuPercent);
    state.metricSeries.memory.push(metrics.memoryPercent);
    state.metricSeries.diskRead.push(metrics.diskReadMiBPerSec);
    state.metricSeries.diskWrite.push(metrics.diskWriteMiBPerSec);

    Object.values(state.metricSeries).forEach((series) => {
      if (series.length > limit) {
        series.shift();
      }
    });

    state.charts.cpu.data.labels = state.metricSeries.labels;
    state.charts.cpu.data.datasets[0].data = state.metricSeries.cpu;
    state.charts.cpu.update("none");

    state.charts.memory.data.labels = state.metricSeries.labels;
    state.charts.memory.data.datasets[0].data = state.metricSeries.memory;
    state.charts.memory.update("none");

    state.charts.disk.data.labels = state.metricSeries.labels;
    state.charts.disk.data.datasets[0].data = state.metricSeries.diskRead;
    state.charts.disk.data.datasets[1].data = state.metricSeries.diskWrite;
    state.charts.disk.update("none");

    elements.cpuStat.textContent = `${metrics.cpuPercent}%`;
    elements.memoryStat.textContent = `${metrics.memoryPercent}%`;
    elements.diskStat.textContent = `${metrics.diskReadMiBPerSec} / ${metrics.diskWriteMiBPerSec} MiB/s`;
    elements.overviewCpu.textContent = `${metrics.cpuPercent}%`;
    elements.overviewMemory.textContent = `${metrics.memoryPercent}%`;
    elements.overviewDisk.textContent = `${metrics.diskReadMiBPerSec} / ${metrics.diskWriteMiBPerSec} MiB/s`;
    elements.memoryDetail.textContent = `${metrics.memoryUsedMiB} MiB used of ${metrics.memoryTotalMiB} MiB total`;
    elements.loadStat.textContent = `Load average ${metrics.loadAverage.join(" / ")}`;
  }

  function renderEmptySessionState() {
    const emptyMarkup =
      '<p class="muted-copy">No sessions yet. Create one to start a terminal workspace.</p>';
    elements.sessionList.innerHTML = emptyMarkup;
    elements.terminalSessionList.innerHTML = emptyMarkup;
  }

  function buildSessionMarkup(item, type) {
    const activeClass = item.id === state.activeSessionId ? "active" : "";
    const created = item.createdAt
      ? new Date(item.createdAt).toLocaleString()
      : "Persistent tmux session";
    const badgeLabel = item.privilege === "root" ? "root" : item.persistent ? "tmux" : "pty";
    const displayLabel =
      item.tmuxSessionName && !item.tmuxSessionName.startsWith("mentux-")
        ? item.tmuxSessionName
        : item.id.slice(0, 8);

    if (type === "pill") {
      return `
        <button type="button" class="session-pill ${activeClass}" data-session-id="${item.id}">
          ${escapeHtml(displayLabel)}${item.privilege === "root" ? " / root" : ""}
        </button>
      `;
    }

    return `
      <button type="button" class="session-card ${activeClass}" data-session-id="${item.id}">
        <div class="session-card-head">
          <strong>${escapeHtml(displayLabel)}</strong>
          <span class="session-badge">${badgeLabel}</span>
        </div>
        <p class="muted-copy">${created}</p>
      </button>
    `;
  }

  function attachSessionButtonHandlers() {
    document.querySelectorAll("[data-session-id]").forEach((button) => {
      button.addEventListener("click", () => attachSession(button.dataset.sessionId));
    });
  }

  function renderSessions(terminals) {
    if (!terminals.length) {
      renderEmptySessionState();
      return;
    }

    elements.sessionList.innerHTML = terminals.map((item) => buildSessionMarkup(item, "card")).join("");
    elements.terminalSessionList.innerHTML = terminals
      .map((item) => buildSessionMarkup(item, "pill"))
      .join("");
    attachSessionButtonHandlers();
  }

  function renderProcesses(processes) {
    if (!processes.length) {
      elements.processTable.innerHTML =
        '<tr><td colspan="6" class="muted-copy">No host-user processes available.</td></tr>';
      return;
    }

    elements.processTable.innerHTML = processes
      .map(
        (processInfo) => `
          <tr>
            <td>${processInfo.pid}</td>
            <td>${processInfo.user}</td>
            <td>${processInfo.cpu.toFixed(1)}%</td>
            <td>${processInfo.mem.toFixed(1)}%</td>
            <td title="${escapeHtml(processInfo.args)}">${escapeHtml(processInfo.command)}</td>
            <td>
              <button type="button" class="ghost-button" data-kill-pid="${processInfo.pid}">
                Kill
              </button>
            </td>
          </tr>
        `
      )
      .join("");

    elements.processTable.querySelectorAll("[data-kill-pid]").forEach((button) => {
      button.addEventListener("click", async () => {
        const pid = button.dataset.killPid;
        try {
          await request(`/api/processes/${pid}/kill`, { method: "POST" });
          showToast(`Sent SIGTERM to PID ${pid}`);
          refreshProcesses();
        } catch (error) {
          showToast(getErrorMessage(error), "error");
        }
      });
    });
  }

  function renderServices(services) {
    if (!elements.serviceTable) {
      return;
    }

    if (!services.length) {
      elements.serviceTable.innerHTML =
        '<tr><td colspan="6" class="muted-copy">No services available.</td></tr>';
      return;
    }

    elements.serviceTable.innerHTML = services
      .map(
        (service) => `
          <tr>
            <td>${escapeHtml(service.name)}</td>
            <td>${escapeHtml(service.load)}</td>
            <td>${escapeHtml(service.active)}</td>
            <td>${escapeHtml(service.sub)}</td>
            <td title="${escapeHtml(service.description)}">${escapeHtml(service.description)}</td>
            <td>
              <div class="table-actions">
                <button type="button" class="ghost-button" data-service-log="${escapeHtml(service.name)}">Logs</button>
                <button type="button" class="ghost-button" data-service-action="start" data-service-name="${escapeHtml(service.name)}">Start</button>
                <button type="button" class="ghost-button" data-service-action="stop" data-service-name="${escapeHtml(service.name)}">Stop</button>
                <button type="button" class="ghost-button" data-service-action="restart" data-service-name="${escapeHtml(service.name)}">Restart</button>
              </div>
            </td>
          </tr>
        `
      )
      .join("");

    elements.serviceTable.querySelectorAll("[data-service-log]").forEach((button) => {
      button.addEventListener("click", async () => {
        state.selectedService = button.dataset.serviceLog;
        setActiveView("logs");
        await refreshLogs("service");
      });
    });

    elements.serviceTable.querySelectorAll("[data-service-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        const serviceName = button.dataset.serviceName;
        const action = button.dataset.serviceAction;

        try {
          await request(`/api/services/${encodeURIComponent(serviceName)}/action`, {
            method: "POST",
            body: JSON.stringify({ action })
          });
          showToast(`${action} sent for ${serviceName}`);
          refreshServices();
        } catch (error) {
          try {
            const password = await requestSudoPasswordIfNeeded(
              error,
              `Sudo password required to ${action} ${serviceName}:`
            );
            if (password === null) {
              return;
            }

            await request(`/api/services/${encodeURIComponent(serviceName)}/action`, {
              method: "POST",
              body: JSON.stringify({ action, sudoPassword: password })
            });
            showToast(`${action} sent for ${serviceName}`);
            refreshServices();
          } catch (retryError) {
            showToast(getErrorMessage(retryError), "error");
          }
        }
      });
    });
  }

  function renderBootstrapStatus(payload) {
    renderWarning(elements.bootstrapWarning, payload.warning);
    setDisabled(
      elements.bootstrapSystemButton,
      !payload.available,
      payload.warning || "Bootstrap is unavailable"
    );

    elements.bootstrapToolingList.innerHTML = (payload.items || []).length
      ? payload.items
          .map(
            (item) => `
              <div class="network-item ${item.available ? "" : "is-warning"}">
                <strong>${escapeHtml(item.label)}</strong>
                <span>${escapeHtml(item.available ? `installed at ${item.path}` : `missing, install package ${item.package}`)}</span>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No bootstrap tooling data available.</p>';
  }

  function renderFiles(payload) {
    if (!elements.fileList) {
      return;
    }

    elements.filePath.textContent = payload.path || ".";
    elements.fileUpButton.disabled = !payload.path;

    if (!payload.entries.length) {
      elements.fileList.innerHTML = '<p class="muted-copy">No files found.</p>';
      return;
    }

    elements.fileList.innerHTML = payload.entries
      .map(
        (entry) => `
          <button type="button" class="file-item" data-file-path="${escapeHtml(entry.path)}" data-file-type="${escapeHtml(entry.type)}">
            <strong>${escapeHtml(entry.name)}</strong>
            <span>${entry.type === "directory" ? "Directory" : `${Math.max(1, Math.round(entry.size / 1024))} KB`} • ${new Date(entry.mtimeMs).toLocaleString()}</span>
          </button>
        `
      )
      .join("");

    elements.fileList.querySelectorAll("[data-file-path]").forEach((button) => {
      button.addEventListener("click", async () => {
        const nextPath = button.dataset.filePath;
        if (button.dataset.fileType === "directory") {
          state.currentFilePath = nextPath;
          await refreshFiles(nextPath);
          return;
        }

        const payload = await request(`/api/files/content?path=${encodeURIComponent(nextPath)}`);
        state.currentFilePath = nextPath;
        elements.fileEditorTitle.textContent = nextPath;
        elements.fileEditor.value = payload.content;
      });
    });
  }

  function renderLogs(entries, type) {
    if (!elements.logList) {
      return;
    }

    state.currentLogEntries = entries;

    elements.logSourceLabel.textContent =
      type === "service" && state.selectedService
        ? `Showing logs for ${state.selectedService}.`
        : "Showing audit log entries.";

    const query = (elements.logSearchInput?.value || "").trim().toLowerCase();
    const filteredEntries = entries.filter((entry) => {
      const line = entry.line || `${entry.action || "event"} ${entry.target || ""}`.trim();
      return !query || line.toLowerCase().includes(query);
    });

    elements.logList.innerHTML = filteredEntries.length
      ? filteredEntries
          .map((entry) => {
            const line = entry.line || `${entry.action || "event"} ${entry.target || ""}`.trim();
            const date = entry.at ? new Date(entry.at).toLocaleString() : "";
            const highlighted = highlightText(line, query);
            return `<div class="log-entry"><strong>${escapeHtml(date)}</strong><pre>${highlighted}</pre></div>`;
          })
          .join("")
      : '<p class="muted-copy">No log entries found.</p>';
  }

  function renderUsers(payload) {
    if (!elements.userList || !elements.auditList) {
      return;
    }

    elements.userList.innerHTML = payload.users
      .map(
        (user) => `
          <div class="network-item">
            <strong>${escapeHtml(user.username)} (${escapeHtml(user.role)})</strong>
            <span>${escapeHtml(user.hostUser)}</span>
          </div>
        `
      )
      .join("");

    elements.auditList.innerHTML = payload.recentActivity.length
      ? payload.recentActivity
          .map(
            (entry) => `
              <div class="log-entry">
                <strong>${new Date(entry.at).toLocaleString()}</strong>
                <pre>${escapeHtml(`${entry.actor || "system"} • ${entry.action}${entry.target ? ` • ${entry.target}` : ""}`)}</pre>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No recent activity.</p>';
  }

  function renderBackups(backups) {
    if (!elements.backupList) {
      return;
    }

    elements.backupList.innerHTML = backups.length
      ? backups
          .map(
            (backup) => `
              <div class="network-item">
                <div>
                  <strong>${escapeHtml(backup.name)}</strong>
                  <span>${new Date(backup.createdAt).toLocaleString()}</span>
                </div>
                <div class="table-actions">
                  <a class="ghost-button" href="/api/backups/${encodeURIComponent(backup.name)}/download">Download</a>
                  <button type="button" class="ghost-button" data-restore-backup="${escapeHtml(backup.name)}">Restore</button>
                </div>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No backups created yet.</p>';

    elements.backupList.querySelectorAll("[data-restore-backup]").forEach((button) => {
      button.addEventListener("click", async () => {
        const fileName = button.dataset.restoreBackup;
        const confirmed = await confirmDialog(
          "Restore Backup",
          `Restore ${fileName}? This will overwrite files in the panel workspace.`,
          { confirmLabel: "Restore", danger: true }
        );

        if (!confirmed) {
          return;
        }

        try {
          await request(`/api/backups/${encodeURIComponent(fileName)}/restore`, {
            method: "POST"
          });
          showToast(`Restored ${fileName}`);
          refreshBackups();
        } catch (error) {
          showToast(getErrorMessage(error), "error");
        }
      });
    });
  }

  function renderOverview(payload) {
    if (!payload) {
      return;
    }

    elements.uptimeStat.textContent = payload.uptimeHuman;
    elements.quickStatus.textContent = `Quick status ${payload.quickStatus}`;
    elements.onlineServicesStat.textContent = `${payload.onlineServices} / ${payload.totalServices}`;
    elements.overviewPortsStat.textContent = String(
      payload.listeningPorts ?? (state.latestNetwork?.listeningPorts?.length || 0)
    );
    elements.overviewAlerts.innerHTML = (payload.recentAlerts || []).length
      ? payload.recentAlerts
          .slice(0, 8)
          .map(
            (entry) => `
              <div class="log-entry">
                <strong>${new Date(entry.at).toLocaleString()}</strong>
                <pre>${escapeHtml(`${entry.actor || "system"} • ${entry.action}${entry.target ? ` • ${entry.target}` : ""}`)}</pre>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No recent alerts.</p>';
  }

  function renderDeployment(payload) {
    renderWarning(elements.deploymentWarning, payload.warning);
    elements.deploymentTemplates.innerHTML = (payload.templates || [])
      .map((item) => `<div class="network-item"><strong>${escapeHtml(item)}</strong><span>template</span></div>`)
      .join("");
    elements.deploymentEnvFiles.innerHTML = (payload.envFiles || []).length
      ? payload.envFiles
          .map((item) => `<div class="network-item"><strong>${escapeHtml(item)}</strong><span>env file</span></div>`)
          .join("")
      : '<p class="muted-copy">No env files detected.</p>';
    elements.deploymentTooling.innerHTML = (payload.tooling || []).length
      ? payload.tooling
          .map(
            (item) => `
              <div class="network-item ${item.warning ? "is-warning" : ""}">
                <strong>${escapeHtml(item.name)}</strong>
                <span>${escapeHtml(item.warning || item.detail || item.path || "available")}</span>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No deployment tooling detected.</p>';
  }

  function renderDatabaseTools(payload) {
    const tools = payload.tools || [];
    renderWarning(elements.databasesWarning, payload.warning);
    elements.databaseTools.innerHTML = tools.length
      ? tools
          .map(
            (tool) => `
              <div class="network-item ${tool.available ? "" : "is-warning"}">
                <strong>${escapeHtml(tool.name)}</strong>
                <span>${escapeHtml(tool.available ? tool.detail || "available" : tool.warning || "Unavailable")}</span>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No database tools detected.</p>';
  }

  function renderMonitoring(payload) {
    renderWarning(
      elements.monitoringWarning,
      payload.overview?.quickStatus === "warning"
        ? "Live host metrics are above one or more configured thresholds."
        : ""
    );
    const { settings, timeline } = payload;
    elements.alertEmail.value = settings.email || "";
    elements.alertDiscord.value = settings.discordWebhook || "";
    elements.alertWebhook.value = settings.genericWebhook || "";
    elements.alertCpu.value = settings.cpuThreshold ?? "";
    elements.alertMemory.value = settings.memoryThreshold ?? "";
    elements.alertDisk.value = settings.diskThreshold ?? "";
    elements.monitoringTimeline.innerHTML = (timeline || []).length
      ? timeline
          .slice(0, 15)
          .map(
            (entry) => `
              <div class="log-entry">
                <strong>${new Date(entry.at).toLocaleString()}</strong>
                <pre>${escapeHtml(`${entry.actor || "system"} • ${entry.action}${entry.target ? ` • ${entry.target}` : ""}`)}</pre>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No monitoring events.</p>';
  }

  function renderSecurity(payload) {
    renderWarning(elements.securityWarning, payload.warning);
    elements.allowListInput.value = (payload.settings.allowList || []).join("\n");
    elements.denyListInput.value = (payload.settings.denyList || []).join("\n");
    elements.sshKeyList.innerHTML = (payload.sshKeys || []).length
      ? payload.sshKeys
          .map((key) => `<div class="network-item"><strong>${escapeHtml(key.name)}</strong><span>${escapeHtml(key.path)}</span></div>`)
          .join("")
      : '<p class="muted-copy">No SSH public keys found.</p>';
    elements.loginHistoryList.innerHTML = (payload.loginHistory || []).length
      ? payload.loginHistory
          .map((line) => `<div class="log-entry"><pre>${escapeHtml(line)}</pre></div>`)
          .join("")
      : '<p class="muted-copy">No login history available.</p>';
    elements.firewallStatus.innerHTML = `
      <div class="network-item ${payload.firewall?.available ? "" : "is-warning"}">
        <strong>Firewall</strong>
        <span>${escapeHtml(payload.firewall?.detail || payload.firewall?.warning || "Unavailable")}</span>
      </div>
    `;
    elements.reverseProxyStatus.innerHTML = `
      <div class="network-item ${payload.reverseProxy?.available ? "" : "is-warning"}">
        <strong>Reverse proxy</strong>
        <span>${escapeHtml(payload.reverseProxy?.detail || payload.reverseProxy?.warning || "Unavailable")}</span>
      </div>
    `;
    elements.certificateStatus.innerHTML = (payload.certificates?.certificates || []).length
      ? payload.certificates.certificates
          .map((line) => `<div class="log-entry"><pre>${escapeHtml(line)}</pre></div>`)
          .join("")
      : `<p class="muted-copy">${escapeHtml(payload.certificates?.warning || "No certificate inventory available.")}</p>`;
  }

  function renderAutomation(payload) {
    renderWarning(elements.automationWarning, payload.warning);
    setDisabled(
      elements.saveCronButton,
      !payload.available,
      payload.warning || "Automation tooling is unavailable"
    );
    elements.cronEditor.value = (payload.cronJobs || []).join("\n");
  }

  function renderContainers(payload) {
    renderWarning(elements.containersWarning, payload.warning);
    const format = (items, empty) =>
      items.length
        ? items.map((item) => `<div class="log-entry"><pre>${escapeHtml(item)}</pre></div>`).join("")
        : `<p class="muted-copy">${empty}</p>`;
    elements.dockerContainers.innerHTML = format(payload.containers || [], "No running containers.");
    elements.dockerImages.innerHTML = format(payload.images || [], "No container images detected.");
    elements.dockerVolumes.innerHTML = format(payload.volumes || [], "No Docker volumes detected.");
    elements.dockerNetworks.innerHTML = format(payload.networks || [], "No Docker networks detected.");
  }

  function renderUpdates(payload) {
    renderWarning(elements.updatesWarning, payload.warning);
    elements.updatesList.innerHTML = (payload.osUpdates || []).length
      ? payload.osUpdates
          .map((line) => `<div class="log-entry"><pre>${escapeHtml(line)}</pre></div>`)
          .join("")
      : '<p class="muted-copy">No pending OS package updates detected.</p>';
    elements.panelUpdateStatus.innerHTML = `
      <div class="network-item"><strong>Panel update</strong><span>${escapeHtml(payload.panelUpdate)}</span></div>
      <div class="network-item"><strong>Rollback support</strong><span>${payload.rollbackSupport ? "backups available" : "no backups yet"}</span></div>
    `;
  }

  function renderApi(payload, panelState) {
    renderWarning(elements.apiWarning, payload.ok ? "" : "The panel health endpoint is not returning a healthy status.");
    elements.apiTokenList.innerHTML = (panelState.api?.tokens || []).length
      ? panelState.api.tokens
          .map(
            (token) => `
              <div class="log-entry">
                <strong>${new Date(token.createdAt).toLocaleString()}</strong>
                <pre>${escapeHtml(`${token.label}: ${token.token}`)}</pre>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No API tokens created.</p>';
    elements.healthCheckList.innerHTML = `
      <div class="network-item"><strong>/healthz</strong><span>JSON health endpoint</span></div>
      <div class="network-item"><strong>Panel API</strong><span>${payload.ok ? "healthy" : "unknown"}</span></div>
    `;
  }

  function escapeHtml(input) {
    return String(input)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function escapeRegExp(input) {
    return String(input).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlightText(input, query) {
    const source = String(input || "");
    const needle = String(query || "").trim();
    if (!needle) {
      return escapeHtml(source);
    }

    const parts = source.split(new RegExp(`(${escapeRegExp(needle)})`, "ig"));
    return parts
      .map((part) =>
        part.toLowerCase() === needle.toLowerCase()
          ? `<mark>${escapeHtml(part)}</mark>`
          : escapeHtml(part)
      )
      .join("");
  }

  function renderWarning(target, warning, fallback = "") {
    if (!target) {
      return;
    }

    if (!warning) {
      target.innerHTML = fallback;
      return;
    }

    target.innerHTML = `
      <article class="surface capability-warning" role="status" aria-live="polite">
        <p class="feature-label">Warning</p>
        <h2>Some host tooling is unavailable</h2>
        <p class="muted-copy">${escapeHtml(warning)}</p>
      </article>
    `;
  }

  async function requestSudoPasswordIfNeeded(error, promptLabel) {
    const message = getErrorMessage(error);
    if (!/sudo password is required/i.test(message)) {
      throw error;
    }

    const password = await promptDialog("Sudo Required", promptLabel, {
      label: "Sudo password",
      type: "password",
      confirmLabel: "Continue"
    });
    return password;
  }

  function renderRestartStatus(payload) {
    renderWarning(elements.restartWarning, payload.warning);
    setDisabled(
      elements.restartPanelButton,
      !payload.available,
      payload.warning || "Panel restart is unavailable"
    );

    elements.restartStatus.innerHTML = `
      <div class="network-item ${payload.available ? "" : "is-warning"}">
        <strong>Mode</strong>
        <span>${escapeHtml(payload.mode || "unavailable")}</span>
      </div>
      <div class="network-item">
        <strong>Detail</strong>
        <span>${escapeHtml(payload.detail || "No restart supervisor detected")}</span>
      </div>
    `;
  }

  async function refreshSessions() {
    const payload = await request("/api/terminals");
    renderSessions(payload.terminals);

    if (!state.activeSessionId && payload.terminals.length) {
      attachSession(payload.terminals[0].id);
    }
  }

  async function refreshProcesses() {
    const payload = await request(`/api/processes?hideRoot=${state.hideRootProcesses}`);
    if (payload.scopeUser && elements.processScope) {
      elements.processScope.textContent = `Processes owned by ${payload.scopeUser}${payload.hideRoot ? ", with root-owned entries hidden." : "."}`;
    }
    renderProcesses(payload.processes);
  }

  async function refreshServices() {
    const payload = await request("/api/services");
    renderServices(payload.services || []);
  }

  async function refreshBootstrapStatus() {
    const payload = await request("/api/system/bootstrap");
    renderBootstrapStatus(payload);
  }

  async function refreshRestartStatus() {
    const payload = await request("/api/system/restart");
    renderRestartStatus(payload);
  }

  async function refreshOverview() {
    const payload = await request("/api/overview");
    renderOverview(payload);
  }

  function renderAddressList(target, entries, emptyLabel) {
    target.innerHTML = entries.length
      ? entries
          .map(
            (entry) =>
              `<div class="network-item"><strong>${escapeHtml(entry.interface)}</strong><span>${escapeHtml(entry.address)}</span></div>`
          )
          .join("")
      : `<p class="muted-copy">${emptyLabel}</p>`;
  }

  function renderPortList(ports) {
    elements.portList.innerHTML = ports.length
      ? ports
          .map(
            (item) => `
              <div class="port-item">
                <strong>${escapeHtml(item.protocol.toUpperCase())} :${escapeHtml(item.port)}</strong>
                <span>${escapeHtml(item.address)}</span>
              </div>
            `
          )
          .join("")
      : '<p class="muted-copy">No listening ports detected.</p>';
  }

  async function refreshNetwork() {
    const payload = await request("/api/network");
    state.latestNetwork = payload;
    renderAddressList(elements.ipv4List, payload.ipv4 || [], "No public IPv4 address detected.");
    renderAddressList(elements.ipv6List, payload.ipv6 || [], "No public IPv6 address detected.");
    renderPortList(payload.listeningPorts || []);
    if (elements.overviewPortsStat) {
      elements.overviewPortsStat.textContent = String((payload.listeningPorts || []).length);
    }
  }

  async function refreshFiles(targetPath = state.currentFilePath) {
    const payload = await request(`/api/files?path=${encodeURIComponent(targetPath || "")}`);
    renderFiles(payload);
  }

  async function refreshLogs(type = "audit") {
    const url =
      type === "service" && state.selectedService
        ? `/api/logs?type=service&service=${encodeURIComponent(state.selectedService)}`
        : "/api/logs?type=audit";
    const payload = await request(url);
    renderLogs(payload.entries || [], type);
  }

  async function refreshUsers() {
    const payload = await request("/api/users");
    renderUsers(payload);
  }

  async function refreshBackups() {
    const payload = await request("/api/backups");
    renderBackups(payload.backups || []);
  }

  async function refreshDeployment() {
    const payload = await request("/api/deployment");
    renderDeployment(payload);
  }

  async function refreshDatabases() {
    const payload = await request("/api/databases");
    renderDatabaseTools(payload);
  }

  async function refreshMonitoring() {
    const payload = await request("/api/monitoring");
    renderMonitoring(payload);
  }

  async function refreshSecurity() {
    const payload = await request("/api/security");
    renderSecurity(payload);
  }

  async function refreshAutomation() {
    const payload = await request("/api/automation");
    renderAutomation(payload);
  }

  async function refreshContainers() {
    const payload = await request("/api/containers");
    renderContainers(payload);
  }

  async function refreshUpdates() {
    const payload = await request("/api/updates");
    renderUpdates(payload);
  }

  async function refreshApiSurface() {
    const [health, panelState] = await Promise.all([request("/healthz"), request("/api/panel-state")]);
    renderApi(health, panelState);
  }

  async function refreshMetrics() {
    const payload = await request("/api/metrics");
    pushMetric(payload.metrics);
  }

  function connectSocket() {
    if (state.socket) {
      state.socket.disconnect();
    }
    state.socket = io();

    state.socket.on("terminal:data", ({ sessionId, data }) => {
      if (sessionId === state.activeSessionId) {
        state.terminal.write(data);
      }
    });

    state.socket.on("terminal:created", async ({ terminal }) => {
      await refreshSessions();
      attachSession(terminal.id);
      setActiveView("terminal");
    });

    state.socket.on("terminal:attached", ({ sessionId }) => {
      state.activeSessionId = sessionId;
      elements.terminalStatus.dataset.statusBase = `Attached to session ${sessionId}`;
      typeText(elements.terminalStatus, `Attached to session ${sessionId}`, 12);
      state.terminal.clear();
      resizeTerminal();
      refreshSessions().catch(() => {});
      state.terminal.focus();
    });

    state.socket.on("terminal:error", ({ message }) => showToast(message, "error"));
    state.socket.on("metrics:update", pushMetric);
    state.socket.on("alert", ({ level, message }) => showToast(message, level));
    state.socket.on("terminal:closed", ({ sessionId }) => {
      if (sessionId === state.activeSessionId) {
        state.activeSessionId = null;
        elements.terminalStatus.dataset.statusBase = "Session closed";
        typeText(elements.terminalStatus, "Session closed", 16);
      }
      refreshSessions().catch(() => {});
    });
  }

  function attachSession(sessionId) {
    if (!state.socket) {
      return;
    }

    state.socket.emit("terminal:attach", { sessionId });
  }

  async function bootAuthenticated(sessionPayload) {
    setAuthenticated(sessionPayload.user, sessionPayload.tmuxAvailable);
    if (!state.terminal) {
      initTerminal();
      initCharts();
    }
    connectSocket();
    await Promise.all([
      refreshSessions(),
      refreshOverview(),
      refreshProcesses(),
      refreshMetrics(),
      refreshServices(),
      refreshBootstrapStatus(),
      refreshRestartStatus(),
      refreshFiles(""),
      refreshLogs("audit"),
      refreshUsers(),
      refreshBackups(),
      refreshNetwork(),
      refreshDeployment(),
      refreshDatabases(),
      refreshMonitoring(),
      refreshSecurity(),
      refreshAutomation(),
      refreshContainers(),
      refreshUpdates(),
      refreshApiSurface()
    ]);
    if (!state.processIntervalId) {
      state.processIntervalId = window.setInterval(refreshProcesses, 10000);
    }
    if (!state.sessionIntervalId) {
      state.sessionIntervalId = window.setInterval(refreshSessions, 15000);
    }
  }

  elements.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    elements.loginError.classList.add("hidden");

    try {
      const formData = new FormData(elements.loginForm);
      await request("/api/login", {
        method: "POST",
        body: JSON.stringify({
          username: formData.get("username"),
          password: formData.get("password")
        })
      });
      const sessionPayload = await request("/api/session");
      await bootAuthenticated(sessionPayload);
    } catch (error) {
      elements.loginError.textContent = getErrorMessage(error, "Login failed");
      elements.loginError.classList.remove("hidden");
    }
  });

  elements.logoutButton.addEventListener("click", async () => {
    try {
      await request("/api/logout", { method: "POST" });
    } finally {
      setLoggedOut();
    }
  });

  [elements.newSessionButton, elements.terminalNewSessionButton].forEach((button) => {
    button.addEventListener("click", () => {
      state.socket?.emit("terminal:create");
    });
  });

  if (elements.attachTmuxButton) {
    elements.attachTmuxButton.addEventListener("click", async () => {
      try {
        const payload = await request("/api/tmux/sessions");
        if (!(payload.sessions || []).length) {
          showToast("No tmux sessions detected", "error");
          return;
        }

        showTmuxModal(payload.sessions || []);
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  elements.rootSessionButton.addEventListener("click", showRootModal);

  function toggleCopyMode() {
    state.smartCopyMode = !state.smartCopyMode;
    syncCopyModeControls();
  }

  async function toggleRootProcessFilter() {
    state.hideRootProcesses = !state.hideRootProcesses;
    syncRootProcessFilterControls();
    await refreshProcesses();
  }

  elements.copyModeToggle.addEventListener("click", toggleCopyMode);
  elements.settingsCopyModeToggle.addEventListener("click", toggleCopyMode);
  elements.rootProcessFilterToggle.addEventListener("click", toggleRootProcessFilter);
  elements.settingsRootProcessFilterToggle.addEventListener("click", toggleRootProcessFilter);

  elements.confirmPasteButton.addEventListener("click", () => {
    sendPaste(state.pendingPaste);
    hidePasteModal();
  });

  if (elements.dialogForm) {
    elements.dialogForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const formData = new FormData(elements.dialogForm);
      const result = {};

      Array.from(elements.dialogForm.elements).forEach((field) => {
        if (!field.name) {
          return;
        }

        if (field.type === "checkbox") {
          result[field.name] = field.checked;
          return;
        }

        result[field.name] = formData.get(field.name);
      });

      closeDialog(result);
    });
  }

  elements.cancelPasteButton.addEventListener("click", hidePasteModal);
  elements.cancelRootButton.addEventListener("click", hideRootModal);
  if (elements.cancelTmuxButton) {
    elements.cancelTmuxButton.addEventListener("click", hideTmuxModal);
  }
  if (elements.dialogCancelButton) {
    elements.dialogCancelButton.addEventListener("click", () => closeDialog(null));
  }
  if (elements.dialogConfirmButton) {
    elements.dialogConfirmButton.addEventListener("click", () => {
      elements.dialogForm?.requestSubmit();
    });
  }
  elements.confirmRootButton.addEventListener("click", async () => {
    try {
      let payload = await request("/api/terminals/root", {
        method: "POST",
        body: JSON.stringify({
          sudoPassword: elements.rootPassword.value
        })
      });
      hideRootModal();
      await refreshSessions();
      attachSession(payload.terminal.id);
      setActiveView("terminal");
      showToast("Root terminal opened");
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    }
  });

  if (elements.bootstrapSystemButton) {
    elements.bootstrapSystemButton.addEventListener("click", async () => {
      const confirmed = await confirmDialog(
        "Install Missing Tools",
        "Install all missing operator packages detected by the panel on this host?",
        { confirmLabel: "Install" }
      );
      if (!confirmed) {
        return;
      }

      try {
        const payload = await request("/api/system/bootstrap", {
          method: "POST",
          body: JSON.stringify({})
        });
        showToast(payload.message || `Installed ${payload.installed.length} package(s)`);
        refreshBootstrapStatus();
        refreshDeployment().catch(() => {});
        refreshDatabases().catch(() => {});
        refreshSecurity().catch(() => {});
        refreshContainers().catch(() => {});
        refreshUpdates().catch(() => {});
      } catch (error) {
        try {
          const password = await requestSudoPasswordIfNeeded(
            error,
            "Sudo password required to install missing host tooling:"
          );
          if (password === null) {
            return;
          }

          const payload = await request("/api/system/bootstrap", {
            method: "POST",
            body: JSON.stringify({ sudoPassword: password })
          });
          showToast(payload.message || `Installed ${payload.installed.length} package(s)`);
          refreshBootstrapStatus();
          refreshDeployment().catch(() => {});
          refreshDatabases().catch(() => {});
          refreshSecurity().catch(() => {});
          refreshContainers().catch(() => {});
          refreshUpdates().catch(() => {});
        } catch (retryError) {
          showToast(getErrorMessage(retryError), "error");
        }
      }
    });
  }

  if (elements.restartPanelButton) {
    elements.restartPanelButton.addEventListener("click", async () => {
      const confirmed = await confirmDialog(
        "Restart Panel",
        "Restart the Mentux panel server now? Your browser session may disconnect briefly.",
        { confirmLabel: "Restart", danger: true }
      );
      if (!confirmed) {
        return;
      }

      try {
        const payload = await request("/api/system/restart", {
          method: "POST",
          body: JSON.stringify({})
        });
        showToast(payload.message || "Panel restart requested");
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  elements.navButtons.forEach((button) => {
    button.addEventListener("click", () => setActiveView(button.dataset.viewTarget));
  });

  elements.jumpButtons.forEach((button) => {
    button.addEventListener("click", () => setActiveView(button.dataset.viewJump));
  });

  if (elements.fileUpButton) {
    elements.fileUpButton.addEventListener("click", async () => {
      if (!state.currentFilePath) {
        return;
      }
      const parent = state.currentFilePath.split("/").slice(0, -1).join("/");
      state.currentFilePath = parent;
      await refreshFiles(parent);
    });
  }

  if (elements.globalSearchButton) {
    elements.globalSearchButton.addEventListener("click", async () => {
      const query = await promptDialog("Quick Search", "Jump to page or feature:", {
        label: "Search",
        value: "",
        confirmLabel: "Go"
      });
      if (!query) {
        return;
      }

      const normalized = query.toLowerCase();
      const match = Object.entries(VIEW_TITLES).find(([, label]) =>
        label.toLowerCase().includes(normalized)
      );

      if (match) {
        setActiveView(match[0]);
        return;
      }

      showToast("No matching page found", "warning");
    });
  }

  if (elements.fileUploadButton && elements.fileUploadInput) {
    elements.fileUploadButton.addEventListener("click", () => {
      elements.fileUploadInput.click();
    });

    elements.fileUploadInput.addEventListener("change", async () => {
      const file = elements.fileUploadInput.files?.[0];
      if (!file) {
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (const byte of bytes) {
          binary += String.fromCharCode(byte);
        }

        await request("/api/files/upload", {
          method: "POST",
          body: JSON.stringify({
            path: state.currentFilePath,
            name: file.name,
            contentBase64: window.btoa(binary)
          })
        });
        showToast(`Uploaded ${file.name}`);
        refreshFiles(state.currentFilePath);
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      } finally {
        elements.fileUploadInput.value = "";
      }
    });
  }

  if (elements.newFolderButton) {
    elements.newFolderButton.addEventListener("click", async () => {
      const folderName = await promptDialog("Create Folder", "Enter a folder name.", {
        label: "Folder name",
        value: "new-folder",
        confirmLabel: "Create"
      });
      if (!folderName) {
        return;
      }

      const targetPath = [state.currentFilePath, folderName].filter(Boolean).join("/");

      try {
        await request("/api/files/folder", {
          method: "POST",
          body: JSON.stringify({ path: targetPath })
        });
        showToast(`Created ${folderName}`);
        refreshFiles(state.currentFilePath);
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.chmodFileButton) {
    elements.chmodFileButton.addEventListener("click", async () => {
      if (!state.currentFilePath) {
        showToast("Select a file first", "error");
        return;
      }

      const mode = await promptDialog("Change Permissions", "Enter a numeric file mode.", {
        label: "File mode",
        value: "644",
        confirmLabel: "Apply"
      });
      if (!mode) {
        return;
      }

      try {
        await request("/api/files/chmod", {
          method: "POST",
          body: JSON.stringify({ path: state.currentFilePath, mode })
        });
        showToast(`Permissions updated for ${state.currentFilePath}`);
        refreshFiles(state.currentFilePath.split("/").slice(0, -1).join("/"));
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.zipFileButton) {
    elements.zipFileButton.addEventListener("click", async () => {
      if (!state.currentFilePath) {
        showToast("Select a file or folder first", "error");
        return;
      }

      try {
        const payload = await request("/api/files/archive", {
          method: "POST",
          body: JSON.stringify({ path: state.currentFilePath, mode: "zip" })
        });
        showToast(`Archive created: ${payload.output}`);
        refreshFiles(state.currentFilePath.split("/").slice(0, -1).join("/"));
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.unzipFileButton) {
    elements.unzipFileButton.addEventListener("click", async () => {
      if (!state.currentFilePath) {
        showToast("Select a zip file first", "error");
        return;
      }

      try {
        await request("/api/files/archive", {
          method: "POST",
          body: JSON.stringify({ path: state.currentFilePath, mode: "unzip" })
        });
        showToast(`Archive extracted: ${state.currentFilePath}`);
        refreshFiles(state.currentFilePath.split("/").slice(0, -1).join("/"));
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.saveFileButton) {
    elements.saveFileButton.addEventListener("click", async () => {
      if (!state.currentFilePath) {
        showToast("Select a file first", "error");
        return;
      }

      try {
        await request("/api/files/content", {
          method: "POST",
          body: JSON.stringify({
            path: state.currentFilePath,
            content: elements.fileEditor.value
          })
        });
        showToast(`Saved ${state.currentFilePath}`);
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.downloadFileButton) {
    elements.downloadFileButton.addEventListener("click", () => {
      if (!state.currentFilePath) {
        showToast("Select a file first", "error");
        return;
      }

      window.location.href = `/api/files/download?path=${encodeURIComponent(state.currentFilePath)}`;
    });
  }

  if (elements.logSearchInput) {
    elements.logSearchInput.addEventListener("input", () => {
      renderLogs(state.currentLogEntries, state.selectedService ? "service" : "audit");
    });
  }

  if (elements.addUserButton) {
    elements.addUserButton.addEventListener("click", async () => {
      const result = await formDialog(
        "Add User",
        "Create or update a panel user profile.",
        [
          { name: "username", label: "Username", value: "" },
          {
            name: "role",
            label: "Role",
            type: "select",
            value: "admin",
            options: [
              { value: "owner", label: "Owner" },
              { value: "admin", label: "Admin" },
              { value: "mod", label: "Mod" },
              { value: "view-only", label: "View only" }
            ]
          },
          { name: "totpEnabled", label: "Enable 2FA / TOTP", type: "checkbox", value: false }
        ],
        { confirmLabel: "Save user" }
      );
      if (!result?.username || !result?.role) {
        return;
      }

      try {
        await request("/api/users", {
          method: "POST",
          body: JSON.stringify({
            username: result.username,
            role: result.role,
            totpEnabled: Boolean(result.totpEnabled)
          })
        });
        showToast(`Saved user ${result.username}`);
        refreshUsers();
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.auditLogButton) {
    elements.auditLogButton.addEventListener("click", () => {
      state.selectedService = "";
      refreshLogs("audit").catch((error) => showToast(getErrorMessage(error), "error"));
    });
  }

  if (elements.serviceLogButton) {
    elements.serviceLogButton.addEventListener("click", () => {
      refreshLogs("service").catch((error) => showToast(getErrorMessage(error), "error"));
    });
  }

  if (elements.createBackupButton) {
    elements.createBackupButton.addEventListener("click", async () => {
      const label = await promptDialog("Create Backup", "Enter a backup label.", {
        label: "Backup label",
        value: "manual",
        confirmLabel: "Create"
      });
      if (label === null) {
        return;
      }

      try {
        await request("/api/backups", {
          method: "POST",
          body: JSON.stringify({ label })
        });
        showToast("Backup created");
        refreshBackups();
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.saveMonitoringButton) {
    elements.saveMonitoringButton.addEventListener("click", async () => {
      try {
        await request("/api/monitoring", {
          method: "POST",
          body: JSON.stringify({
            email: elements.alertEmail.value,
            discordWebhook: elements.alertDiscord.value,
            genericWebhook: elements.alertWebhook.value,
            cpuThreshold: Number(elements.alertCpu.value || 90),
            memoryThreshold: Number(elements.alertMemory.value || 90),
            diskThreshold: Number(elements.alertDisk.value || 90)
          })
        });
        showToast("Monitoring settings saved");
        refreshMonitoring();
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.saveSecurityButton) {
    elements.saveSecurityButton.addEventListener("click", async () => {
      try {
        await request("/api/security", {
          method: "POST",
          body: JSON.stringify({
            allowList: elements.allowListInput.value.split("\n").map((line) => line.trim()).filter(Boolean),
            denyList: elements.denyListInput.value.split("\n").map((line) => line.trim()).filter(Boolean)
          })
        });
        showToast("Security settings saved");
        refreshSecurity();
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.saveCronButton) {
    elements.saveCronButton.addEventListener("click", async () => {
      try {
        await request("/api/automation/cron", {
          method: "POST",
          body: JSON.stringify({
            lines: elements.cronEditor.value.split("\n").map((line) => line.trim()).filter(Boolean)
          })
        });
        showToast("Crontab updated");
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  if (elements.createApiTokenButton) {
    elements.createApiTokenButton.addEventListener("click", async () => {
      const label = await promptDialog("Create API Token", "Enter a label for this API token.", {
        label: "Token label",
        value: "manual",
        confirmLabel: "Create"
      });
      if (label === null) {
        return;
      }

      try {
        await request("/api/panel-state/api-token", {
          method: "POST",
          body: JSON.stringify({ label })
        });
        showToast("API token created");
        refreshApiSurface();
      } catch (error) {
        showToast(getErrorMessage(error), "error");
      }
    });
  }

  elements.themeInputs.forEach((input) => {
    input.addEventListener("change", () => applyTheme(input.value));
  });

  document.addEventListener("paste", (event) => {
    if (document.activeElement?.closest("#terminal-container")) {
      event.preventDefault();
      const text = event.clipboardData?.getData("text") || "";
      if (!text) {
        return;
      }
      if (text.includes("\n")) {
        state.pendingPaste = text;
        elements.pastePreview.textContent = text.slice(0, 4000);
        elements.pasteModal.classList.remove("hidden");
      } else {
        sendPaste(text);
      }
    }
  });

  (async function init() {
    applyTheme(localStorage.getItem(THEME_KEY) || "light");
    syncCopyModeControls();
    syncRootProcessFilterControls();
    setActiveView("overview");
    const heroTypedText = document.getElementById("hero-title")?.dataset.typedText;
    if (heroTypedText) {
      typeText(document.getElementById("hero-title"), heroTypedText, 22);
    }
    if (elements.terminalStatus?.dataset.statusBase) {
      typeText(elements.terminalStatus, elements.terminalStatus.dataset.statusBase, 14);
    }
    setLoggedOut();
  })();
})();
