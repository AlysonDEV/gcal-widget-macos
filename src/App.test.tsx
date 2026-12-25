import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("GCal Widget UI — FEAT-04, FEAT-05, FEAT-06 & FEAT-10", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renderiza o container principal com largura fixa de 384px", () => {
    render(<App />);
    const main = screen.getByRole("main");
    expect(main).toBeInTheDocument();
    expect(main).toHaveStyle({ width: "384px" });
  });

  it("FEAT-04: exibe Card Próxima Reunião com contagem regressiva, 1-click Join e Copiar", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<App />);

    const featuredCard = screen.getByLabelText("Próxima Reunião");
    expect(featuredCard).toBeInTheDocument();
    expect(screen.getByText(/Em 12 min — Próxima Reunião/i)).toBeInTheDocument();

    fireEvent.click(
      within(featuredCard).getByRole("button", { name: "Entrar no Meet" })
    );
    expect(openSpy).toHaveBeenCalledWith(
      "https://meet.google.com/abc-defg-hij",
      "_blank",
      "noopener,noreferrer"
    );

    const copyBtn = within(featuredCard).getByRole("button", {
      name: "Copiar",
    });
    fireEvent.click(copyBtn);
    expect(
      within(featuredCard).getByRole("button", { name: "Copiado!" })
    ).toBeInTheDocument();

    openSpy.mockRestore();
  });

  it("FEAT-05: exibe timeline Hoje e Amanhã, indicador Agora e filtra por calendário", async () => {
    render(<App />);

    expect(screen.getByLabelText("Hoje")).toBeInTheDocument();
    expect(screen.getByLabelText("Amanhã")).toBeInTheDocument();
    expect(screen.getByLabelText("Agora")).toBeInTheDocument();

    // Filtra apenas Pessoal
    fireEvent.click(screen.getByRole("button", { name: "Pessoal" }));
    expect(screen.getByText("Academia")).toBeInTheDocument();
    expect(
      screen.queryByText("Standup Arquitetura")
    ).not.toBeInTheDocument();

    // Navega para dia anterior e volta para Hoje
    fireEvent.click(screen.getByRole("button", { name: "Dia anterior" }));
    const todayBtn = screen.getByRole("button", { name: "Hoje" });
    expect(todayBtn).toBeInTheDocument();
    fireEvent.click(todayBtn);
    expect(
      screen.queryByRole("button", { name: "Hoje" })
    ).not.toBeInTheDocument();

    // Limpa filtro para Todos, abre detalhes e edita título/descrição
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    fireEvent.click(screen.getByTestId("event-row-evt-2"));
    expect(screen.getByTestId("event-detail-view")).toBeInTheDocument();
    expect(
      screen.getByText(/Alinhamento diário sobre o widget macOS/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Daily Sync Editada" },
    });
    fireEvent.change(screen.getByLabelText("Data Início"), {
      target: { value: "2026-12-25" },
    });
    fireEvent.change(screen.getByLabelText("Data Fim"), {
      target: { value: "2026-12-26" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Daily Sync Editada")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Voltar/i }));
    expect(screen.queryByTestId("event-detail-view")).not.toBeInTheDocument();
  });

  it("FEAT-06: suporta estados Offline, Sem Reuniões Hoje (mantendo Amanhã) e Loading", () => {
    render(<App initialStateMode="offline" />);
    expect(screen.getByRole("status")).toHaveTextContent(/Modo offline/i);
    cleanup();

    render(<App initialStateMode="empty" />);
    expect(screen.getByText("Sem reuniões hoje")).toBeInTheDocument();
    expect(screen.getByLabelText("Amanhã")).toBeInTheDocument();
    cleanup();

    render(<App initialStateMode="loading" />);
    expect(screen.getByLabelText("Carregando agenda")).toBeInTheDocument();
  });

  it("FEAT-10: abre Configurações, salva Google Client ID (sem hardcode), habilita conexão e alterna tema", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Configurações" }));
    expect(screen.getByTestId("settings-view")).toBeInTheDocument();

    const connectBtn = screen.getByRole("button", {
      name: "Conectar com Google",
    });
    expect(connectBtn).toBeDisabled();

    const input = screen.getByLabelText("Google Client ID (Desktop App)");
    fireEvent.change(input, {
      target: { value: "123456-test.apps.googleusercontent.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar ID" }));

    expect(await screen.findByText("Salvo com segurança")).toBeInTheDocument();
    expect(connectBtn).not.toBeDisabled();

    // Alterna tema para Claro
    fireEvent.click(screen.getByRole("button", { name: "Claro" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    // Seleciona posição Superior Direito
    fireEvent.click(screen.getByRole("button", { name: "Sup. Dir" }));
    expect(screen.getByRole("button", { name: "Sup. Dir" })).toHaveClass(
      "active"
    );

    // Testa alteração por pixel do slider de Desfoque / Blur (ex: 6px -> 18px)
    const blurSlider = screen.getByLabelText("Desfoque / Blur");
    fireEvent.change(blurSlider, { target: { value: "6" } });
    expect(screen.getByText("6px")).toBeInTheDocument();
    expect(
      document.documentElement.style.getPropertyValue("--widget-blur")
    ).toBe("6px");

    fireEvent.change(blurSlider, { target: { value: "18" } });
    expect(screen.getByText("18px")).toBeInTheDocument();
    expect(
      document.documentElement.style.getPropertyValue("--widget-blur")
    ).toBe("18px");

    // Testa preset 100% Transparente (0% / 0px) mantendo fontes e bordas sólidas
    fireEvent.click(screen.getByRole("button", { name: "100% Transparente" }));
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("0px")).toBeInTheDocument();
    expect(
      document.documentElement.style.getPropertyValue("--widget-alpha")
    ).toBe("0");
    expect(screen.getByRole("main")).toHaveClass("is-ultra-transparent");
    expect(screen.getByRole("main")).toHaveClass("is-no-blur");

    // Alterna para Modo Widget Fixo e testa Bloquear posição (oculta barra de arraste)
    fireEvent.click(screen.getByRole("button", { name: "Fixo" }));
    expect(screen.getByRole("main")).toHaveClass("mode-desktop");
    expect(
      screen.getByText(/Arraste para posicionar/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Bloquear posição do widget"));
    expect(
      screen.queryByText(/Arraste para posicionar/i)
    ).not.toBeInTheDocument();

    // Testa seção de Atualizações (GitHub)
    const checkBtn = screen.getByRole("button", {
      name: "Verificar atualizações",
    });
    fireEvent.click(checkBtn);
    expect(
      await screen.findByText(/versão mais recente/i)
    ).toBeInTheDocument();

    // Volta para Agenda
    fireEvent.click(screen.getByRole("button", { name: /Voltar/i }));
    expect(screen.queryByTestId("settings-view")).not.toBeInTheDocument();
  });
});
