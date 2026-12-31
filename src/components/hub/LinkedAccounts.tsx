import type { ReactNode } from "react";
import { checkOpenAiAction, disconnectGoogleAction, recheckGoogleAction } from "@/app/(hub)/actions";
import { ActionButton } from "@/components/hub/ActionButton";
import { CopyButton } from "@/components/hub/CopyButton";
import { PartChooser } from "@/components/hub/PartChooser";
import { Card, StatusPill } from "@/components/ui/DeskPrimitives";
import { isOpenAiConfigured, type AiConnection } from "@/lib/ai/openai";
import { showDateTime } from "@/lib/dates";
import type { GoogleState, PartState } from "@/lib/google/connection";
import { isGoogleConfigured, redirectAddress } from "@/lib/google/oauth";

const WORKER = "avorringmarketinghub";
const APIS = [
  { name: "Google Search Console API", id: "searchconsole.googleapis.com" },
  { name: "Google Analytics Admin API", id: "analyticsadmin.googleapis.com" },
  { name: "Google Analytics Data API", id: "analyticsdata.googleapis.com" },
];

const RESULT: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "Google is connected." },
  cancelled: { text: "You came back without connecting Google.", bad: true },
  expired: { text: "That sign-in ran out. Press Connect Google again.", bad: true },
  failed: { text: "Google didn't connect. Check the client ID, secret and redirect address in the steps below, then try again.", bad: true },
};

const Away = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="underline">
    {children}
  </a>
);

function Account({ name, tone, status, children }: { name: string; tone: "good" | "warn" | "neutral"; status: string; children: ReactNode }) {
  return (
    <li className="well p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-lg">{name}</h3>
        <StatusPill tone={tone}>{status}</StatusPill>
      </div>
      <div className="text-sm">{children}</div>
    </li>
  );
}

function Part({ part, name, label, state }: { part: "search" | "visits"; name: string; label: string; state: PartState<unknown> }) {
  return (
    <div className="border-t border-line pt-3">
      <h4 className="text-base">{name}</h4>
      {!state.allowed && <p className="text-muted">You left this unticked on Google&apos;s page. Press Connect Google again and tick it.</p>}
      {state.problem && <p className="break-words text-[#5b1d0e]">{state.problem}</p>}
      {state.updatedAt && <p className="text-muted">Last read {showDateTime(state.updatedAt)}</p>}
      {state.options.length > 0 && <PartChooser part={part} label={label} options={state.options} chosen={state.chosen} />}
    </div>
  );
}

const GoogleSteps = () => (
  <ol className="list-decimal space-y-3 pl-5">
    <li>
      Open <Away href="https://console.cloud.google.com/projectcreate">Google Cloud</Away> with the Google account that has your Search Console and Analytics. Create a project called Avorria Marketing.
    </li>
    <li>
      Switch on these three, one at a time:{" "}
      {APIS.map((a, i) => (
        <span key={a.id}>
          {i > 0 && ", "}
          <Away href={`https://console.cloud.google.com/apis/library/${a.id}`}>{a.name}</Away>
        </span>
      ))}
      .
    </li>
    <li>
      Open <Away href="https://console.cloud.google.com/auth/overview">Google Auth Platform</Away> and press Get started. Name the app Avorria Marketing and choose External. Then, under Audience, press Publish app. Without that, Google signs you out every week.
    </li>
    <li>
      Under <Away href="https://console.cloud.google.com/auth/clients">Clients</Away>, create a client. Choose Web application and add this as the authorised redirect URI:
      <span className="mt-1 flex flex-wrap items-center gap-2">
        <code className="break-all">{redirectAddress()}</code>
        <CopyButton label="Copy" text={redirectAddress()} />
      </span>
    </li>
    <li>
      Google shows a client ID and a client secret. In <Away href="https://dash.cloudflare.com/?to=/:account/workers-and-pages">Cloudflare</Away>, open {WORKER}, then Settings, then Variables and Secrets. Add them as secrets called <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>, and press Deploy.
    </li>
    <li>Come back here, refresh, and press Connect Google.</li>
  </ol>
);

export function LinkedAccounts({ google, openAi, result }: { google: GoogleState; openAi: AiConnection; result?: string }) {
  const said = result ? RESULT[result] : undefined;
  const canGoogle = isGoogleConfigured();
  const hasKey = isOpenAiConfigured();
  const keyWorks = hasKey && openAi.status === "connected";
  return (
    <Card title="Linked accounts">
      {said && (
        <p role="status" className={`mb-3 text-sm ${said.bad ? "text-[#5b1d0e]" : ""}`}>
          {said.text}
        </p>
      )}
      <ul className="grid gap-3">
        <Account name="Google Search Console and Analytics" tone={google.connected ? "good" : google.ended ? "warn" : "neutral"} status={google.connected ? "Connected" : google.ended ? "Signed out by Google" : "Not connected"}>
          {google.connected ? (
            <div className="grid gap-3">
              {google.email && <p className="break-words text-muted">{google.email}</p>}
              <Part part="search" name="Search Console" label="Website" state={google.search} />
              <Part part="visits" name="Analytics" label="Property" state={google.visits} />
              <div className="flex flex-wrap gap-2">
                <ActionButton action={recheckGoogleAction} label="Check again" busyLabel="Checking…" />
                {canGoogle && (
                  // A plain link: the browser has to leave for Google's own page.
                  <a href="/api/google/connect" className="btn btn-outline !min-h-10 !px-4 !text-sm">
                    Connect Google again
                  </a>
                )}
                <ActionButton action={disconnectGoogleAction} label="Disconnect" busyLabel="Disconnecting…" ariaLabel="Disconnect Google" />
              </div>
            </div>
          ) : canGoogle ? (
            <>
              <p className="text-muted">
                Shows what people search for to find you and how many visit your website. It can only look, never change anything. Google will say it hasn&apos;t checked this app: press Advanced, then Go to Avorria Marketing. Tick both boxes.
              </p>
              <a href="/api/google/connect" className="btn btn-primary mt-3">
                Connect Google
              </a>
            </>
          ) : (
            <p className="text-muted">Shows what people search for to find you and how many visit your website. Google needs setting up once first, which takes about 15 minutes.</p>
          )}
          {!google.connected && (
            <details className="mt-3" open={!canGoogle}>
              <summary className="min-h-9 cursor-pointer py-1.5">How to set up Google</summary>
              <div className="mt-2">
                <GoogleSteps />
              </div>
            </details>
          )}
        </Account>

        <Account name="OpenAI" tone={keyWorks ? "good" : hasKey ? "warn" : "neutral"} status={keyWorks ? "Connected" : hasKey ? "Key added" : "No key"}>
          {hasKey ? (
            <>
              <p className="text-muted">Morgan runs on your own OpenAI key.</p>
              {openAi.problem && <p className="mt-1 break-words text-[#5b1d0e]">{openAi.problem}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton action={checkOpenAiAction} label="Check the key" busyLabel="Checking…" />
              </div>
            </>
          ) : (
            <p className="text-muted">
              Morgan runs on your own OpenAI key, but this app can&apos;t see one. In <Away href="https://dash.cloudflare.com/?to=/:account/workers-and-pages">Cloudflare</Away>, open {WORKER}, then Settings, then Variables and Secrets. Add your key as a secret called <code>OPENAI_API_KEY</code>, press Deploy and refresh this page.
            </p>
          )}
        </Account>

        <Account name="Google Business Profile, Facebook and Instagram" tone="neutral" status="Not available yet">
          <p className="text-muted">These can&apos;t be linked here yet. Google and Meta each have to approve an app before it can read them.</p>
        </Account>
      </ul>
    </Card>
  );
}
