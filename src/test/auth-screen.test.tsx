import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const { navigateMock, signInWithPasswordMock, signUpMock } = vi.hoisted(() => ({
  navigateMock: vi.fn().mockResolvedValue(undefined),
  signInWithPasswordMock: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }),
  signUpMock: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      updateUser: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

vi.mock("@/features/guardian/guardian", () => ({
  guardianLoginCheck: vi.fn().mockResolvedValue({ allow: true }),
  guardianLoginFailed: vi.fn().mockResolvedValue(undefined),
  guardianTrack: vi.fn().mockResolvedValue(undefined),
}));

import { AuthScreen } from "@/features/auth/auth-screen";

describe("AuthScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renderiza a tela de login em português e autentica com e-mail e senha", async () => {
    render(<AuthScreen initialMode="entrar" />);

    expect(screen.getByRole("heading", { name: "Acesse sua conta" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@empresa.com" } });
    fireEvent.change(screen.getByPlaceholderText("Sua senha"), { target: { value: "segredo123" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => {
      expect(signInWithPasswordMock).toHaveBeenCalledWith({
        email: "ana@empresa.com",
        password: "segredo123",
      });
    });
    expect(navigateMock).toHaveBeenCalledWith({ to: "/inbox", search: {} });
  });

  it("renderiza a tela de cadastro em português e cria conta com e-mail e senha", async () => {
    render(<AuthScreen initialMode="criar" />);

    expect(screen.getByRole("heading", { name: "Crie sua conta" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Silva" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@empresa.com" } });
    fireEvent.change(screen.getByPlaceholderText("Mínimo de 8 caracteres"), {
      target: { value: "segredo123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() => {
      expect(signUpMock).toHaveBeenCalledWith({
        email: "ana@empresa.com",
        password: "segredo123",
        options: {
          data: { name: "Ana Silva" },
          emailRedirectTo: `${window.location.origin}/inbox`,
        },
      });
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Enviamos um link de confirmação para ana@empresa.com",
    );
  });
});
