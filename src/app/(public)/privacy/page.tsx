import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, stringsFor } from "@/server/locale";

// What Trip Puan collects, why, who sees it, and how to export or delete it (launch plan, Dec 2026).
// Public and the same for everyone: LINE asks for a privacy link, and a stranger reads it before signing in.
export async function generateMetadata(): Promise<Metadata> {
  const t = stringsFor(await getLocale()).privacy;
  return { title: t.pageTitle, description: t.lead };
}

export default async function PrivacyPage() {
  const t = stringsFor(await getLocale()).privacy;
  return (
    <main className="flex flex-1 flex-col gap-6 pt-8 pb-10">
      <header>
        <h1 className="text-[26px] leading-[1.3] font-bold">{t.heading}</h1>
        <p className="mt-2 text-small text-ink-muted">{t.updated}</p>
        <p className="mt-4">{t.lead}</p>
      </header>

      {t.sections.map((section) => (
        <section key={section.title} className="border-t-2 border-ink pt-4">
          <h2 className="text-[20px] leading-[1.3] font-bold">{section.title}</h2>
          <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}

      <section className="border-t-2 border-ink pt-4">
        <h2 className="text-[20px] leading-[1.3] font-bold">{t.contactTitle}</h2>
        <p className="mt-3">{t.contact}</p>
      </section>

      <Link href="/welcome" className="font-bold underline decoration-2 underline-offset-4">
        {t.back}
      </Link>
    </main>
  );
}
