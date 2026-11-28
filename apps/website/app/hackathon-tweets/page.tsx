import { AppShell } from "@ikun/ui";
import "@ikun/ui/styles.css";
import "../hackathons/hackathon.css";
import { requireAuthPage } from "../../lib/auth";
import { WorkspaceLink } from "../../components/auth/forms";
import { listTweets, listWatches, refreshActiveWatches } from "../../lib/hackathon-watches";
import { HackathonTweetBoard } from "./board";

export const dynamic = "force-dynamic";

export default async function HackathonTweetsPage() {
  const session = await requireAuthPage("/hackathon-tweets");
  await refreshActiveWatches();
  const watches = listWatches();
  const tweets = listTweets();
  return <div className="hk-page"><AppShell pathname="/hackathon-tweets" LinkComponent={WorkspaceLink}>
    <HackathonTweetBoard watches={watches} tweets={tweets} csrf={session.csrf_token} />
  </AppShell></div>;
}
