# GCal Widget (Windows / macOS Style)

Widget desktop leve para **Google Calendar** no Windows 10/11 com estética inspirada no **macOS**, construído com **Tauri 2 (Rust + WebView2)** e **React + TypeScript**.

## Funcionalidades
- **Login Seguro Google OAuth 2.0 (PKCE):** Autenticação via navegador padrão com servidor loopback efêmero (`127.0.0.1`), salvando `Client ID`, `Client Secret` e tokens exclusivamente no **Windows Credential Manager** (DPAPI).
- **Múltiplos Calendários:** Sincroniza agenda principal, feriados (*Feriados no Brasil*), aniversários e calendários secundários.
- **Link Secreto `.ics` (Alternativa Rápida):** Suporte opcional a feeds iCal secretos sem precisar configurar OAuth.
- **Cache Offline SQLite (WAL) + Sync Automático:** Funciona offline exibindo o cache local e atualiza no intervalo configurado (`5m` / `10m` / `15m`).
- **Modos de Exibição:**
  - **Popover na Bandeja:** Ícone minimalista na bandeja do Windows com badge numérico (`1`–`9` e `9+`) que limpa ao abrir e ler.
  - **Widget Fixo no Desktop:** Fixado na área de trabalho (`Win + D` resiliente, oculto do `Alt + Tab`), com arraste fluido, memória da última posição e opção **Bloquear movimentação** no clique direito.
- **Aparência Configurável:** Temas Claro e Escuro, controle de opacidade (`0%`–`95%`) e desfoque (`0px`–`32px`).
- **Detalhes & Edição:** Clique em qualquer evento para ver anotações, abrir no navegador, entrar no Meet/Zoom ou editar título, data início/fim, horário, local e descrição.

## Como configurar seu Google Client ID (Uso Pessoal)
1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) e crie um projeto.
2. Ative a **Google Calendar API**.
3. Em **Público-alvo (Audience)**, configure como **Externo** e adicione seu e-mail em **Usuários de teste**.
4. Crie uma credencial OAuth do tipo **Aplicativo para computador (Desktop app)**.
5. Abra as **Configurações (`⚙`)** no widget, cole o **Client ID** e o **Client Secret (`GOCSPX-...`)**, clique em **Salvar ID** e depois em **Conectar com Google**.

## Desenvolvimento e Testes
```powershell
# Instalar dependências
npm install

# Rodar testes do Frontend (Vitest)
npm test

# Rodar testes do Backend (Rust)
cd src-tauri
cargo test

# Rodar em modo desenvolvimento
npm run tauri dev

# Gerar instaladores (.exe / .msi)
npm run tauri build
```
