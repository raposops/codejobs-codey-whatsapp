# Guia de Deploy na VPS — Agente Codey (Codejobs WhatsApp)

Este guia leva o **Codey** para rodar **24/7 na sua VPS** em **modo informativo (`DATA_ADAPTER_MODE=informative`)** — sem necessidade de banco de dados — conectado diretamente à sua **Evolution API v2** (`https://evo.fidustecnologia.com.br`).

---

## 1. Pré-requisitos na VPS

- **Subdomínio apontado para o IP da VPS** (DNS registro `A`), por exemplo:
  `codey.fidustecnologia.com.br` → IP da VPS
- **Docker + Docker Compose** (ou painel como **EasyPanel**, **Portainer** ou **Coolify**)
- **Proxy Reverso HTTPS** (Nginx, Traefik, Caddy ou o proxy automático do EasyPanel/Coolify) apontando o subdomínio para a porta `3000` do container `codejobs-codey-whatsapp`.

---

## 2. Variáveis de Ambiente de Produção (`.env` na VPS)

Crie o arquivo `.env` na pasta do projeto na VPS (ou preencha na aba *Environment* do EasyPanel/Portainer):

```env
NODE_ENV=production
PORT=3000
HOST=0.0.0.0

# Modo informativo (sem banco de dados; consulta de vagas conforme Seção 2.2 do Manual)
DATA_ADAPTER_MODE=informative

# LLM (Google Gemini)
LLM_PROVIDER=gemini
GEMINI_API_KEY=<SUA_GEMINI_API_KEY>
GEMINI_MODEL=gemini-3.5-flash-lite

# Evolution API v2
EVOLUTION_API_URL=https://evo.fidustecnologia.com.br
EVOLUTION_API_KEY=<SUA_EVOLUTION_API_KEY>
EVOLUTION_INSTANCE_NAME=Agent Codejobs
EVOLUTION_WEBHOOK_SECRET=<MESMO_SEGREDO_FORTE_USADO_NO_WEBHOOK>
EVOLUTION_ENFORCE_WEBHOOK_SECRET=true
EVOLUTION_TYPING_DELAY_MS=1200

# Regras Comerciais e URLs Oficiais da Codejobs
CODEJOBS_SITE_URL=https://www.codejobs.com.br/
CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL=US$ 2,99
CODEJOBS_JOBS_URL=https://www.codejobs.com.br/jobs
CODEJOBS_CANDIDATES_URL=https://www.codejobs.com.br/candidates
CODEJOBS_HOME_PT_URL=https://www.codejobs.com.br/pt/home
CODEJOBS_PLANS_URL=https://www.codejobs.com.br/
CODEJOBS_PASSWORD_RECOVERY_URL=https://www.codejobs.com.br/
CODEJOBS_B2B_URL=https://www.codejobs.com.br/
CODEJOBS_PRIVACY_URL=https://www.codejobs.com.br/

# Opcional: Webhooks internos de transferência humana / leads B2B e chave de KPIs
HANDOFF_WEBHOOK_URL=
HANDOFF_WEBHOOK_SECRET=
B2B_LEAD_WEBHOOK_URL=
METRICS_API_KEY=<CHAVE_INTERNA_FORTE>
```

---

## 3. Como Subir na VPS

### Opção A — Docker Compose direto via SSH (Ubuntu / Debian)

1. Envie o projeto para a VPS (via `git clone` de um repositório privado ou `scp`/`rsync`):
   ```bash
   mkdir -p /opt/codejobs-codey-whatsapp
   cd /opt/codejobs-codey-whatsapp
   ```
   *(Se copiar via `scp` do Windows, não copie `node_modules` nem `dist` — o `Dockerfile` faz o build limpo dentro do container.)*

2. Crie o `.env` conforme a Seção 2 acima e suba o container:
   ```bash
   docker compose -f docker-compose.vps.yml up -d --build
   ```

3. Verifique se subiu saudável:
   ```bash
   docker logs -f codejobs-codey-whatsapp
   curl -s http://127.0.0.1:3000/health
   ```
   Resposta esperada:
   ```json
   {
     "status": "ok",
     "whatsappProvider": "evolution-api-v2",
     "instance": "Agent Codejobs",
     "evolutionState": "open",
     "dataMode": "informative",
     "llmProvider": "gemini"
   }
   ```

4. **HTTPS com Nginx + Certbot** (caso não use EasyPanel/Traefik):
   ```nginx
   server {
       server_name codey.fidustecnologia.com.br;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```
   Em seguida gere o SSL automático:
   ```bash
   sudo certbot --nginx -d codey.fidustecnologia.com.br
   ```

### Opção B — EasyPanel / Coolify / Portainer (Ainda mais rápido!)

1. Suba o projeto em um repositório Git privado (GitHub/GitLab).
2. No **EasyPanel / Coolify**, crie um novo serviço **App (Dockerfile)** apontando para o repositório (ele detecta automaticamente o `Dockerfile` na raiz).
3. Em **Environment**, cole as variáveis da Seção 2 acima.
4. Em **Domains**, vincule `https://codey.fidustecnologia.com.br` apontando para a porta interna **`3000`**.
5. Clique em **Deploy** e confirme abrindo `https://codey.fidustecnologia.com.br/health` no navegador.

---

## 4. Apontar o Webhook Definitivo da Evolution API para a VPS

Assim que `https://codey.fidustecnologia.com.br/health` retornar `"status": "ok"` e `"evolutionState": "open"`, atualize o webhook da instância `"Agent Codejobs"` para a URL definitiva (substituindo o túnel local antigo!).

Você pode rodar **um único comando** direto do seu PC (ou de dentro da VPS):

```powershell
npx tsx src/cli/setupEvolution.ts "--webhook-url=https://codey.fidustecnologia.com.br/webhook/evolution"
```

*(Ou manualmente no Manager da Evolution API em `https://evo.fidustecnologia.com.br/manager` → instância `Agent Codejobs` → Events → Webhook → URL `https://codey.fidustecnologia.com.br/webhook/evolution`, Header `x-webhook-secret`, Evento `MESSAGES_UPSERT`.)*

---

## 5. Checklist Final Pós-Deploy na VPS

1. `GET https://codey.fidustecnologia.com.br/health` → `status: "ok"`, `dataMode: "informative"`, `evolutionState: "open"`.
2. Mandar `"Olá!"` no WhatsApp → resposta instantânea com a saudação oficial do Codey.
3. Mandar `"Quero vagas de React remoto"` → orienta com filtros da **Seção 2.2** e link oficial `https://www.codejobs.com.br/jobs` (sem nenhuma vaga fictícia).
4. Mandar `"Preciso pagar para ter acesso às vagas?"` → informa que não é gratuito (assinatura a partir de US$ 2,99) e direciona ao site oficial.
5. Mandar `"Quais os planos existentes e os valores?"` → direciona direto para `https://www.codejobs.com.br/`.
6. Mandar `"Tem como praticar entrevistas em inglês?"` → confirma que temos entrevistas simuladas em inglês exclusivamente no plano pago.
7. *(Opcional)* Configurar monitor de uptime (UptimeRobot / BetterStack) checando `GET https://codey.fidustecnologia.com.br/health` a cada 5 minutos.
