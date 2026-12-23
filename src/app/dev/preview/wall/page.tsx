// THROWAWAY (suc-113-preview, never merge): four sample screens side by side for screenshots.
import { notFound } from "next/navigation";
import { Wall } from "./wall";

export default async function WallPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const { ids = "", lang = "th", y = "0", h = "940", w = "390" } = await searchParams;
  return <Wall ids={ids.split(",").filter((id) => /^[a-z0-9-]+$/.test(id))} lang={lang === "en" ? "en" : "th"} y={Number(y) || 0} h={Number(h) || 940} w={Number(w) || 390} />;
}
