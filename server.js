require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const basicAuth = require('basic-auth');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
const TIMEZONE = process.env.TIMEZONE || 'America/Fortaleza';
const AUTH_USER = process.env.AUTH_USER;
const AUTH_PASS = process.env.AUTH_PASS;

// Basic auth disabled per configuration
app.use(express.static(__dirname));

// ---------- timezone helpers ----------
// Converte uma string local ingenua "AAAA-MM-DDTHH:mm" (no fuso TIMEZONE) para um Date UTC correto.
function zonedTimeToUtc(naiveStr, timeZone) {
  const [datePart, timePart] = naiveStr.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = (timePart || '00:00').split(':').map(Number);
  const asUTC = Date.UTC(y, m - 1, d, hh, mm);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const parts = dtf.formatToParts(new Date(asUTC));
  const map = {};
  parts.forEach(p => { map[p.type] = p.value; });
  const hour24 = map.hour === '24' ? 0 : Number(map.hour);
  const asZoned = Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day), hour24, Number(map.minute), Number(map.second));
  const offset = asZoned - asUTC;
  return new Date(asUTC - offset);
}
function dayKeyOf(d) { return d.toLocaleDateString('en-CA', { timeZone: TIMEZONE }); }
function displayInZone(utcDate) {
  const now = new Date();
  const todayKey = dayKeyOf(now);
  const itemKey = dayKeyOf(utcDate);
  const tomorrowKey = dayKeyOf(new Date(now.getTime() + 86400000));
  const time = utcDate.toLocaleString('pt-BR', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' });
  if (itemKey === todayKey) return 'Hoje ' + time;
  if (itemKey === tomorrowKey) return 'Amanha ' + time;
  return utcDate.toLocaleString('pt-BR', { timeZone: TIMEZONE, weekday: 'short', day: '2-digit', month: '2-digit' }) + ' ' + time;
}
function nowNiceString() {
  return new Date().toLocaleString('pt-BR', {
    timeZone: TIMEZONE, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

// ---------- agenda persistence (simple JSON file) ----------
const DATA_FILE = path.join(__dirname, 'agenda.json');
function loadAgenda() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { return []; }
}
function persistAgenda() { fs.writeFileSync(DATA_FILE, JSON.stringify(agenda, null, 2)); }
let agenda = loadAgenda();

function genId() { return 'id' + Date.now() + Math.random().toString(36).slice(2, 7); }
function serializeItem(item) {
  return {
    id: item.id, type: item.type, title: item.title, notes: item.notes || '',
    recurring: item.recurring, done: item.done,
    dueAt: item.dueAt, display: displayInZone(new Date(item.dueAt))
  };
}

// ---------- agenda actions shared by the chat tools and the REST panel ----------
function toolAddItem(input) {
  if (!input.datetime || !input.title) return { ok: false, message: 'Faltam campos obrigatorios (title, datetime).' };
  const dueDate = zonedTimeToUtc(input.datetime, TIMEZONE);
  const item = {
    id: genId(),
    type: input.type === 'compromisso' ? 'compromisso' : 'lembrete',
    title: input.title,
    dueAt: dueDate.toISOString(),
    recurring: ['diaria', 'semanal'].includes(input.recurring) ? input.recurring : 'nenhuma',
    notes: input.notes || '',
    done: false,
    notified: false
  };
  agenda.push(item);
  persistAgenda();
  return { ok: true, id: item.id, message: 'Adicionado: ' + item.title + ' em ' + displayInZone(dueDate) };
}
function toolListItems(input) {
  const type = input && input.type;
  let list = agenda.filter(i => !i.done);
  if (type && type !== 'todos') list = list.filter(i => i.type === type);
  list = list.slice().sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  return { items: list.map(i => ({ id: i.id, type: i.type, title: i.title, when: displayInZone(new Date(i.dueAt)), recurring: i.recurring, notes: i.notes })) };
}
function toolRemoveItem(input) {
  const idx = agenda.findIndex(i => i.id === input.id);
  if (idx === -1) return { ok: false, message: 'Item nao encontrado. Use list_items para conferir os ids.' };
  const removed = agenda.splice(idx, 1)[0];
  persistAgenda();
  return { ok: true, message: 'Removido: ' + removed.title };
}
function toolCompleteItem(input) {
  const item = agenda.find(i => i.id === input.id);
  if (!item) return { ok: false, message: 'Item nao encontrado. Use list_items para conferir os ids.' };
  item.done = true;
  persistAgenda();
  return { ok: true, message: 'Concluido: ' + item.title };
}
function executeTool(name, input) {
  switch (name) {
    case 'add_item': return toolAddItem(input || {});
    case 'list_items': return toolListItems(input || {});
    case 'remove_item': return toolRemoveItem(input || {});
    case 'complete_item': return toolCompleteItem(input || {});
    default: return { ok: false, message: 'Ferramenta desconhecida.' };
  }
}

const TOOLS = [
  {
    name: 'add_item',
    description: 'Adiciona um lembrete (ex: tomar remedio) ou compromisso na agenda do usuario.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['lembrete', 'compromisso'] },
        title: { type: 'string', description: 'Descricao curta do lembrete ou compromisso.' },
        datetime: { type: 'string', description: 'Data e hora LOCAL no formato AAAA-MM-DDTHH:mm (sem fuso horario), calculada a partir da data/hora atual informada no system prompt.' },
        recurring: { type: 'string', enum: ['nenhuma', 'diaria', 'semanal'], description: 'Repeticao do item. Use "nenhuma" para eventos unicos.' },
        notes: { type: 'string', description: 'Observacoes adicionais, opcional.' }
      },
      required: ['type', 'title', 'datetime']
    }
  },
  {
    name: 'list_items',
    description: 'Lista os lembretes e/ou compromissos ainda pendentes na agenda, com seus ids.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: ['lembrete', 'compromisso', 'todos'] } } }
  },
  {
    name: 'remove_item',
    description: 'Remove definitivamente um lembrete ou compromisso pelo id (use list_items antes para obter o id).',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
  },
  {
    name: 'complete_item',
    description: 'Marca um lembrete ou compromisso como concluido pelo id (use list_items antes para obter o id).',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
  }
];

function buildSystemPrompt() {
  return 'Voce e Jarvis, o assistente pessoal do Pedro. Responda sempre em portugues do Brasil, de forma direta, natural e levemente formal, sem enrolacao. Quando a resposta for curta o suficiente para ser falada em voz alta, prefira poucas frases; so se estenda se o pedido exigir detalhe tecnico ou uma lista.\n\n' +
    'Data e hora atuais: ' + nowNiceString() + ' (horario de ' + TIMEZONE + ').\n\n' +
    'Voce tem ferramentas para gerenciar a agenda do Pedro (lembretes e compromissos):\n' +
    '- Use add_item para criar itens NOVOS, sempre calculando "datetime" no formato local "AAAA-MM-DDTHH:mm" a partir da data/hora atual acima e do que o usuario pediu (ex: "amanha as 9h", "todo dia as 20h", "daqui a 2 horas").\n' +
    '- Use recurring="diaria" para algo que se repete todo dia (ex: remedio diario), "semanal" para toda semana, ou "nenhuma" para um evento unico.\n' +
    '- Use list_items sempre que precisar saber o que ja esta agendado, e principalmente ANTES de remover ou concluir algo, para pegar o id certo pelo titulo.\n' +
    '- Use remove_item ou complete_item com o id certo quando o usuario pedir para apagar ou marcar algo como feito.\n' +
    '- Ao confirmar uma acao, seja breve e natural (ex: "Beleza, vou te lembrar as 20h de tomar o remedio.").';
}

// ---------- chat endpoint ----------
app.post('/api/chat', async (req, res) => {
  try {
    if (!ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY nao configurada no servidor.' });
    const history = Array.isArray(req.body.history) ? req.body.history : [];
    const userMessage = req.body.message;
    if (!userMessage) return res.status(400).json({ error: 'Mensagem vazia.' });

    let messages = history
      .filter(m => typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content }))
      .concat([{ role: 'user', content: userMessage }]);

    let finalText = null;
    let safety = 0;

    while (finalText === null && safety < 6) {
      safety++;
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1000,
          system: buildSystemPrompt(),
          tools: TOOLS,
          messages
        })
      });
      const data = await r.json();
      if (!r.ok) {
        return res.status(500).json({ error: (data && data.error && data.error.message) || 'Falha ao contatar o Jarvis.' });
      }
      messages.push({ role: 'assistant', content: data.content });

      if (data.stop_reason === 'tool_use') {
        const toolResults = [];
        for (const block of data.content) {
          if (block.type === 'tool_use') {
            const result = executeTool(block.name, block.input);
            toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
          }
        }
        messages.push({ role: 'user', content: toolResults });
        continue;
      } else {
        const textBlocks = (data.content || []).filter(b => b.type === 'text').map(b => b.text);
        finalText = textBlocks.join('\n').trim() || '(sem resposta)';
      }
    }
    if (finalText === null) finalText = 'Nao consegui concluir isso agora, pode tentar de novo?';
    res.json({ reply: finalText });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro interno ao falar com o Jarvis.' });
  }
});

// ---------- speak endpoint (ElevenLabs) ----------
app.post('/api/speak', async (req, res) => {
  try {
    if (!ELEVENLABS_API_KEY) return res.status(500).json({ error: 'ELEVENLABS_API_KEY nao configurada no servidor.' });
    const text = req.body.text;
    if (!text) return res.status(400).json({ error: 'Texto vazio.' });

    const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + ELEVENLABS_VOICE_ID, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': ELEVENLABS_API_KEY,
        'Accept': 'audio/mpeg'
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 }
      })
    });

    if (!r.ok) {
      const errText = await r.text();
      console.error('ElevenLabs error:', errText);
      return res.status(500).json({ error: 'Falha ao gerar audio da voz.' });
    }
    const arrayBuffer = await r.arrayBuffer();
    res.set('Content-Type', 'audio/mpeg');
    res.send(Buffer.from(arrayBuffer));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro interno ao gerar voz.' });
  }
});

// ---------- agenda REST (used by the side panel) ----------
app.get('/api/agenda', (req, res) => {
  const list = agenda.slice().sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  res.json({ items: list.map(serializeItem) });
});
app.post('/api/agenda', (req, res) => res.json(toolAddItem(req.body || {})));
app.patch('/api/agenda/:id/complete', (req, res) => res.json(toolCompleteItem({ id: req.params.id })));
app.delete('/api/agenda/:id', (req, res) => res.json(toolRemoveItem({ id: req.params.id })));

// ---------- SSE: pushes reminders to any connected browser tab ----------
let sseClients = [];
app.get('/api/events', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
  res.write('\n');
  sseClients.push(res);
  req.on('close', () => { sseClients = sseClients.filter(c => c !== res); });
});
function broadcast(event) {
  const payload = 'data: ' + JSON.stringify(event) + '\n\n';
  sseClients.forEach(c => { try { c.write(payload); } catch (e) { /* ignore dead client */ } });
}

function checkDueReminders() {
  const now = new Date();
  let changed = false;
  agenda.forEach(item => {
    if (item.done || item.notified) return;
    if (new Date(item.dueAt) <= now) {
      changed = true;
      broadcast({ type: 'reminder', itemType: item.type, title: item.title });
      if (item.recurring === 'diaria') {
        item.dueAt = new Date(new Date(item.dueAt).getTime() + 86400000).toISOString();
        item.notified = false;
      } else if (item.recurring === 'semanal') {
        item.dueAt = new Date(new Date(item.dueAt).getTime() + 7 * 86400000).toISOString();
        item.notified = false;
      } else {
        item.notified = true;
      }
    }
  });
  if (changed) persistAgenda();
}
setInterval(checkDueReminders, 15000);

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, '0.0.0.0', () => console.log('Jarvis rodando na porta ' + PORT));
