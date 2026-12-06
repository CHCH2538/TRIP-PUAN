import { receivePoolDigestCron } from "@/server/line/pool-digest";

export const dynamic = "force-dynamic";

/** SUC-84 daily Pool digest, from Vercel Cron (vercel.json) at 20:00 Bangkok. Auth: Bearer CRON_SECRET, checked first. */
export function GET(request: Request) {
  return receivePoolDigestCron(request);
}
