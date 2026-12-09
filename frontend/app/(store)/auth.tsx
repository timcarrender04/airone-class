import Image from "next/image";
import { AuthForm } from "./_parts/auth-form";
import { ACCOUNT_PERKS, AUTH_COPY, GUEST_NOTE, type AuthMode } from "./_parts/auth-copy";
import { Footer } from "./_parts/footer";
import { Header } from "./_parts/header";


/** Sign-in / sign-up: the form on paper beside a photograph. */
export function AuthE({ mode }: { mode: AuthMode }) {
  const copy = AUTH_COPY[mode];
  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-6xl py-10 md:py-16">
        <div className="lab-grid grid md:grid-cols-2">
          <div className="relative hidden min-h-[560px] md:block">
            <Image src="/airone/story-light.jpg" alt="" fill sizes="50vw" className="object-cover" />
          </div>
          <div className="flex flex-col gap-6 bg-white p-6 sm:p-10">
            <div>
              <p className="lab-type text-[12px] text-[var(--lab-grey)]">{copy.eyebrow.toLowerCase()}</p>
              <h1 className="lab-title mt-2 text-[30px]">{copy.title}</h1>
              <p className="mt-3 text-[14px] text-[var(--lab-grey)]">{copy.lede}</p>
            </div>
            <AuthForm mode={mode} base="" />
            {mode === "sign-up" && (
              <ul className="lab-type flex flex-col gap-1 border-t border-[var(--lab-rule)] pt-5 text-[12px] text-[var(--lab-grey)]">
                {ACCOUNT_PERKS.map((p) => (
                  <li key={p}>— {p.toLowerCase()}</li>
                ))}
              </ul>
            )}
            <p className="lab-type text-[12px] text-[var(--lab-grey)]">{GUEST_NOTE.toLowerCase()}</p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
