import { STORY } from "./_parts/catalog";
import { Choices } from "./_parts/choices";
import { Footer } from "./_parts/footer";
import { Header } from "./_parts/header";
import { Hero } from "./_parts/hero";

/** Home: the film, then the three shop choices. The story sits after them. */
export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Choices />

        <section id="about" className="lab-gutter mx-auto max-w-6xl scroll-mt-28 py-16 md:py-24">
          <p className="lab-type mx-auto max-w-3xl text-center text-[17px] leading-relaxed md:text-[20px]">“{STORY.quote}”</p>
          <div className="lab-grid mt-14 grid md:grid-cols-3">
            {STORY.chapters.map((c) => (
              <article key={c.n} className="bg-white p-6 md:p-8">
                <p className="lab-type text-[12px] text-[var(--lab-grey)]">{c.n}</p>
                <h3 className="lab-title mt-2 text-[18px]">{c.title}</h3>
                <p className="mt-3 text-[14px] leading-relaxed text-[var(--lab-grey)]">{c.body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
