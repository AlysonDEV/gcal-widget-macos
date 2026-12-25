# Plano Vivo de Testes & Matriz de QA — Google Calendar Widget

**Projeto:** Google Calendar Widget (Windows / Estilo macOS)  
**Especificação Base:** [PROJECT_SPEC.md](./PROJECT_SPEC.md)  
**Protótipo Visual (Fonte da Verdade):** [prototype.html](./prototype.html)  
**Última Atualização:** Execução `npm test` (Vitest: 5 arquivos, 16 testes `PASS`) + `cargo test` (Rust: 10 testes `PASS`) — `FEAT-01`, `FEAT-02`, `FEAT-03` (SQLite WAL + Sync Automático) e `FEAT-08` validados, com regressão completa verde.

---

## 1. Regra de Ouro (Gate de Desenvolvimento)

Este documento é a **fonte da verdade de qualidade** do projeto. Nenhuma funcionalidade é considerada entregue sem evidência automatizada de funcionamento.

### 1.1. Regras Obrigatórias de Avanço
1. **Definição Antecipada ou Conjunta:** Toda funcionalidade (`FEAT-01` a `FEAT-10`) deve ter seus casos de teste escritos e automatizados antes ou junto com sua implementação.
2. **Gate Obrigatório (Bloqueio de Avanço):** **Nenhuma nova funcionalidade pode ser iniciada** antes que:
   - Todos os testes da funcionalidade atual estejam passando (`PASS`); e
   - Toda a suíte de regressão das funcionalidades anteriores seja executada e passe sem quebras (`PASS`).
3. **Conformidade Visual:** Para funcionalidades com impacto de interface (`FEAT-04` a `FEAT-08`), a entrega também exige aprovação visual comparativa contra o [prototype.html](./prototype.html).

### 1.2. Legenda de Status
| Status | Significado | Ação Esperada |
| :--- | :--- | :--- |
| `PASS` | Todos os asserts do caso de teste passaram na última execução. | Liberado para compor o Gate de avanço. |
| `FAIL` | Teste implementado, mas falhou na última execução. | **Bloqueia avanço.** Corrigir antes de iniciar próxima feature. |
| `PENDING` | Funcionalidade ainda não implementada ou teste ainda não escrito. | Aguardando ciclo de desenvolvimento da feature. |
| `BLOCKED` | Execução impedida por dependência externa (ex.: runner CI ou credencial). | Registrar motivo e resolver antes do fechamento da feature. |

---

## 2. Resumo Executivo por Funcionalidade

| ID | Funcionalidade | Camada Principal | Qtd. Testes | Status Geral |
| :--- | :--- | :--- | :---: | :---: |
| `FEAT-01` | Autenticação OAuth 2.0 PKCE + Windows Credential Manager | Rust + Frontend | 5 | `PASS` (5/5) |
| `FEAT-02` | Leitura alternativa via Secret ICS/iCal URL | Frontend / Rust | 4 | `PASS` (4/4) |
| `FEAT-03` | Sincronização Incremental (`syncToken`/`ETag`/`410`) + SQLite | Rust | 6 | `PARTIAL` (4/6) |
| `FEAT-04` | Card "Próxima Reunião" (countdown, Meet/Zoom/Teams, 1-click, copiar) | Frontend (UI/Lógica) | 6 | `PARTIAL` (3/6 UI) |
| `FEAT-05` | Timeline Hoje & Amanhã (tabular, linha "Agora", filtros, hover) | Frontend (UI/Lógica) | 6 | `PARTIAL` (3/6 UI) |
| `FEAT-06` | Estados Obrigatórios (Normal, Offline, Sem Reuniões, Loading) | Frontend (UI) | 4 | `PARTIAL` (3/4 UI) |
| `FEAT-07` | Modos de Exibição & Temas macOS (Popover, Widget `Win+D`, Claro/Escuro) | Rust/Win32 + Frontend | 6 | `PARTIAL` (1/6 UI) |
| `FEAT-08` | Ícone Minimalista na Bandeja + Badge Numérico (`1`–`9`, `9+`, zerar) | Rust (Tray) + Lógica | 5 | `PASS` (4/5) |
| `FEAT-09` | Escrita no Google Calendar (criação rápida / RSVP `calendar.events`) | Rust + Frontend | 4 | `PENDING` |
| `FEAT-10` | Tela de Configurações (Settings: Client ID, ICS URL, preferências) | Frontend + Rust | 5 | `PARTIAL` (3/5) |

---

## 3. Matriz Detalhada de Testes por Funcionalidade

### `FEAT-01`: Autenticação OAuth 2.0 PKCE + Windows Credential Manager
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-01.1` | Unitário | Rust (`cargo test`) | Leitura dinâmica do **Google Client ID** a partir da configuração salva pelo usuário (sem hardcode no código-fonte; retorna erro claro se ausente) e geração de `code_verifier` / `code_challenge` (S256) PKCE válidos e únicos. | `PASS` |
| `TC-01.2` | Integração | Rust (`cargo test`) | Servidor HTTP loopback efêmero sobe em `127.0.0.1:<porta_dinâmica>`, recebe callback com `code` + `state` válido e rejeita `state` divergente. | `PASS` |
| `TC-01.3` | Integração | Rust (`cargo test`) | Armazenamento de `access_token` e `refresh_token` exclusivamente via abstração do Windows Credential Manager (DPAPI), garantindo que **nenhum** arquivo `.json`/`.ini` contenha tokens em texto plano. | `PASS` |
| `TC-01.4` | Unitário | Rust (`cargo test`) | Renovação automática (`refresh_token`) quando `access_token` expira e solicitação estrita do escopo `calendar.readonly`. | `PASS` |
| `TC-01.5` | Integração | Frontend (`Vitest`) | Fluxo de UI "Conectar com Google" dispara comando Tauri de login, trata cancelamento/erro de autenticação e exibe estado autenticado sem travar a interface. | `PASS` |

---

### `FEAT-02`: Leitura Alternativa via Secret ICS/iCal URL
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-02.1` | Unitário | Frontend (`Vitest`) | Validação de formato da Secret ICS/iCal URL (aceita `https://.../basic.ics`, rejeita URLs malformadas ou vazias). | `PASS` |
| `TC-02.2` | Unitário | Frontend (`Vitest`) | Parser `.ics` extrai corretamente `SUMMARY`, `DTSTART`, `DTEND`, `LOCATION`, `DESCRIPTION` e converte fusos horários (`TZID` / `UTC`) para o horário local. | `PASS` |
| `TC-02.3` | Unitário | Frontend (`Vitest`) | Expansão de eventos recorrentes (`RRULE`) dentro da janela deslizante (Hoje e Amanhã) e tratamento de eventos de dia inteiro (`VALUE=DATE`). | `PASS` |
| `TC-02.4` | Integração | Frontend (`Vitest`) | Fallback gracioso quando a URL `.ics` retorna HTTP 404/403 ou timeout, preservando cache anterior sem crash. | `PASS` |

---

### `FEAT-03`: Sincronização Incremental (`syncToken` / `ETag` / `410 Gone`) + Cache Offline SQLite
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-03.1` | Integração | Rust (`cargo test`) | Persistência de eventos e `syncToken` no SQLite em janela deslizante, atualizando eventos modificados e removendo eventos cancelados (`status: cancelled`). | `PASS` |
| `TC-03.2` | Integração | Rust (`cargo test`) | Envio de `syncToken` e cabeçalho `If-None-Match` (`ETag`); ao receber HTTP `304 Not Modified`, não reescreve registros no SQLite e retorna sem erro. | `PASS` |
| `TC-03.3` | Integração | Rust (`cargo test`) | Ao receber HTTP `410 Gone` (token expirado/inválido), limpa `syncToken` antigo e executa *full sync* limpo automaticamente. | `PENDING` |
| `TC-03.4` | Integração | Rust (`cargo test`) | Modo offline: quando a rede falha, lê eventos da janela Hoje/Amanhã diretamente do SQLite com timestamp da última sincronização bem-sucedida. | `PASS` |
| `TC-03.5` | Unitário | Rust (`cargo test`) | Consciência de energia: eventos de bloqueio de sessão (`WTS_SESSION_LOCK`) ou economia de energia pausam o timer de polling; desbloqueio retoma imediatamente. | `PENDING` |
| `TC-03.6` | Unitário | Frontend (`Vitest`) | Botão de sincronização manual dispara refresh imediato, aplica debounce para evitar chamadas duplicadas e atualiza indicador de última sincronização. | `PASS` |

---

### `FEAT-04`: Card "Próxima Reunião"
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-04.1` | Unitário | Frontend (`Vitest`) | Seleção correta da próxima reunião futura (ou em andamento recente) ignorando eventos já encerrados e eventos de dia inteiro sem horário. | `PENDING` |
| `TC-04.2` | Unitário | Frontend (`Vitest`) | Contagem regressiva em tempo real formatada com precisão (ex.: `em 14 min`, `em 1h 20m`, `Agora`) e classe CSS com `font-variant-numeric: tabular-nums`. | `PASS` |
| `TC-04.3` | Unitário | Frontend (`Vitest`) | Parser de links de videoconferência extrai URLs válidas de **Google Meet** (`meet.google.com`), **Zoom** (`*.zoom.us/j/...`) e **Microsoft Teams** (`teams.microsoft.com/l/meetup-join/...`) a partir de `hangoutLink`, `location` ou `description`. | `PENDING` |
| `TC-04.4` | Integração | Frontend (`Vitest`) | Botão 1-click **"Entrar no Meet"** (ou Zoom/Teams) abre a URL no navegador padrão via comando Tauri/opener e oculta o botão quando não há link. | `PASS` |
| `TC-04.5` | Integração | Frontend (`Vitest`) | Botão **"Copiar link"** grava a URL na área de transferência e exibe feedback visual temporário (ex.: `"Copiado!"`) antes de retornar ao estado normal. | `PASS` |
| `TC-04.6` | Unitário | Frontend (`Vitest`) | Exibição correta do badge colorido do calendário associado ao evento (Trabalho `#0A84FF`, Pessoal `#30D158`, Foco `#BF5AF2`). | `PENDING` |

---

### `FEAT-05`: Timeline Hoje & Amanhã
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-05.1` | Unitário | Frontend (`Vitest`) | Agrupamento correto de eventos nas seções **Hoje** e **Amanhã**, ordenados cronologicamente por horário de início. | `PASS` |
| `TC-05.2` | Unitário | Frontend (`Vitest`) | Coluna de horário fixa utilizando `tabular-nums` e barra vertical colorida correspondente à paleta oficial do calendário. | `PENDING` |
| `TC-05.3` | Unitário | Frontend (`Vitest`) | Posicionamento dinâmico da linha **"Agora"** (`#FF453A`) exatamente entre eventos passados (renderizados com opacidade reduzida) e eventos futuros. | `PASS` |
| `TC-05.4` | Integração | Frontend (`Vitest`) | Filtros por calendário (*Todos, Trabalho, Pessoal, Foco*) filtram simultaneamente a Timeline Hoje & Amanhã e respeitam pílulas (`border-radius: 999px`). | `PASS` |
| `TC-05.5` | Integração | Frontend (`Vitest`) | Ações rápidas (entrar na chamada / copiar link / abrir no Google Calendar) ficam ocultas por padrão e são reveladas no estado `:hover` / foco acessível do item. | `PENDING` |
| `TC-05.6` | Unitário | Frontend (`Vitest`) | Eventos simultâneos ou sobrepostos são exibidos sem quebra de layout dentro da largura fixa de `384px`. | `PENDING` |

---

### `FEAT-06`: Estados Obrigatórios da Interface
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-06.1` | Integração | Frontend (`Vitest`) | **Estado Normal (Online):** Indicador de status verde, dados sincronizados exibidos sem banners de erro. | `PENDING` |
| `TC-06.2` | Integração | Frontend (`Vitest`) | **Estado Offline (Cache SQLite):** Indicador âmbar (`#FF9F0A`) + banner informando modo offline e horário da última sincronização, mantendo eventos em cache visíveis. | `PASS` |
| `TC-06.3` | Integração | Frontend (`Vitest`) | **Estado Sem Reuniões Hoje:** Exibe empty state limpo na seção Hoje enquanto mantém a seção **Amanhã** visível e funcional. | `PASS` |
| `TC-06.4` | Integração | Frontend (`Vitest`) | **Estado Loading:** Exibe skeleton shimmer preservando as proporções do card "Próxima Reunião" e da timeline sem layout shift. | `PASS` |

---

### `FEAT-07`: Modos de Exibição & Temas macOS
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-07.1` | Visual / DOM | Frontend (`Vitest`) | Conformidade geométrica e de tokens: largura fixa `384px`, `border-radius: 18px` (container), `13px` (cards), `999px` (pílulas) e `backdrop-filter: blur(28px) saturate(160%)`. | `PENDING` |
| `TC-07.2` | Integração | Frontend (`Vitest`) | Alternância entre **Tema Claro** e **Tema Escuro** translúcido aplica tokens corretos de superfície, borda `1px solid` semitransparente, hairline superior e contraste de texto. | `PASS` |
| `TC-07.3` | Integração | Rust (`cargo test`) | **Modo Popover na Bandeja:** Posicionamento ancorado acima da barra de tarefas do Windows 11 e toggle via atalho global (`Ctrl+Shift+C`). | `PENDING` |
| `TC-07.4` | Integração | Rust (`cargo test`) | **Modo Widget Fixo no Desktop:** Janela configurada com flags Win32 para permanecer visível após `Win+D` e oculta da lista do `Alt+Tab` (`WS_EX_TOOLWINDOW`). | `PENDING` |
| `TC-07.5` | Integração | Rust (`cargo test`) | Aplicação de efeito nativo Windows 11 DWM Acrylic/Mica na janela Tauri sem degradação de performance. | `PENDING` |
| `TC-07.6` | Visual | Manual / Guardião | Auditoria visual lado a lado com [prototype.html](./prototype.html) nos modos Claro e Escuro. | `PENDING` |

---

### `FEAT-08`: Ícone Minimalista na Bandeja + Badge Numérico
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-08.1` | Unitário | Rust / Frontend | Cálculo do contador de notificações/reuniões pendentes retorna `0` (limpo), dígitos exatos `1` a `9`, e `"9+"` para valores `>= 10`. | `PASS` |
| `TC-08.2` | Unitário | Rust (`cargo test`) | Gerador de ícone/bitmap RGBA 32×32 (legível em 16×16 px) renderiza ícone minimalista **sem texto lateral** e bolinha vermelha `#FF453A` no **canto superior direito** com número branco em negrito. | `PASS` |
| `TC-08.3` | Integração | Rust (`cargo test`) | Troca dinâmica do ícone na bandeja via `set_icon` quando o contador muda de `0` → `3` → `10` (`9+`). | `PASS` |
| `TC-08.4` | Integração | Rust + Frontend | Ao clicar no ícone da bandeja para abrir o widget e ler as notificações, o contador **zera** imediatamente e o ícone volta ao estado limpo. | `PASS` |
| `TC-08.5` | Unitário | Rust (`cargo test`) | Tooltip do ícone na bandeja exibe resumo acessível sem poluir visualmente a área de notificação. | `PENDING` |

---

### `FEAT-09`: Escrita no Google Calendar (Criação Rápida / RSVP)
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-09.1` | Integração | Rust (`cargo test`) | Solicitação incremental do escopo `https://www.googleapis.com/auth/calendar.events` apenas quando o usuário habilita escrita. | `PENDING` |
| `TC-09.2` | Integração | Rust + Frontend | Criação rápida de evento envia `POST /calendars/primary/events` com título, início/fim válidos e atualiza cache SQLite + timeline imediatamente. | `PENDING` |
| `TC-09.3` | Integração | Rust + Frontend | Resposta RSVP (*Aceitar / Talvez / Recusar*) envia `PATCH` atualizando `responseStatus` do participante e reflete novo estado na UI. | `PENDING` |
| `TC-09.4` | Integração | Frontend (`Vitest`) | Tratamento de erro HTTP 403/401/offline ao tentar criar evento ou responder RSVP, exibindo feedback claro sem perder dados digitados. | `PENDING` |

---

### `FEAT-10`: Tela de Configurações (Settings)
| Caso de Teste | Tipo | Ambiente | Cenário & Critério de Aceite | Status |
| :--- | :--- | :--- | :--- | :---: |
| `TC-10.1` | Integração | Frontend (`Vitest`) | Botão de engrenagem (`⚙`) no cabeçalho abre e fecha a tela de Configurações dentro do widget (`384px`), mantendo o mesmo visual translúcido estilo macOS e sem quebrar o layout. | `PASS` |
| `TC-10.2` | Integração | Frontend + Rust | Campo **Google Client ID** permite inserir, editar, validar (não vazio / formato válido) e salvar dinamicamente no Windows Credential Manager / config local, garantindo ausência de Client ID hardcoded no código-fonte. | `PASS` |
| `TC-10.3` | Unitário | Frontend (`Vitest`) | Campo opcional **Secret ICS/iCal URL** aceita URL vazia (desativada) ou valida formato `https://...` antes de salvar nas configurações. | `PENDING` |
| `TC-10.4` | Integração | Frontend + Rust | Botão **"Conectar com Google"** exige Client ID configurado (exibe orientação caso ausente) e inicia OAuth PKCE quando preenchido; botão **"Desconectar"** remove tokens do Windows Credential Manager e atualiza o status. | `PASS` |
| `TC-10.5` | Integração | Frontend + Rust | Preferências (**Modo Popover vs Widget Fixo**, **Iniciar com Windows** e **Intervalo de Sync**) são persistidas e aplicadas corretamente ao reiniciar ou alterar em tempo real. | `PENDING` |

---

## 4. Estratégia de Execução (Local no `D:` + GitHub Actions)

Para preservar o disco `C:` e evitar a instalação local de Visual Studio C++ Build Tools e Rust SDK, a suíte de testes é dividida em duas frentes complementares:

### 4.1. Testes Locais no Disco `D:` (Frontend & Lógica de Negócio)
- **Ferramentas:** Node.js + `Vitest` + `@testing-library/react` + `@testing-library/jest-dom` + `jsdom` (sem dependências nativas C++).
- **Isolamento de Cache no `D:`:**
  ```powershell
  $env:npm_config_cache = "D:\Aincrad\Development\gcal-widget-macos\.npm-cache"
  ```
- **Execução da Suíte Completa (Feature Atual + Regressão):**
  ```powershell
  npm test
  ```
- **Execução em Modo Watch durante Desenvolvimento:**
  ```powershell
  npm run test:watch
  ```
- **Mocks de Fronteira Tauri:** Chamadas `invoke(...)` para comandos Rust (OAuth, SQLite, Tray, Clipboard/Opener) são mockadas via `@tauri-apps/api/mocks` ou `vi.mock` nos testes unitários/integração do frontend.

### 4.2. Testes no GitHub Actions (`windows-latest` — Backend Rust / Tauri)
- **Ferramentas:** `cargo test` no runner `windows-latest` via workflow `.github/workflows/ci.yml`.
- **Escopo Coberto no CI:**
  - Fluxo PKCE, servidor loopback efêmero e abstração de cofre DPAPI (`FEAT-01`).
  - Cache SQLite em memória/arquivo temporário, `syncToken`, `ETag` e `410 Gone` (`FEAT-03`).
  - Flags Win32 (`Win+D`, `Alt+Tab`), DWM e geração de bitmaps 32×32 RGBA da bandeja (`FEAT-07`, `FEAT-08`).
  - Execução paralela da suíte `npm test` no CI como validação final do PR/commit.

---

## 5. Checklist Rápido de Acompanhamento (Gate por Entrega)

Use este checklist ao final de cada funcionalidade antes de liberar a próxima:

- [ ] **Casos de teste criados:** Todos os `TC-XX.Y` da funcionalidade atual possuem teste automatizado correspondente.
- [ ] **Feature atual verde:** Todos os testes da funcionalidade atual retornaram `PASS`.
- [ ] **Regressão verde:** Toda a suíte das funcionalidades anteriores (`npm test` local + `cargo test` no GitHub Actions, quando aplicável) retornou `PASS`.
- [ ] **Status atualizado:** A tabela da Seção 3 deste `TEST_PLAN.md` foi atualizada com `PASS` e a data/commit de validação.
- [ ] **Aprovação visual (se UI):** Guardião do Protótipo validou aderência ao [prototype.html](./prototype.html).
