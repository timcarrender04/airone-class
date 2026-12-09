"use client";

import { Button, Description, Form, Input, Label, TextField } from "@heroui/react";
import { useEffect, useState } from "react";
import { authRequest, currentAccount } from "./api";
import type { AuthMode } from "./auth-copy";

export type { AuthMode };

/**
 * Fields match Better Auth on the API:
 *   sign-up  POST /api/auth/sign-up/email  { name, email, password }  (password ≥ 8)
 *   sign-in  POST /api/auth/sign-in/email  { email, password }
 */
export function AuthForm({ mode, dark = false, base }: { mode: AuthMode; dark?: boolean; base: string }) {
  const signUp = mode === "sign-up";
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void currentAccount().then((user) => {
      if (user) window.location.replace("/account");
    });
  }, []);
  const muted = dark ? "#ffffff99" : "var(--smoke)";
  const labelColor = dark ? "var(--champagne-light)" : "var(--ink)";
  const inputClass = dark
    ? "h-12 rounded-none border bg-transparent px-4 text-[15px] text-white shadow-none placeholder:text-white/30"
    : "h-12 rounded-none border bg-white px-4 text-[15px] shadow-none";
  const inputStyle = { borderColor: dark ? "#b8935a66" : "var(--ash)" };

  const field = (name: string, label: string, type: string, auto: string, placeholder: string, hint?: string) => (
    <TextField name={name} type={type} autoComplete={auto} isRequired className="flex flex-col gap-2" minLength={type === "password" ? 8 : undefined}>
      <Label className="text-[11px] font-medium tracking-[0.18em] uppercase" style={{ color: labelColor }}>
        {label}
      </Label>
      <Input placeholder={placeholder} className={inputClass} style={inputStyle} />
      {hint && (
        <Description className="text-xs" style={{ color: muted }}>
          {hint}
        </Description>
      )}
    </TextField>
  );

  async function submit(form: FormData) {
    setPending(true);
    setError(null);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    try {
      await authRequest(
        signUp ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email",
        signUp ? { name: String(form.get("name") ?? ""), email, password } : { email, password },
      );
      window.location.assign("/account");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setPending(false);
    }
  }

  return (
    <Form
      method="post"
      className="flex w-full flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      {signUp && field("name", "Name", "text", "name", "Your name")}
      {field("email", "Email", "email", "email", "you@example.com")}
      {field(
        "password",
        "Password",
        "password",
        signUp ? "new-password" : "current-password",
        "••••••••",
        signUp ? "At least 8 characters." : undefined,
      )}

      {error && (
        <p role="alert" className="text-sm" style={{ color: dark ? "#ffffffd9" : "var(--lab-ink)" }}>
          {error}
        </p>
      )}

      <Button type="submit" isPending={pending} className={`btn-brand mt-2 w-full ${dark ? "btn-gold" : "btn-ink"}`}>
        {signUp ? "Create account" : "Sign in"}
      </Button>

      <p className="text-center text-sm" style={{ color: muted }}>
        {signUp ? "Already have an account? " : "New to Aironé? "}
        <a href={`${base}/${signUp ? "sign-in" : "sign-up"}`} className="link-champagne ml-1" style={{ color: dark ? "#ffffffd9" : "var(--ink)" }}>
          {signUp ? "Sign in" : "Create an account"}
        </a>
      </p>
    </Form>
  );
}

