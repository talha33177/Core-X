import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Mail, MailOpen, Phone, Reply, Trash2 } from "lucide-react";
import { del, download, errorMessage, get, put } from "@/lib/api";
import { dateTime, relative } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/components/ui/Overlay";
import { AdminPage, Avatar, DataTable, Pager, Panel, SearchBox, Tabs } from "@/components/admin/kit";
import { cn, telLink } from "@/lib/utils";

interface Message { id: number; name: string; email: string; phone: string | null; subject: string | null; message: string; isRead: boolean; createdAt: string }

export function MessagesPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Message | null>(null);
  const { data } = useQuery({ queryKey: ["admin", "messages", filter, page], queryFn: () => get<Paged<Message>>("/api/admin/messages", { filter, page }) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin", "messages"] }); qc.invalidateQueries({ queryKey: ["admin", "badges"] }); };
  const select = async (m: Message) => {
    setOpen(m);
    if (!m.isRead) { await put(`/api/admin/messages/${m.id}/read?read=true`); refresh(); }
  };
  return (
    <AdminPage title="Messages" description="Questions sent through the contact form.">
      <Tabs className="mb-4" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} tabs={[{ value: "all", label: "All" }, { value: "unread", label: "Unread" }]} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <ul className="divide-y divide-stone-100">
            {data?.items.map((m) => (
              <li key={m.id}>
                <button onClick={() => select(m)} className={cn("flex w-full gap-3 px-4 py-3 text-left transition hover:bg-stone-50", open?.id === m.id && "bg-blush/60")}>
                  <Avatar name={m.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2"><p className={cn("truncate text-sm", !m.isRead && "font-semibold")}>{m.name}</p><span className="shrink-0 text-[11px] text-stone-400">{relative(m.createdAt)}</span></div>
                    <p className={cn("truncate text-xs", m.isRead ? "text-stone-500" : "text-ink")}>{m.subject || m.message}</p>
                  </div>
                  {!m.isRead && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" />}
                </button>
              </li>
            ))}
            {data && data.items.length === 0 && <li className="p-10 text-center text-sm text-stone-500">No messages.</li>}
          </ul>
        </div>
        <Panel>
          {open ? (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
                <div>
                  <p className="text-lg font-semibold">{open.subject || "(no subject)"}</p>
                  <p className="text-sm text-stone-500">{open.name} · {open.email}{open.phone && ` · ${open.phone}`}</p>
                  <p className="text-xs text-stone-400">{dateTime(open.createdAt)}</p>
                </div>
                <div className="flex gap-2">
                  <a href={`mailto:${open.email}?subject=${encodeURIComponent("Re: " + (open.subject ?? "Your message"))}`} className="btn btn-primary btn-sm rounded-xl!"><Reply className="size-4" /> Reply</a>
                  {open.phone && <a href={telLink(open.phone)} className="btn btn-outline btn-sm rounded-xl!"><Phone className="size-4" /></a>}
                  <button className="btn btn-outline btn-sm rounded-xl!" onClick={async () => { await put(`/api/admin/messages/${open.id}/read?read=false`); setOpen(null); refresh(); }} title="Mark unread"><Mail className="size-4" /></button>
                  <button className="btn btn-sm rounded-xl! text-rose-600 hover:bg-rose-50" onClick={async () => { if (await confirm({ title: "Delete this message?", danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/messages/${open.id}`); setOpen(null); refresh(); } }}><Trash2 className="size-4" /></button>
                </div>
              </div>
              <p className="whitespace-pre-line pt-4 text-[15px] leading-relaxed text-stone-700">{open.message}</p>
            </div>
          ) : <div className="py-20 text-center text-sm text-stone-500"><MailOpen className="mx-auto mb-3 size-8 text-stone-300" />Select a message to read it.</div>}
        </Panel>
      </div>
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
    </AdminPage>
  );
}

export function SubscribersPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, isFetching } = useQuery({ queryKey: ["admin", "subscribers", q, page], queryFn: () => get<Paged<{ id: number; email: string; isActive: boolean; createdAt: string }>>("/api/admin/subscribers", { q, page }) });
  return (
    <AdminPage title="Subscribers" description="People who joined your newsletter. Export to use with your email marketing tool."
      actions={<button className="btn btn-outline btn-sm rounded-xl!" onClick={() => download("/api/admin/subscribers/export").catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Export CSV</button>}>
      <SearchBox className="mb-4 w-full sm:w-80" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search email…" />
      <DataTable rows={data?.items} loading={isFetching} rowKey={(s) => s.id} empty="No subscribers yet."
        columns={[
          { key: "email", header: "Email", cell: (s) => <span className="font-medium">{s.email}</span> },
          { key: "date", header: "Subscribed", cell: (s) => <span className="text-stone-500">{dateTime(s.createdAt)}</span> },
          { key: "x", header: "", className: "text-right", cell: (s) => <button onClick={async () => { if (await confirm({ title: `Remove ${s.email}?`, danger: true, confirmLabel: "Remove" })) { await del(`/api/admin/subscribers/${s.id}`); qc.invalidateQueries({ queryKey: ["admin", "subscribers"] }); } }} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 className="size-4" /></button> },
        ]} />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
    </AdminPage>
  );
}
