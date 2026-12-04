import { QUESTIONS } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";

export const metadata = { title: "Frequently asked questions | Aironé" };

export default function FaqPage() {
  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-3xl py-16 md:py-24">
        <h1 className="lab-title text-center text-[24px]">Frequently asked questions</h1>
        <div className="lab-grid mt-10 grid">
          {QUESTIONS.map(({ q, a }) => (
            <section key={q} className="bg-white p-6 md:p-8">
              <h2 className="lab-title text-[18px]">{q}</h2>
              <p className="mt-3 text-[14px] leading-relaxed text-[var(--lab-grey)]">{a}</p>
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </>
  );
}
