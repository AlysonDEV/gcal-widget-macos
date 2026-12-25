# Especificação do Projeto — Google Calendar Widget (Windows / Estilo macOS)

**Diretório Oficial:** `D:\Aincrad\Development\gcal-widget-macos`  
**Protótipo Visual (Fonte da Verdade):** [prototype.html](./prototype.html)

---

## 1. Objetivo do Produto
Desenvolver um widget de **Google Calendar para Windows 10/11** com estética refinada estilo **macOS** (glassmorphism, tipografia limpa, cantos arredondados, modo claro/escuro), **baixíssimo consumo de CPU e RAM** em segundo plano, suporte offline e integração segura com o Google Calendar.

---

## 2. Arquitetura, Stack e Estratégia de Disco (`D:` + GitHub Actions)

### 2.1. Stack Tecnológica
- **Aplicação Base (MVP / Rápida Entrega):** **Tauri 2** (Backend em **Rust** + Frontend Web leve via **WebView2** nativo do Windows).
- **Evolução de Performance Extrema (opcional pós-v1):** **Rust + Win32/DWM + Slint / Direct2D** (eliminando WebView2 para reduzir RAM para ~12–28 MB).
- **Cache Local (Offline-First):** **SQLite** embarcado (janela deslizante de eventos + `syncToken`).
- **Papel do PowerShell:** Uso **restrito a scripts auxiliares** (`setup.ps1`, checagem de WebView2, registro de inicialização automática, automação de build/diagnóstico). **Não** usar PowerShell/WinForms/WPF para a interface principal.

### 2.2. Estratégia de Ambiente e Build (Protegendo o Disco `C:`)
- **Desenvolvimento local no `D:`:** Código-fonte, dependências Node.js/npm e caches ficam em `D:\Aincrad\Development\gcal-widget-macos` (com `npm_config_cache` no `D:`).
- **Build em Nuvem via GitHub Actions:** Usar runner `windows-latest` no GitHub Actions para compilar o código Rust/C++ e gerar o executável final (`.exe` / `.msi`), evitando instalar Visual Studio C++ Build Tools e Rust SDK localmente no disco `C:`.
- *(Caso opte por build local no futuro)*: Configurar `RUSTUP_HOME`, `CARGO_HOME` e `CARGO_TARGET_DIR` no disco `D:`.

---

## 3. Segurança, Autenticação e Integração Google Calendar

### 3.1. Login com Google (OAuth 2.0 + PKCE)
- **Fluxo:** O usuário **nunca** digita senha no widget. Ao clicar em *"Conectar com Google"*, o app abre um servidor HTTP loopback efêmero (`http://127.0.0.1:<porta_dinâmica>`) e abre a tela oficial do Google no navegador padrão.
- **Proteção de Tokens:** `access_token` e `refresh_token` devem ser gravados exclusivamente no **Windows Credential Manager** (cofre nativo protegido por DPAPI vinculado ao usuário do Windows). **Proibido** salvar tokens em texto plano (`.json`, `.ini`, etc.).
- **Escopos:**
  - Leitura: `https://www.googleapis.com/auth/calendar.readonly`
  - Leitura e Escrita (quando ativado): `https://www.googleapis.com/auth/calendar.events`
- **Configuração Google Cloud (Uso Pessoal):** Projeto gratuito no Google Cloud Console com *Google Calendar API* ativada, credencial do tipo **Desktop App** (*Client ID*) e e-mail do usuário cadastrado em **Usuários de Teste** (*Test users*) para evitar necessidade de auditoria pública do Google.
- **Client ID Configurável na UI (Sem Hardcode):** O usuário informa e salva o próprio **Google Client ID** diretamente na **Tela de Configurações** da aplicação (armazenado de forma segura junto às credenciais no Windows Credential Manager / config local), sem precisar embutir o ID no código-fonte.
- **Fallback/Atalho de Leitura (MVP):** Suporte opcional a **Secret ICS/iCal URL** (também configurável pela Tela de Configurações) para visualização rápida sem OAuth.

### 3.2. Sincronização Eficiente
- **Sync Incremental:** Usar `syncToken` do Google Calendar + cabeçalhos HTTP `ETag` (`304 Not Modified`) para tráfego mínimo.
- **Consciência de Energia:** Pausar polling quando a tela estiver bloqueada ou em economia de energia, retomando no desbloqueio.

---

## 4. Regras de Design, UI/UX e Conformidade Visual

Toda implementação de interface deve seguir rigorosamente o protótipo [prototype.html](./prototype.html) e os critérios abaixo, auditados pelo **Guardião do Protótipo**:

### 4.1. Geometria, Vidro e Tipografia
- **Largura fixa do widget:** `384px`.
- **Superfície estilo macOS:** Efeito vidro fosco translúcido (`backdrop-filter: blur(28px) saturate(160%)` na web / DWM Acrylic & Mica no Windows 11), bordas `1px solid` semitransparentes + hairline superior interna.
- **Cantos arredondados:** `18px` no container principal, `13px` nos cards internos, `999px` nas pílulas/filtros.
- **Tipografia:** `'Segoe UI Variable', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif`.
- **Números Tabulares:** Obrigatório `font-variant-numeric: tabular-nums` em horários, contagens regressivas e contadores.
- **Paleta de Calendários:**
  - Trabalho: `#0A84FF`
  - Pessoal: `#30D158`
  - Foco: `#BF5AF2`
  - Urgente / Linha "Agora" / Badge: `#FF453A`
  - Offline / Aviso: `#FF9F0A`

### 4.2. Modos de Exibição
1. **Popover na Bandeja:** Ancorado acima da barra de tarefas do Windows 11, aberto/fechado pelo ícone na bandeja ou atalho global (ex.: `Ctrl+Shift+C`).
2. **Widget Fixo no Desktop:** Posicionado na área de trabalho (`Win + D` resiliente, sem aparecer no `Alt+Tab`).

### 4.3. Regras da Bandeja do Sistema (System Tray — Obrigatório)
- **Ícone minimalista:** Apenas o ícone de calendário na bandeja do relógio, **sem texto lateral**.
- **Badge de notificação estilo celular:** Bolinha vermelha (`#FF453A`) no **canto superior direito** do ícone com número branco em negrito.
- **Regra de legibilidade no Windows (16×16 px):**
  - Exibir dígitos exatos de **`1` a `9`**.
  - Para **10 ou mais**, exibir **`9+`** (ou bolinha vermelha) para garantir nitidez na bandeja real do Windows.
  - Implementação via troca de ícone (`set_icon` com ícones pré-renderizados ou bitmap 32×32 RGBA).
- **Comportamento ao ler:** Ao clicar no ícone da bandeja para abrir o widget e ler as notificações, o contador **zera** e o ícone volta imediatamente ao estado limpo.

### 4.4. Funcionalidades e Estados Obrigatórios
- **Cabeçalho:** Data atual, indicador de status (online verde / offline âmbar), botão de sincronização manual, botão de **Configurações (`⚙`)** e filtros rápidos por calendário (*Todos, Trabalho, Pessoal, Foco*).
- **Tela de Configurações (Settings):** Acessível pelo ícone de engrenagem no cabeçalho, mantendo o mesmo visual translúcido estilo macOS (`384px`), permitindo:
  - Inserir, editar e salvar o **Google Client ID** (armazenado no app sem hardcode no código).
  - Inserir/salvar a **Secret ICS/iCal URL** (opcional).
  - Conectar/desconectar conta Google e configurar preferências básicas (modo Popover vs Widget Fixo, iniciar com o Windows, intervalo de sync).
- **Card "Próxima Reunião":** Contagem regressiva em tempo real, badge do calendário, botão **1-click "Entrar no Meet"** (e Zoom/Teams) + botão **Copiar link** com feedback visual.
- **Timeline Hoje & Amanhã:** Coluna de horário fixa, barra vertical colorida por calendário, linha **"Agora"** em `#FF453A` entre eventos passados (opacidade reduzida) e futuros, ações rápidas reveladas no hover.
- **4 Estados Obrigatórios:**
  1. **Normal (Online)**
  2. **Offline (Cache SQLite)** com banner âmbar indicando última sincronização
  3. **Sem Reuniões Hoje** (empty state limpo mantendo seção Amanhã visível)
  4. **Loading** (skeleton shimmer preservando proporções)

---

## 5. Governança de Qualidade e Portões (Gates)
- **Guardião do Protótipo (`prototype-design-guardian`):** Deve validar toda tela/componente implementado comparando com [prototype.html](./prototype.html) e com esta especificação antes de considerar qualquer entrega visual concluída.
- **Agente de QA e Testes Funcionais (`qa-feature-tester`):** Mantém o plano de testes em [TEST_PLAN.md](./TEST_PLAN.md). **Regra obrigatória:** cada nova funcionalidade implementada deve ganhar seus próprios testes e rodar toda a suíte de regressão; **não se inicia uma nova funcionalidade antes de os testes da funcionalidade atual passarem.**
- **Guardião de Performance (`performance-watchdog`):** Audita cada funcionalidade quanto a uso de RAM, CPU em repouso e tamanho de binário/bundle, garantindo: janela WebView2 única (sem múltiplas instâncias), suspensão/nível de memória `LOW` no WebView2 quando oculto, pausa de timers/animações via `document.hidden`, `tokio` `current_thread`, `LTO`/`strip` no Rust e ausência de vazamentos de memória.
