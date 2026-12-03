import Link from "next/link";
import { STORY } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";

export const metadata = { title: "Our story | Aironé" };

export default function StoryPage() {
  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-6xl py-16 md:py-24">
        <h1 className="lab-title text-center text-[24px]">{STORY.eyebrow}</h1>
        <blockquote className="lab-type mx-auto mt-6 max-w-3xl text-center text-[17px] leading-relaxed md:text-[20px]">
          “{STORY.quote}”
        </blockquote>
        <div className="lab-grid mt-14 grid md:grid-cols-3">
          {STORY.chapters.map((chapter) => (
            <article key={chapter.n} className="bg-white p-6 md:p-8">
              <p className="lab-type text-[12px] text-[var(--lab-grey)]">{chapter.n}</p>
              <h2 className="lab-title mt-2 text-[18px]">{chapter.title}</h2>
              <p className="mt-3 text-[14px] leading-relaxed text-[var(--lab-grey)]">{chapter.body}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link href="/faq" className="lab-link">Frequently asked questions</Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
