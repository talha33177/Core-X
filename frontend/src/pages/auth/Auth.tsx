import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { errorMessage, post } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { Checkbox, Field, Input } from "@/components/ui/Form";
import { Spinner, useTitle } from "@/components/ui/Misc";
import { Blossom } from "@/components/icons";

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const { general } = useStore();
  return (
    <div className="container-x grid min-h-[calc(100vh-var(--cx-header-h)-36px)] grid-cols-1 items-center gap-10 py-12 lg:grid-cols-2">
      <div className="relative hidden h-full min-h-[560px] overflow-hidden rounded-card bg-seigaiha lg:block">
        <div className="absolute inset-0 bg-gradient-to-br from-brand/90 to-brand-dark/95" />
        <Blossom center={false} className="absolute -right-20 -top-20 size-96 text-white/10" />
        <Blossom center={false} className="absolute -bottom-16 -left-10 size-72 text-white/10" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <Blossom className="size-12 text-sakura" />
          <p className="mt-6 font-display text-4xl leading-tight">Elegance that feels<br />like home.</p>
          <p className="mt-4 max-w-sm text-white/75">Track orders, save addresses and keep your favourite {general.storeName} pieces in one place.</p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-md">
        <h1 className="font-display text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-8 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  );
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-12" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
}

export function LoginPage() {
  useTitle("Sign in");
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "", remember: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (user) return <Navigate to={safeNext(params.get("next"))} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.email, form.password, form.remember);
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your account." footer={<>New here? <Link to={`/register${params.get("next") ? `?next=${encodeURIComponent(params.get("next")!)}` : ""}`} className="font-medium text-brand hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <Field label="Email"><Input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><PasswordInput required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <div className="flex items-center justify-between">
          <Checkbox checked={form.remember} onChange={(remember) => setForm({ ...form, remember })} label="Keep me signed in" />
          <Link to="/forgot-password" className="text-sm text-brand hover:underline">Forgot password?</Link>
        </div>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Sign in"}</button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  useTitle("Create account");
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (user) return <Navigate to={safeNext(params.get("next"))} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({ ...form, phone: form.phone || undefined });
      toast.success("Welcome to Core X! 🌸");
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="It only takes a minute." footer={<>Already have an account? <Link to="/login" className="font-medium text-brand hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <Field label="Full name" required><Input required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email" required><Input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Mobile number" hint="Optional — makes checkout faster"><Input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
        <Field label="Password" required hint="At least 8 characters"><PasswordInput required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Create account"}</button>
        <p className="text-center text-xs text-muted">By creating an account you agree to our <Link to="/pages/terms" className="underline">terms</Link> and <Link to="/pages/privacy-policy" className="underline">privacy policy</Link>.</p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  useTitle("Forgot password");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const toast = useToast();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await post<{ message: string }>("/api/auth/forgot-password", { email });
      setMessage(res.message);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your email and we'll send you a reset link." footer={<Link to="/login" className="text-brand hover:underline">Back to sign in</Link>}>
      {message ? (
        <p className="rounded-card bg-blush p-5 text-sm leading-relaxed">{message}</p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
          <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Send reset link"}</button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  useTitle("Reset password");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const token = params.get("token") ?? "";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return toast.error("Passwords don't match.");
    setBusy(true);
    try {
      const res = await post<{ message: string }>("/api/auth/reset-password", { token, password });
      toast.success(res.message);
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title="Choose a new password" footer={<Link to="/login" className="text-brand hover:underline">Back to sign in</Link>}>
      {!token ? (
        <p className="rounded-card bg-rose-50 p-5 text-sm text-rose-700">This reset link is incomplete. Please use the link from your email.</p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field label="New password" hint="At least 8 characters"><PasswordInput required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirm password"><PasswordInput required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
          <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Update password"}</button>
        </form>
      )}
    </AuthShell>
  );
}
