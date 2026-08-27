// ============ orb ticks (decorative) ============
const ticksG = document.getElementById('ticks');
for (let i = 0; i < 24; i++) {
  const angle = (i / 24) * Math.PI * 2;
  const r1 = 36, r2 = 40;
  const x1 = 44 + r1 * Math.cos(angle), y1 = 44 + r1 * Math.sin(angle);
  const x2 = 44 + r2 * Math.cos(angle), y2 = 44 + r2 * Math.sin(angle);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', x1); line.setAttribute('y1', y1);
  line.setAttribute('x2', x2); line.setAttribute('y2', y2);
  line.setAttribute('class', 'tick');
  ticksG.appendChild(line);
}

// ============ dom refs ============
const bootOverlay = document.getElementById('bootOverlay');
const bootBtn = document.getElementById('bootBtn');
const appRoot = document.getElementById('appRoot');
const orb = document.getElementById('orb');
const caption = document.getElementById('caption');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const feed = document.getElementById('feed');
const mainEl = document.getElementById('main');
const sendBtn = document.getElementById('sendBtn');
const textInput = document.getElementById('textInput');
const voiceToggle = document.getElementById('voiceToggle');
const micToggle = document.getElementById('micToggle');
const clearBtn = document.getElementById('clearBtn');
const unsupportedNote = document.getElementById('unsupportedNote');

// ============ state ============
let voiceEnabled = true;
let alwaysListening = false;
let recognitionActive = false;
let suppressAutoRestart = false;
let isProcessing = false;
let history = JSON.parse(localStorage.getItem('jarvis:history') || '[]');

// ============ ui helpers ============
function setOrbState(state) {
  orb.classList.remove('listening', 'speaking', 'processing');
  if (state) orb.classList.add(state);
  const map = {
    listening: ['OUVINDO', true],
    processing: ['PROCESSANDO', true],
    speaking: ['FALANDO', true],
    idle: ['EM ESPERA', false]
  };
  const [label, busy] = map[state || 'idle'];
  statusText.textContent = label;
  statusDot.classList.toggle('busy', busy);
}
function setCaption(text) { caption.textContent = text; }
function clearEmptyState() { const e = feed.querySelector('.empty-state'); if (e) e.remove(); }

function addMessage(role, content) {
  clearEmptyState();
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + role;
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = role === 'user' ? 'VOCÊ' : role === 'jarvis' ? 'JARVIS' : 'SISTEMA';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = content;
  wrap.appendChild(meta); wrap.appendChild(bubble);
  feed.appendChild(wrap);
  mainEl.scrollTop = mainEl.scrollHeight;
}
function addTyping() {
  clearEmptyState();
  const wrap = document.createElement('div');
  wrap.className = 'msg jarvis'; wrap.id = 'typingIndicator';
  const bubble = document.createElement('div');
  bubble.className = 'bubble typing';
  bubble.innerHTML = '<span></span><span></span><span></span>';
  wrap.appendChild(bubble); feed.appendChild(wrap);
  mainEl.scrollTop = mainEl.scrollHeight;
}
function removeTyping() { const el = document.getElementById('typingIndicator'); if (el) el.remove(); }

function saveHistoryLocal() { localStorage.setItem('jarvis:history', JSON.stringify(history)); }
function renderSavedHistory() {
  if (history.length) {
    clearEmptyState();
    history.forEach(m => addMessage(m.role === 'user' ? 'user' : 'jarvis', m.content));
  }
}

// ============ speech: pause/resume recognition around TTS playback ============
function pauseForSpeech() { suppressAutoRestart = true; if (recognitionActive && recognition) recognition.stop(); }
function resumeAfterSpeech() { suppressAutoRestart = false; if (alwaysListening) startRecognition(); }

async function speak(text) {
  pauseForSpeech();
  setOrbState('speaking');
  setCaption('Falando...');
  try {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!res.ok) throw new Error('tts-failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    await new Promise((resolve) => {
      audio.onended = resolve;
      audio.onerror = resolve;
      audio.play().catch(resolve);
    });
    URL.revokeObjectURL(url);
  } catch (e) {
    // fallback: browser's built-in voice if ElevenLabs isn't configured or fails
    await new Promise((resolve) => {
      if (!window.speechSynthesis) { resolve(); return; }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'pt-BR';
      utter.onend = resolve; utter.onerror = resolve;
      window.speechSynthesis.speak(utter);
    });
  }
  setOrbState('idle');
  setCaption(alwaysListening ? 'Diga "Jarvis" para falar comigo.' : 'Pronto, Pedro.');
  resumeAfterSpeech();
}

// ============ boot riff (synthesized power-chord stab; drop your own file at boot-riff.mp3 to override) ============
function playSynthRiff() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    function makeDistortionCurve(amount) {
      const n = 44100; const curve = new Float32Array(n); const deg = Math.PI / 180;
      for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; curve[i] = (3 + amount) * x * 20 * deg / (Math.PI + amount * Math.abs(x)); }
      return curve;
    }
    const dist = ctx.createWaveShaper();
    dist.curve = makeDistortionCurve(400);
    dist.oversample = '4x';
    const master = ctx.createGain();
    master.gain.value = 0.35;
    dist.connect(master);
    master.connect(ctx.destination);

    const notes = [82.41, 82.41, 82.41, 110.00, 82.41, 73.42, 82.41];
    let t = ctx.currentTime + 0.02;
    notes.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.9, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g); g.connect(dist);
      osc.start(t); osc.stop(t + 0.18);
      t += 0.17;
    });

    const bufferSize = ctx.sampleRate * 0.4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) { data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2); }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4000;
    const noiseGain = ctx.createGain(); noiseGain.gain.value = 0.25;
    noise.connect(hp); hp.connect(noiseGain); noiseGain.connect(ctx.destination);
    noise.start(ctx.currentTime);
  } catch (e) { /* audio unavailable, ignore */ }
}
function playBootRiff() {
  // tries your own public/boot-riff.mp3 first; falls back to the synthesized riff above
  try {
    const audio = new Audio('boot-riff.mp3');
    audio.volume = 0.6;
    let settled = false;
    const done = () => { settled = true; };
    audio.addEventListener('canplaythrough', () => { audio.play().then(done).catch(() => { if (!settled) { done(); playSynthRiff(); } }); }, { once: true });
    audio.addEventListener('error', () => { if (!settled) { done(); playSynthRiff(); } }, { once: true });
    audio.load();
    setTimeout(() => { if (!settled) { settled = true; playSynthRiff(); } }, 1200);
  } catch (e) {
    playSynthRiff();
  }
}

// ============ boot sequence ============
bootBtn.addEventListener('click', () => {
  bootOverlay.classList.add('hidden');
  setTimeout(() => { bootOverlay.style.display = 'none'; }, 400);
  appRoot.style.display = 'flex';

  // start listening immediately, inside the click gesture, so the browser grants mic access
  alwaysListening = true;
  micToggle.classList.add('active');
  startRecognition();

  runBootSequence();
});

async function runBootSequence() {
  playBootRiff();
  const hour = new Date().getHours();
  let greeting;
  if (hour >= 5 && hour < 12) greeting = 'Bom dia, Pedro.';
  else if (hour >= 12 && hour < 18) greeting = 'Boa tarde, Pedro.';
  else greeting = 'Boa noite, Pedro.';

  renderSavedHistory();
  connectEvents();
  loadAgendaPanel();

  await new Promise(r => setTimeout(r, 900)); // let the riff play out a bit before speaking
  if (voiceEnabled) {
    await speak(greeting + ' Sistemas online.');
  } else {
    addMessage('jarvis', greeting + ' Sistemas online.');
  }
}

// ============ chat ============
async function askJarvis(userText) {
  addMessage('user', userText);
  history.push({ role: 'user', content: userText });
  isProcessing = true;
  setOrbState('processing');
  setCaption('Pensando...');
  addTyping();
  pauseForSpeech();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: history.slice(0, -1), message: userText })
    });
    const data = await res.json();
    removeTyping();

    if (!res.ok) {
      addMessage('system', 'Erro: ' + (data.error || 'falha ao contatar o Jarvis.'));
      isProcessing = false; setOrbState('idle'); setCaption('Pronto, Pedro.');
      resumeAfterSpeech();
      return;
    }

    const reply = data.reply;
    history.push({ role: 'assistant', content: reply });
    saveHistoryLocal();
    addMessage('jarvis', reply);
    isProcessing = false;

    if (voiceEnabled) {
      await speak(reply);
    } else {
      setOrbState('idle'); setCaption('Pronto, Pedro.');
      resumeAfterSpeech();
    }
  } catch (e) {
    removeTyping();
    addMessage('system', 'Erro de conexão ao falar com o Jarvis.');
    isProcessing = false; setOrbState('idle'); setCaption('Sem conexão no momento.');
    resumeAfterSpeech();
  }
}

function sendText() {
  const val = textInput.value.trim();
  if (!val || isProcessing) return;
  textInput.value = '';
  askJarvis(val);
}
sendBtn.addEventListener('click', sendText);
textInput.addEventListener('keydown', e => { if (e.key === 'Enter') sendText(); });

clearBtn.addEventListener('click', () => {
  history = [];
  saveHistoryLocal();
  feed.innerHTML = '<div class="empty-state">Diga <b>"Jarvis"</b> seguido do seu pedido, ou digite abaixo.</div>';
  setCaption(alwaysListening ? 'Diga "Jarvis" para falar comigo.' : 'Pronto, Pedro.');
});

voiceToggle.addEventListener('click', () => {
  voiceEnabled = !voiceEnabled;
  voiceToggle.classList.toggle('active', voiceEnabled);
  voiceToggle.textContent = voiceEnabled ? '🔊' : '🔇';
  if (!voiceEnabled && window.speechSynthesis) window.speechSynthesis.cancel();
});

// ============ speech recognition (always-listening wake word) ============
const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognitionCtor) {
  recognition = new SpeechRecognitionCtor();
  recognition.lang = 'pt-BR';
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onstart = () => {
    recognitionActive = true;
    if (alwaysListening) { setOrbState('listening'); setCaption('Diga "Jarvis" para falar comigo.'); }
  };

  recognition.onresult = (event) => {
    const last = event.results[event.results.length - 1];
    const transcript = last[0].transcript.trim();
    if (!last.isFinal) {
      const lowerInterim = transcript.toLowerCase();
      if (lowerInterim.includes('jarvis')) setCaption(transcript);
      return;
    }
    const lower = transcript.toLowerCase();
    const wakeIdx = lower.lastIndexOf('jarvis');
    if (wakeIdx === -1) return; // not addressed to Jarvis, ignore

    const command = transcript.slice(wakeIdx + 'jarvis'.length).replace(/^[,:\s-]+/, '').trim();
    if (!command) {
      speak('Sim?');
      return;
    }
    if (!isProcessing) askJarvis(command);
  };

  recognition.onerror = (event) => {
    recognitionActive = false;
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      alwaysListening = false;
      micToggle.classList.remove('active');
      setOrbState('idle');
      setCaption('Permissão de microfone negada.');
    }
  };

  recognition.onend = () => {
    recognitionActive = false;
    if (alwaysListening && !suppressAutoRestart) {
      setTimeout(startRecognition, 300);
    }
  };
} else {
  unsupportedNote.style.display = 'block';
  micToggle.disabled = true;
}

function startRecognition() {
  if (!SpeechRecognitionCtor || recognitionActive) return;
  try { recognition.start(); } catch (e) { /* already starting */ }
}

micToggle.addEventListener('click', () => {
  if (!SpeechRecognitionCtor) return;
  alwaysListening = !alwaysListening;
  micToggle.classList.toggle('active', alwaysListening);
  if (alwaysListening) {
    startRecognition();
    setCaption('Diga "Jarvis" para falar comigo.');
  } else {
    suppressAutoRestart = true;
    if (recognitionActive) recognition.stop();
    setOrbState('idle');
    setCaption('Pronto, Pedro.');
    suppressAutoRestart = false;
  }
});

// ============ live reminders via SSE ============
function connectEvents() {
  try {
    const es = new EventSource('/api/events');
    es.onmessage = async (e) => {
      const data = JSON.parse(e.data);
      if (data.type === 'reminder') {
        const label = data.itemType === 'compromisso' ? 'Compromisso' : 'Lembrete';
        addMessage('system', '🔔 ' + label + ': ' + data.title);
        if (window.Notification && Notification.permission === 'granted') {
          try { new Notification('Jarvis', { body: data.title }); } catch (err) { /* ignore */ }
        }
        if (voiceEnabled) await speak(label + ': ' + data.title);
        loadAgendaPanel();
      }
    };
  } catch (e) { /* SSE unavailable */ }
}

// ============ agenda panel ============
const agendaToggle = document.getElementById('agendaToggle');
const agendaBadge = document.getElementById('agendaBadge');
const agendaPanel = document.getElementById('agendaPanel');
const panelOverlay = document.getElementById('panelOverlay');
const panelClose = document.getElementById('panelClose');
const pendingWrap = document.getElementById('agendaListPending');
const doneWrap = document.getElementById('agendaListDone');
const doneSection = document.getElementById('agendaDoneWrap');

function openPanel() { agendaPanel.classList.add('open'); panelOverlay.classList.add('open'); loadAgendaPanel(); }
function closePanel() { agendaPanel.classList.remove('open'); panelOverlay.classList.remove('open'); }
agendaToggle.addEventListener('click', openPanel);
panelClose.addEventListener('click', closePanel);
panelOverlay.addEventListener('click', closePanel);

function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function agendaRow(item) {
  const row = document.createElement('div');
  row.className = 'agenda-item' + (item.done ? ' done' : '');
  const icon = item.type === 'compromisso' ? '📅' : '🔔';
  const rec = item.recurring !== 'nenhuma' ? ' ↻' : '';
  row.innerHTML =
    '<div class="agenda-time">' + item.display + rec + '</div>' +
    '<div class="agenda-body">' +
      '<div class="agenda-title">' + icon + ' ' + escapeHtml(item.title) + '</div>' +
      (item.notes ? '<div class="agenda-notes">' + escapeHtml(item.notes) + '</div>' : '') +
    '</div>' +
    '<div class="agenda-actions">' +
      (item.done ? '' : '<button class="ag-complete" data-id="' + item.id + '" title="Concluir">✓</button>') +
      '<button class="ag-delete" data-id="' + item.id + '" title="Remover">✕</button>' +
    '</div>';
  return row;
}
async function loadAgendaPanel() {
  try {
    const res = await fetch('/api/agenda');
    const data = await res.json();
    const items = data.items || [];
    const pending = items.filter(i => !i.done);
    const done = items.filter(i => i.done).slice(-8).reverse();

    pendingWrap.innerHTML = '';
    if (pending.length === 0) pendingWrap.innerHTML = '<div class="agenda-empty">Nada agendado ainda.</div>';
    else pending.forEach(i => pendingWrap.appendChild(agendaRow(i)));

    doneWrap.innerHTML = '';
    done.forEach(i => doneWrap.appendChild(agendaRow(i)));
    doneSection.style.display = done.length ? 'block' : 'none';

    agendaBadge.style.display = pending.length ? 'flex' : 'none';
    agendaBadge.textContent = pending.length;
  } catch (e) { /* server might be waking up; ignore */ }
}
document.getElementById('agendaPanel').addEventListener('click', async (e) => {
  const completeBtn = e.target.closest && e.target.closest('.ag-complete');
  const deleteBtn = e.target.closest && e.target.closest('.ag-delete');
  if (completeBtn) { await fetch('/api/agenda/' + completeBtn.dataset.id + '/complete', { method: 'PATCH' }); loadAgendaPanel(); }
  if (deleteBtn) { await fetch('/api/agenda/' + deleteBtn.dataset.id, { method: 'DELETE' }); loadAgendaPanel(); }
});

document.getElementById('qaAdd').addEventListener('click', async () => {
  const title = document.getElementById('qaTitle').value.trim();
  const type = document.getElementById('qaType').value;
  const recurring = document.getElementById('qaRecurring').value;
  const datetime = document.getElementById('qaDatetime').value;
  if (!title || !datetime) return;
  await fetch('/api/agenda', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, title, datetime, recurring })
  });
  document.getElementById('qaTitle').value = '';
  document.getElementById('qaDatetime').value = '';
  loadAgendaPanel();
});

// notification permission banner
const notifBanner = document.getElementById('notifBanner');
if (window.Notification && Notification.permission === 'default') notifBanner.style.display = 'flex';
document.getElementById('notifBtn').addEventListener('click', () => {
  if (window.Notification) Notification.requestPermission().then(() => { notifBanner.style.display = 'none'; });
});
