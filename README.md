# GCal Widget — Google Calendar para Windows (Estilo macOS)

> Widget desktop leve e seguro para **Google Calendar** no Windows 10/11, com design inspirado no **macOS** (glassmorphism, tipografia limpa, números tabulares e modos Claro/Escuro), construído com **Tauri 2 (Rust + WebView2)** e **React + TypeScript**.

---

## Visual do Aplicativo

| Agenda (Tema Escuro) | Configurações (Tema Claro) |
| :---: | :---: |
| ![Agenda em Tema Escuro](./docs/screenshots/agenda-dark.png) | ![Configurações em Tema Claro](./docs/screenshots/settings-light.png) |

---

## Funcionalidades

### 1. Integração Segura com Google Calendar (OAuth 2.0 PKCE)
- **Login via Navegador Padrão:** Você nunca digita sua senha no widget. A autenticação usa **OAuth 2.0 com PKCE (`S256`)**, validação `state` anti-CSRF e servidor loopback efêmero (`127.0.0.1`).
- **Cofre Nativo do Windows:** `Client ID`, `Client Secret`, `access_token` e `refresh_token` são armazenados exclusivamente no **Windows Credential Manager (DPAPI)** — nunca em texto plano.
- **Múltiplos Calendários:** Sincroniza sua agenda principal, feriados (*Feriados no Brasil*), aniversários e calendários secundários ativos na conta.
- **Alternativa Rápida (Secret ICS):** Suporte opcional a URLs secretas iCal (`.ics`) para visualização rápida sem precisar configurar OAuth.

### 2. Agenda, Navegação e Edição de Atividades
- **Card "Próxima Reunião":** Contagem regressiva em tempo real, badge do calendário e botões **1-click "Entrar no Meet"** (suporta Google Meet, Zoom e Microsoft Teams) e **Copiar link**.
- **Navegação entre Dias (`‹` / `Hoje` / `›`):** Volte ou avance dias livremente no cabeçalho, com retorno rápido para **Hoje**.
- **Detalhes e Edição:** Clique em qualquer atividade para visualizar a descrição/anotações completas, abrir diretamente no Google Calendar ou **Editar** título, data início/fim (inclusive eventos que atravessam múltiplos dias), horário, local e anotações.
- **Filtros Rápidos & Linha "Agora":** Filtre por categoria (*Todos*, *Trabalho*, *Pessoal*, *Foco*) com indicador visual do horário atual.

### 3. Modos de Exibição e Bandeja do Sistema
- **Modo Popover na Bandeja:** Ícone minimalista na bandeja do relógio do Windows com **badge numérico estilo celular** (`1`–`9` e `9+`) que limpa automaticamente quando você abre e lê as notificações.
- **Modo Widget Fixo no Desktop:** Fixa o widget na área de trabalho (`Win + D` resiliente e oculto do `Alt + Tab`), com arraste fluido sem piscar, memória automática da última posição e opção **Bloquear movimentação** (via clique direito ou Configurações).
- **Lembretes Nativos:** Dispara notificação do Windows 10 minutos antes das reuniões e incrementa o badge da bandeja.

### 4. Performance e Modo Offline
- **Cache Offline SQLite (WAL):** Salva snapshots locais por data (com limpeza automática > 30 dias). Sem internet, exibe o cache local com banner indicando há quanto tempo foi sincronizado.
- **Sync Automático Consciente:** Atualiza no intervalo escolhido (`5m` / `10m` / `15m`) e pausa timers quando o widget está oculto (`document.hidden`).
- **Aparência Configurável:** Temas **Escuro** e **Claro**, **Opacidade do Fundo (`0%`–`95%`)**, **Desfoque / Blur (`0px`–`32px`)** e preset **`100% Transparente`** mantendo fontes e bordas nítidas.

---

## Como Configurar seu Google Client ID (Uso Pessoal)

Por segurança, o aplicativo não traz credenciais embutidas no código — você informa o seu próprio Client ID nas Configurações:

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) e crie um projeto (ex.: `GCal Widget`).
2. Em **APIs e serviços → Biblioteca**, ative a **Google Calendar API**.
3. Em **Google Auth Platform → Público-alvo (Audience)**, escolha **Externo** e adicione o seu e-mail em **Usuários de teste** (*Test users*).
4. Em **Clientes / Credenciais**, crie um cliente OAuth do tipo **Aplicativo para computador (Desktop app)**.
5. Copie o **Client ID** e o **Client Secret** (`GOCSPX-...`).
6. No widget, abra **Configurações (`⚙`)**, cole os dois campos, clique em **Salvar ID** e depois em **Conectar com Google**.

---

## Stack & Estrutura do Projeto

- **Frontend:** React 18, TypeScript, Vite, CSS Tokens (`tabular-nums`, Glassmorphism).
- **Backend Desktop:** Rust + Tauri 2 (`windows-sys`, `window-vibrancy`, `keyring`, `reqwest` com `rustls`, `rusqlite` em modo WAL).
- **Testes:** Vitest + Testing Library (Frontend) e `cargo test` (Backend Rust).
- **CI/CD:** GitHub Actions em `.github/workflows/ci.yml`.

```text
├── src/                    # Interface React, serviços (.ics, OAuth, cache, bandeja, notificações) e testes Vitest
├── src-tauri/              # Backend Rust (OAuth PKCE, Credential Manager, SQLite WAL, Bandeja, Win32/DWM)
├── docs/screenshots/       # Capturas de tela usadas neste README
├── scripts/setup-env.ps1   # Script PowerShell auxiliar de ambiente no disco D:
├── PROJECT_SPEC.md         # Especificação técnica e regras de governança
└── TEST_PLAN.md            # Matriz de testes por funcionalidade
```

---

## Desenvolvimento, Testes e Build

```powershell
# Instalar dependências do frontend
npm install

# Rodar testes do Frontend (Vitest)
npm test

# Rodar testes do Backend (Rust)
cd src-tauri
cargo test
cd ..

# Executar em modo desenvolvimento
npm run tauri dev

# Gerar instaladores Windows (.exe NSIS e .msi)
npm run tauri build
```
