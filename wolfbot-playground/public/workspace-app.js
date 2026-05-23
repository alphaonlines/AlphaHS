const $ = (id) => document.getElementById(id);
const BASE_PATH = `/${location.pathname.split("/").filter(Boolean)[0] || "AI"}`;
let attachedFile = null;
let currentFilePath = ".";
let speakerEnabled = false;
let micEnabled = false;
let recognition = null;
let micAvailable = true;
let suppressMicRestart = false;
let micPausedForSpeaker = false;
let availableVoices = [];
let selectedVoiceURI = localStorage.getItem("wolfbot.voiceURI") || "";
let latestTokenLedger = null;

async function api(path, options = {}) {
  const response = await fetch(`${BASE_PATH}/api${path}`, {
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json();
  if (!response.ok || data.ok === false) throw new Error(data.error || "Request failed");
  return data;
}

function showApp() {
  $("login").classList.add("hidden");
  $("app").classList.remove("hidden");
}

function addMessage(role, text, extra = "") {
  const div = document.createElement("div");
  div.className = `msg ${role} ${extra}`;
  div.textContent = text;
  $("messages").appendChild(div);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function speak(text, force = false) {
  if ((!force && !speakerEnabled) || !("speechSynthesis" in window)) return;
  if (micEnabled && recognition) {
    micPausedForSpeaker = true;
    suppressMicRestart = true;
    try {
      recognition.stop();
      noteVoice("Microphone muted while speaker is talking.");
    } catch {}
  }
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 1200));
  const voice = availableVoices.find((item) => item.voiceURI === selectedVoiceURI);
  if (voice) utterance.voice = voice;
  utterance.rate = 0.96;
  utterance.pitch = 1;
  utterance.onend = resumeMicAfterSpeaker;
  utterance.onerror = resumeMicAfterSpeaker;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

function setToggle(button, enabled, onText, offText) {
  button.classList.toggle("on", enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.textContent = enabled ? onText : offText;
}

function noteVoice(message) {
  $("upload-row").textContent = message;
}

function voiceScore(voice) {
  const name = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = voice.lang.toLowerCase().startsWith("en") ? 50 : 0;
  if (/natural|neural|premium|online/.test(name)) score += 45;
  if (/microsoft|google|apple/.test(name)) score += 20;
  if (/jenny|aria|ava|emma|samantha|davis|guy|ryan/.test(name)) score += 18;
  if (voice.default) score += 8;
  return score;
}

function describeVoice(voice) {
  const label = /natural|neural|premium|online/i.test(`${voice.name} ${voice.voiceURI}`) ? " natural" : "";
  return `${voice.name} - ${voice.lang}${label}`;
}

function loadVoices() {
  const select = $("voice-select");
  if (!("speechSynthesis" in window)) {
    select.innerHTML = '<option value="">Speaker unavailable</option>';
    select.disabled = true;
    $("test-voice").disabled = true;
    return;
  }

  availableVoices = speechSynthesis.getVoices();
  const sorted = [...availableVoices].sort((a, b) => voiceScore(b) - voiceScore(a));
  select.innerHTML = '<option value="">Default voice</option>';
  for (const voice of sorted) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = describeVoice(voice);
    select.appendChild(option);
  }

  if (selectedVoiceURI && availableVoices.some((voice) => voice.voiceURI === selectedVoiceURI)) {
    select.value = selectedVoiceURI;
  } else if (!selectedVoiceURI && sorted.length) {
    const best = sorted[0];
    selectedVoiceURI = best.voiceURI;
    select.value = selectedVoiceURI;
    localStorage.setItem("wolfbot.voiceURI", selectedVoiceURI);
    noteVoice(`Selected voice: ${best.name}`);
  }
}

function resumeMicAfterSpeaker() {
  if (!micPausedForSpeaker) return;
  micPausedForSpeaker = false;
  suppressMicRestart = false;
  if (!micEnabled || !recognition) return;
  try {
    recognition.start();
    noteVoice("Microphone is back on.");
  } catch (error) {
    micEnabled = false;
    setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
    noteVoice(`Microphone could not resume: ${error.message}`);
  }
}

function formatTokens(value) {
  const numeric = Number(value || 0);
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(1)}M`;
  if (numeric >= 1_000) return `${Math.round(numeric / 100) / 10}K`;
  return String(Math.round(numeric));
}

function renderTokenLedger(tokenLedger) {
  latestTokenLedger = tokenLedger || null;
  const el = $("token-ledger");
  if (!el) return;
  if (!tokenLedger?.available || !tokenLedger.primary) {
    el.textContent = tokenLedger?.error ? `Token ledger unavailable: ${tokenLedger.error}` : "Token ledger not connected yet.";
    el.classList.add("warn");
    return;
  }
  const row = tokenLedger.primary;
  el.classList.remove("warn");
  el.innerHTML = `
    <strong>${escapeHtml(row.displayName || row.billingModelKey || "AI")}</strong>
    <span>${formatTokens(row.tokensUsed)} used</span>
    <span>${formatTokens(row.quotaRemaining)} left</span>
    <span>${Math.round(Number(row.pctUsed || 0))}%</span>
  `;
}

async function refreshStatus() {
  const status = await api("/status");
  const usedGb = (status.usedBytes / 1024 / 1024 / 1024).toFixed(2);
  const quotaGb = (status.quotaBytes / 1024 / 1024 / 1024).toFixed(0);
  const user = status.auth?.user?.name || status.auth?.user?.email || status.auth?.loginUser || "WolfBot";
  $("status").textContent = `${usedGb} GB used of ${quotaGb} GB - ${status.models.localText} - ${user}`;
  renderTokenLedger(status.tokenLedger);
}

async function refreshTasks() {
  const data = await api("/tasks");
  const buckets = [
    ["Queued", data.inbox],
    ["Active", data.active.slice(-5)],
    ["Done", data.done.slice(-8).reverse()],
    ["Errors", data.errors.slice(-5).reverse()]
  ];
  $("tasks").innerHTML = buckets.map(([label, rows]) => `
    <div class="task"><strong>${label}</strong><br>
      ${rows.length ? rows.map((task) => `<small>${task.status || ""}</small> ${escapeHtml(task.title || task.id || "task")}`).join("<br>") : "<small>None</small>"}
    </div>
  `).join("");
}

async function refreshMemory() {
  const data = await api("/memory");
  $("memory").textContent = `${data.core}\n\n---\n\n${data.projects}`;
}

async function loadFiles(path = ".") {
  currentFilePath = path;
  $("file-path").value = path;
  const data = await api(`/files?path=${encodeURIComponent(path)}`);
  if (data.entries) {
    $("files").innerHTML = data.entries.map((entry) => `
      <button class="file-entry" data-path="${entry.rel}">
        ${entry.type === "dir" ? "Folder" : "File"}: ${escapeHtml(entry.name)}<br>
        <small>${entry.size} bytes - ${entry.modified}</small>
      </button>
    `).join("");
    $("file-content").value = "";
    document.querySelectorAll(".file-entry").forEach((el) => {
      el.addEventListener("click", () => loadFiles(el.dataset.path));
    });
  } else {
    $("files").innerHTML = `<div class="file-entry">Opened ${escapeHtml(data.path)} - ${data.size} bytes</div>`;
    $("file-content").value = data.content || "";
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[ch]));
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const secret = $("pin").value;
    await api("/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("username").value,
        pin: secret,
        password: secret,
        token: secret,
        useWolfCredentials: $("username").value.includes("@")
      })
    });
    await boot();
  } catch (error) {
    alert(error.message);
  }
});

$("wolf-login").addEventListener("click", async () => {
  try {
    await api("/login", {
      method: "POST",
      body: JSON.stringify({ useWolfSession: true })
    });
    await boot();
  } catch (error) {
    alert(`${error.message}\n\nOpen the WOLF FD Dashboard in this browser, sign in, then come back here.`);
  }
});

$("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = $("message").value.trim();
  if (!message && !attachedFile) return;
  addMessage("user", message || `Analyze ${attachedFile.filename}`);
  $("message").value = "";
  try {
    const data = await api("/chat", {
      method: "POST",
      body: JSON.stringify({
        message,
        imageRel: attachedFile && String(attachedFile.mime || "").startsWith("image/") ? attachedFile.rel : null,
        model_mode: $("model-mode").value
      })
    });
    addMessage("assistant", data.text || "(No response)");
    if (data.tokenLedger) renderTokenLedger(data.tokenLedger);
    speak(data.text || "");
  } catch (error) {
    addMessage("assistant", error.message, "error");
  }
});

$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  if (!file) return;
  const bytes = await file.arrayBuffer();
  let binary = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  const base64 = btoa(binary);
  const data = await api("/upload", {
    method: "POST",
    body: JSON.stringify({ filename: file.name, mime: file.type, data: base64 })
  });
  attachedFile = data.file;
  $("upload-row").textContent = `Attached ${data.file.filename} (${data.file.rel})`;
  await refreshStatus();
  await loadFiles("uploads");
});

$("task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await api("/tasks", {
    method: "POST",
    body: JSON.stringify({
      title: $("task-title").value,
      prompt: $("task-prompt").value,
      model_mode: $("model-mode").value
    })
  });
  $("task-title").value = "";
  $("task-prompt").value = "";
  await refreshTasks();
});

$("run-worker").addEventListener("click", async () => {
  $("run-worker").disabled = true;
  try {
    await api("/worker/run", { method: "POST", body: "{}" });
    await refreshTasks();
    await loadFiles("outputs/tasks");
  } finally {
    $("run-worker").disabled = false;
  }
});

$("load-file").addEventListener("click", () => loadFiles($("file-path").value));

$("save-file").addEventListener("click", async () => {
  await api(`/files?path=${encodeURIComponent($("file-path").value)}`, {
    method: "POST",
    body: JSON.stringify({ content: $("file-content").value })
  });
  await refreshStatus();
  await loadFiles($("file-path").value);
});

$("delete-file").addEventListener("click", async () => {
  const target = $("file-path").value.trim() || ".";
  if (target === "." || target === "/" || target === "\\") {
    alert("WolfBot will not delete the workspace root.");
    return;
  }
  if (!confirm(`Delete "${target}" from the WolfBot workspace? This cannot be undone.`)) return;
  await api(`/files?path=${encodeURIComponent(target)}`, { method: "DELETE" });
  await refreshStatus();
  await loadFiles(".");
});

$("speaker-toggle").addEventListener("click", () => {
  if (!("speechSynthesis" in window)) {
    noteVoice("Speaker output is not available in this browser.");
    return;
  }
  speakerEnabled = !speakerEnabled;
  setToggle($("speaker-toggle"), speakerEnabled, "Speaker On", "Speaker Off");
  if (!speakerEnabled && "speechSynthesis" in window) speechSynthesis.cancel();
  noteVoice(speakerEnabled ? "Speaker replies are on." : "Speaker replies are off.");
});

$("voice-select").addEventListener("change", () => {
  selectedVoiceURI = $("voice-select").value;
  if (selectedVoiceURI) localStorage.setItem("wolfbot.voiceURI", selectedVoiceURI);
  else localStorage.removeItem("wolfbot.voiceURI");
  const voice = availableVoices.find((item) => item.voiceURI === selectedVoiceURI);
  noteVoice(voice ? `Selected voice: ${voice.name}` : "Using the browser default voice.");
});

$("test-voice").addEventListener("click", () => {
  speak("This is WolfBot. I will use this voice when Speaker is on.", true);
});

$("mic-toggle").addEventListener("click", () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition || !micAvailable) {
    micAvailable = false;
    setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
    noteVoice("Microphone speech recognition is not available in this browser yet. HTTPS/local Whisper support is next.");
    return;
  }

  if (micEnabled) {
    micEnabled = false;
    micPausedForSpeaker = false;
    setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
    if (recognition) recognition.stop();
    noteVoice("Microphone is off.");
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = true;
  recognition.onresult = (event) => {
    let finalText = "";
    let interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += transcript;
      else interimText += transcript;
    }
    if (finalText.trim()) $("message").value = `${$("message").value} ${finalText}`.trim();
    $("message").placeholder = interimText || "Talk or type to WolfBot";
  };
  recognition.onend = () => {
    if (suppressMicRestart) {
      $("message").placeholder = "Talk or type to WolfBot";
      return;
    }
    if (micEnabled) {
      try {
        recognition.start();
      } catch {
        micEnabled = false;
        setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
      }
    } else {
      $("message").placeholder = "Talk or type to WolfBot";
    }
  };
  recognition.onerror = (event) => {
    micEnabled = false;
    setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
    noteVoice(`Microphone stopped: ${event.error || "speech recognition error"}.`);
  };
  micEnabled = true;
  setToggle($("mic-toggle"), true, "Mic On", "Mic Off");
  noteVoice("Microphone is on.");
  try {
    recognition.start();
  } catch (error) {
    micEnabled = false;
    setToggle($("mic-toggle"), false, "Mic On", "Mic Off");
    noteVoice(`Microphone could not start: ${error.message}`);
  }
});

async function boot() {
  showApp();
  loadVoices();
  await refreshStatus();
  await refreshTasks();
  await refreshMemory();
  await loadFiles(".");
}

if ("speechSynthesis" in window) {
  speechSynthesis.onvoiceschanged = loadVoices;
}

boot().catch(() => {
  $("login").classList.remove("hidden");
  $("app").classList.add("hidden");
});
