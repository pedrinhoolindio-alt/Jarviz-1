# Jarvis — assistente pessoal (voz + agenda)

App completo: servidor Node/Express + frontend. Conversa com Claude, fala com voz da ElevenLabs,
guarda lembretes/compromissos no servidor e te avisa quando chega a hora.

## O que funciona 24/7 uma vez hospedado
- Servidor, agenda e lembretes (a checagem roda no servidor a cada 15s, independente de alguém estar com o site aberto).
- Chat por texto, de qualquer aparelho, a qualquer hora.

## O que só funciona com a aba do navegador aberta
- Escutar "Jarvis" e reagir por voz. Isso é uma limitação de navegador/SO — nenhum site consegue
  escutar o microfone em segundo plano sem uma aba ativa. Se um lembrete vencer sem ninguém com a
  aba aberta, ele fica pendente e você recebe o aviso assim que abrir o site de novo.

## 1. Configurar as chaves

Copie `.env.example` para `.env` e preencha:

```
cp .env.example .env
```

- **ANTHROPIC_API_KEY**: crie em https://console.anthropic.com → API Keys. É cobrado por uso (pouco,
  para uso pessoal).
- **ELEVENLABS_API_KEY**: crie uma conta em https://elevenlabs.io → ícone de perfil → API Keys. O plano
  gratuito já dá uma cota mensal de caracteres.
- **ELEVENLABS_VOICE_ID**: em elevenlabs.io, vá em "Voice Library", ouça algumas vozes, escolha uma e
  copie o "Voice ID" dela (o modelo usado, `eleven_multilingual_v2`, fala português com qualquer voz
  da biblioteca).
- **AUTH_USER / AUTH_PASS** (opcional, mas recomendado): como o site vai ficar público na internet,
  defina um usuário e senha aqui para não deixar sua agenda pessoal aberta para qualquer um com o link.

## 2. Rodar localmente (para testar antes de publicar)

```
npm install
npm start
```

Abra http://localhost:3000, clique em "LIGAR" (isso ativa o microfone e toca a saudação).

## 3. Colocar online, sempre ligado

Qualquer serviço que rode Node.js funciona. Sugestão simples (Render.com):

1. Suba esta pasta para um repositório no GitHub (sem o `.env` — ele já está no `.gitignore`).
2. Em https://render.com, crie um **New Web Service** apontando para o repositório.
3. Build command: `npm install` — Start command: `npm start`.
4. Em "Environment", adicione as mesmas variáveis do seu `.env` (ANTHROPIC_API_KEY, ELEVENLABS_API_KEY,
   ELEVENLABS_VOICE_ID, TIMEZONE, AUTH_USER, AUTH_PASS).
5. Deploy. Você recebe uma URL pública tipo `https://seu-jarvis.onrender.com`, acessível do celular
   ou computador, de qualquer lugar.

Alternativas equivalentes: Railway, Fly.io, um VPS qualquer com PM2. A única exigência é Node.js 18+.

**Sobre o plano gratuito do Render**: ele "dorme" depois de um tempo sem acesso e demora alguns
segundos para acordar na próxima visita — os lembretes deixam de ser checados enquanto está dormindo.
Para checagem de lembretes 24/7 sem interrupção, é necessário um plano pago (bem barato, a partir de
uns poucos dólares por mês) ou um VPS próprio.

## 4. Trocar o som de ligar por uma música sua

Por padrão, ao clicar em "LIGAR" toca um riff de guitarra distorcida **sintetizado no navegador**
(não é uma música existente — evita qualquer questão de direitos autorais). Se você quiser usar uma
faixa real que você possui os direitos de uso, coloque um arquivo `boot-riff.mp3` dentro da pasta
`public/` — o app detecta e toca esse arquivo automaticamente, sem precisar mexer em código.

## 5. Comandos de voz

Depois de clicar em "LIGAR", o Jarvis já fica sempre ouvindo. Basta dizer **"Jarvis"** seguido do
pedido, por exemplo:
- "Jarvis, me lembra de tomar remédio todo dia às 20h"
- "Jarvis, o que eu tenho pra hoje?"
- "Jarvis, marca uma reunião amanhã às 9h"
- "Jarvis, apaga o lembrete do remédio"

O botão 🎙️ no topo liga/desliga essa escuta contínua. O botão 🔊 liga/desliga a voz das respostas.
O botão 📋 abre o painel da agenda (dá pra adicionar/concluir/remover itens manualmente também).

Reconhecimento de voz funciona de forma confiável apenas no **Google Chrome** (é uma limitação da
Web Speech API, não do app).
