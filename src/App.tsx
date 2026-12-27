import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db/db.ts";
import { makeLabeler } from "./lib/labels.ts";
import { AppShell, type TabKey } from "./components/AppShell.tsx";
import { Inbox } from "./screens/Inbox.tsx";
import { Transactions } from "./screens/Transactions.tsx";
import { Claims } from "./screens/Claims.tsx";
import { Summary } from "./screens/Summary.tsx";
import { UpdateDialog } from "./components/UpdateDialog.tsx";
import { Settings } from "./screens/Settings.tsx";
import { ManualEntry } from "./screens/ManualEntry.tsx";
import { TransactionDetail } from "./screens/TransactionDetail.tsx";
import { listPending, listTransactions, seedDefaults } from "./db/repo.ts";
import { SmsReader, smsAvailable } from "./native/sms.ts";
import { ingestSms } from "./lib/ingest.ts";
import { drainCaptured } from "./lib/capture.ts";
import { syncBankSendersToNative } from "./lib/senders.ts";

const EMPTY_SCROLL: Record<TabKey, number> = {
  inbox: 0,
  transactions: 0,
  claims: 0,
  summary: 0,
  settings: 0,
};

export default function App() {
  const [tab, setTab] = useState<TabKey>("inbox");
  const [entryOpen, setEntryOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const tabScroll = useRef<Record<TabKey, number>>({ ...EMPTY_SCROLL });
  const detailScroll = useRef<{ tab: TabKey; top: number } | null>(null);

  const transactions = useLiveQuery(listTransactions, [], []);
  const pending = useLiveQuery(listPending, [], []);
  const refs = useLiveQuery(
    async () => ({
      projects: await db.projects.toArray(),
      tags: await db.tags.toArray(),
      accounts: await db.accounts.toArray(),
    }),
    [],
  );
  const labels = useMemo(() => refs && makeLabeler(refs), [refs]);
  const detail = transactions.find((tx) => tx.id === detailId);

  useEffect(() => void seedDefaults(), []);

  // Live capture while the app is running; the manifest receiver covers the rest.
  useEffect(() => {
    if (!smsAvailable) return;
    const handle = SmsReader.addListener("smsReceived", (sms) => void ingestSms(sms));
    return () => void handle.then((listener) => listener.remove());
  }, []);

  // Opening a transaction replaces the list; remember where the list was so
  // coming back lands on the same row instead of jumping to the top.
  function openDetail(id: string) {
    if (mainRef.current && !detailId) {
      detailScroll.current = { tab, top: mainRef.current.scrollTop };
    }
    setEntryOpen(false);
    setDetailId(id);
  }
  const openDetailRef = useRef(openDetail);
  useEffect(() => {
    openDetailRef.current = openDetail;
  });

  // Whatever the background receiver queued is ingested on startup, and a tapped
  // capture notification opens its transaction directly (PRD 4.3). Categorization
  // always happens here, in the app — never from the notification shade.
  useEffect(() => {
    if (!smsAvailable) return;

    async function drain() {
      const openId = await drainCaptured();
      if (!openId) return;
      openDetailRef.current(openId);
    }

    void syncBankSendersToNative().then(drain);
    const handle = SmsReader.addListener("captureTapped", () => void drain());
    return () => void handle.then((listener) => listener.remove());
  }, []);

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || detailId) return;
    const saved = detailScroll.current;
    if (saved && saved.tab === tab) {
      main.scrollTop = saved.top;
      detailScroll.current = null;
    } else {
      main.scrollTop = tabScroll.current[tab] ?? 0;
    }
  }, [detailId, tab]);

  // Switching tabs always leaves the detail sheet, but each tab keeps its place.
  function changeTab(next: TabKey) {
    if (!detailId && mainRef.current) {
      tabScroll.current[tab] = mainRef.current.scrollTop;
    }
    detailScroll.current = null;
    setDetailId(null);
    setEntryOpen(false);
    setTab(next);
  }

  if (detail) {
    return (
      <AppShell active={tab} onChange={changeTab} pendingCount={pending.length} mainRef={mainRef}>
        <TransactionDetail tx={detail} onClose={() => setDetailId(null)} />
      </AppShell>
    );
  }

  return (
    <AppShell active={tab} onChange={changeTab} pendingCount={pending.length} mainRef={mainRef}>
      <UpdateDialog />
      {entryOpen ? (
        <ManualEntry onDone={() => setEntryOpen(false)} />
      ) : (
        <div className="relative h-full">
          {tab === "inbox" && (
            <Inbox
              pending={pending}
              transactions={transactions}
              onOpen={openDetail}
              onAdd={() => setEntryOpen(true)}
            />
          )}
          {tab === "transactions" && (
            <Transactions transactions={transactions} labels={labels} onOpen={openDetail} />
          )}
          {tab === "claims" && <Claims />}
          {tab === "summary" && <Summary transactions={transactions} />}
          {tab === "settings" && <Settings />}
          {/* Manual entry belongs with the ledger; the inbox has its own actions
              and a floating button would sit on top of them. */}
          {(tab === "transactions" || tab === "claims") && (
            <button
              type="button"
              onClick={() => setEntryOpen(true)}
              className="fixed bottom-20 left-4 grid size-14 place-items-center rounded-full bg-[var(--color-brand)] text-white shadow-lg"
              aria-label="ثبت تراکنش"
            >
              <Plus size={26} />
            </button>
          )}
        </div>
      )}
    </AppShell>
  );
}
