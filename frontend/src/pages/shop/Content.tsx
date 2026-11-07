import { useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Mail, MapPin, Phone, Send } from "lucide-react";
import { errorMessage, get, post } from "@/lib/api";
import { date } from "@/lib/format";
import { track } from "@/lib/analytics";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { EmptyState, PageLoader, Spinner, useTitle } from "@/components/ui/Misc";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { Blossom, SocialLinks, WhatsApp } from "@/components/icons";
import { telLink, whatsappLink } from "@/lib/utils";

export function CmsPage() {
  const { slug = "" } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["page", slug],
    queryFn: () => get<{ title: string; content: string; seoTitle: string | null; seoDescription: string | null; updatedAt: string }>(`/api/pages/${slug}`),
  });
  useTitle(data?.seoTitle ?? data?.title, data?.seoDescription);
  if (isLoading) return <PageLoader />;
  if (error || !data) return <NotFoundPage />;
  return (
    <article>
      <header className="relative overflow-hidden bg-blush">
        <Blossom center={false} className="absolute -right-12 -top-12 size-64 text-sakura/40" />
        <div className="container-x relative py-16 text-center sm:py-20">
          <p className="eyebrow">Core X</p>
          <h1 className="mt-3 font-display text-4xl sm:text-5xl">{data.title}</h1>
          <p className="mt-3 text-xs text-muted">Last updated {date(data.updatedAt)}</p>
        </div>
      </header>
      <div className="container-x py-14">
        <div className="prose-cx mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: data.content }} />
      </div>
    </article>
  );
}

export function ContactPage() {
  useTitle("Contact us");
  const { general } = useStore();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", phone: "", subject: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post("/api/contact", form);
      track.lead();
      setSent(true);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cards = [
    general.phone && { Icon: Phone, title: "Call us", value: general.phone, href: telLink(general.phone) },
    general.whatsApp && { Icon: WhatsApp, title: "WhatsApp", value: `+${general.whatsApp}`, href: whatsappLink(general.whatsApp) },
    general.email && { Icon: Mail, title: "Email", value: general.email, href: `mailto:${general.email}` },
    general.address && { Icon: MapPin, title: "Visit", value: general.address },
  ].filter(Boolean) as { Icon: typeof Phone; title: string; value: string; href?: string }[];

  return (
    <div>
      <header className="relative overflow-hidden bg-blush">
        <Blossom center={false} className="absolute -left-10 -top-10 size-56 text-sakura/40" />
        <div className="container-x relative py-16 text-center">
          <p className="eyebrow">We're here to help</p>
          <h1 className="mt-3 font-display text-4xl sm:text-5xl">Get in touch</h1>
          <p className="mx-auto mt-3 max-w-lg text-muted">Questions about sizing, an order or a collaboration? Send us a message — we usually reply within a few hours.</p>
        </div>
      </header>
      <div className="container-x grid grid-cols-1 gap-10 py-14 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4">
          {cards.map(({ Icon, title, value, href }) => (
            <a key={title} href={href} target={href?.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="card flex items-center gap-4 p-5 transition hover:border-brand/40">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-blush text-brand"><Icon className="size-5" /></span>
              <span><span className="block text-xs uppercase tracking-[0.2em] text-muted">{title}</span><span className="font-medium">{value}</span></span>
            </a>
          ))}
          {general.businessHours && <p className="flex items-center gap-2 px-1 text-sm text-muted"><Clock className="size-4 text-brand" />{general.businessHours}</p>}
          <SocialLinks className="px-1 pt-2 text-ink" />
          {general.mapEmbedUrl && general.mapEmbedUrl.startsWith("https://") && (
            <iframe title="Map" src={general.mapEmbedUrl} className="mt-4 h-64 w-full rounded-card border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          )}
        </div>
        <div className="card p-6 sm:p-10">
          {sent ? (
            <EmptyState title="Message sent!" text="Thank you for reaching out. We'll get back to you soon." action={<Link to="/shop" className="btn btn-primary">Continue shopping</Link>} />
          ) : (
            <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
              <h2 className="font-display text-2xl sm:col-span-2">Send a message</h2>
              <Field label="Name" required><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Email" required><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Phone"><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Subject"><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
              <Field label="Message" required className="sm:col-span-2"><Textarea required minLength={5} rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
              <input type="text" tabIndex={-1} autoComplete="off" className="hidden" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} aria-hidden />
              <button className="btn btn-primary btn-lg sm:col-span-2" disabled={busy}>{busy ? <Spinner className="size-4" /> : <><Send className="size-4" /> Send message</>}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  useTitle("Page not found");
  return (
    <div className="relative overflow-hidden py-28 text-center">
      <Blossom className="absolute left-1/2 top-10 size-80 -translate-x-1/2 text-blush" />
      <div className="relative container-x">
        <p className="font-display text-[7rem] leading-none text-brand sm:text-[10rem]">404</p>
        <h1 className="mt-2 font-display text-3xl">This petal drifted away</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">The page you're looking for doesn't exist or has moved.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/" className="btn btn-primary">Go home</Link>
          <Link to="/shop" className="btn btn-outline">Shop all</Link>
        </div>
      </div>
    </div>
  );
}
