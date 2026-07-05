import Chat from "@/components/Chat";
import { getSession, msUntilExpiry } from "@/lib/auth/session";
import { isSwiggyMock } from "@/lib/config";

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; auth_error?: string }>;
}) {
  const sp = await searchParams;
  const s = await getSession();
  const mock = isSwiggyMock();
  const connected = Boolean(s) || mock;
  const daysLeft = s ? Math.floor(msUntilExpiry(s) / DAY_MS) : null;

  const banner = sp.auth_error
    ? `Sign-in problem: ${sp.auth_error}`
    : sp.connected
      ? "Swiggy account connected. You can start ordering."
      : mock
        ? "Running in local mock mode — no real Swiggy account or orders."
        : null;

  return (
    <main id="main">
      <h1>Swiggy Voice Companion</h1>
      <p>Order food on Swiggy by voice — built for blind and low-vision users.</p>
      <Chat connected={connected} daysLeft={daysLeft} initialBanner={banner} />
    </main>
  );
}
