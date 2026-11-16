import { Collections } from "./Collections";
import { PhoneCall } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Home,
  Inbox,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings2,
  ShieldCheck,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { today, toJalali } from "@mehran/domain";
import { api, fa } from "./lib";
import { AppContext } from "./state";
import { Badge, Busy, Button, Field, Modal } from "./ui";
import type { Data } from "./types";
import { Dashboard } from "./Dashboard";
import { Members } from "./Members";
import { Loans } from "./Loans";
import { Inbox as InboxPage } from "./Inbox";
import { Settings } from "./Settings";
function PasswordForm({
  close,
  onSuccess,
}: {
  close: () => void;
  onSuccess: () => void;
}) {
  const [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title="تغییر رمز عبور" onClose={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api("/auth/password", { current, password });
            onSuccess();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field
          label="رمز فعلی"
          value={current}
          onChange={setCurrent}
          type="password"
          required
        />
        <Field
          label="رمز جدید"
          value={password}
          onChange={setPassword}
          type="password"
          required
          hint="حداقل ۱۰ نویسه؛ پس از تغییر دوباره وارد شوید"
        />
        {error && (
          <div className="notice danger" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button type="submit" tone="primary" disabled={busy}>
            ذخیره رمز
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export default function App() {
  const [data, setData] = useState<Data | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [modal, setModal] = useState<ReactNode>(null),
    [printNode, setPrint] = useState<ReactNode>(null),
    [route, setRoute] = useState(location.hash.slice(1) || "dashboard"),
    [toast, setToast] = useState<{ message: string; error: boolean } | null>(
      null,
    ),
    [loginError, setLoginError] = useState("");
  const [username, setUsername] = useState("admin"),
    [password, setPassword] = useState("");
  const refresh = async () => {
    const d = await api<Data>("/bootstrap");
    setData(d);
  };
  useEffect(() => {
    // پنل مالی: در هر بار ورود به صفحه، نشست قبلی باطل می‌شود و رمز دوباره لازم است.
    void api("/auth/logout")
      .catch(() => undefined)
      .finally(() => setLoading(false));
    const change = () => setRoute(location.hash.slice(1) || "dashboard");
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!printNode) return;
    const done = () => setPrint(null);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 150);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printNode]);
  const go = (path: string) => {
    location.hash = path;
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const run = async (
    task: () => Promise<unknown>,
    message: string,
    close = true,
  ) => {
    if (busy) return false;
    setBusy(true);
    try {
      await task();
      await refresh();
      if (close) setModal(null);
      setToast({ message, error: false });
      return true;
    } catch (e) {
      setToast({ message: (e as Error).message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/auth/login", { username, password });
      await refresh();
      setPassword("");
      setLoginError("");
    } catch (e) {
      setLoginError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (loading)
    return (
      <div className="initial-loading">
        <BookOpen size={34} />
        <Busy />
      </div>
    );
  if (!data)
    return (
      <div className="login-page">
        <div className="login-brand">
          <span className="brand-logo">
            <BookOpen size={29} />
          </span>
          <h1>دفترچه اقساط</h1>
          <p>همه دفترچه‌ها، دریافت‌ها و سررسیدها؛ یک‌جا</p>
        </div>
        <form className="login-card" onSubmit={login}>
          <h2>ورود به حساب کاربری</h2>
          <p className="muted">برای مدیریت دفترچه‌ها وارد شوید.</p>
          <Field
            label="نام کاربری"
            value={username}
            onChange={setUsername}
            required
          />
          <Field
            label="رمز عبور"
            value={password}
            onChange={setPassword}
            type="password"
            required
          />
          {loginError && (
            <div className="notice danger" role="alert">
              {loginError}
            </div>
          )}
          <Button type="submit" tone="primary" disabled={busy}>
            {busy ? "در حال ورود…" : "ورود به دفترچه اقساط"}
          </Button>
          <div className="login-security">
            <ShieldCheck size={15} />
            اطلاعات در پایگاه‌داده مجموعه نگهداری می‌شود.
          </div>
        </form>
        <small className="login-footer">مدیریت ساده و شفاف اقساط</small>
      </div>
    );
  const nav = [
    { id: "dashboard", title: "داشبورد مدیریتی", icon: Home },
    { id: "members", title: "افراد", icon: UsersRound },
    { id: "loans", title: "وام‌ها و اقساط", icon: Wallet },
    { id: "inbox", title: "کارتابل", icon: Inbox },
    { id: "collections", title: "پیگیری وصول", icon: PhoneCall },
    ...(data.user.role === "ADMIN"
      ? [{ id: "settings", title: "تنظیمات", icon: Settings2 }]
      : []),
  ];
  const [page, sub] = route.split("/");
  const pending = data.requests.filter((r) => r.status === "PENDING").length;
  return (
    <AppContext.Provider
      value={{
        data,
        busy,
        refresh,
        run,
        modal: setModal,
        close: () => setModal(null),
        print: setPrint,
        go,
      }}
    >
      <div className="app-shell" inert={!!modal}>
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand" onClick={() => go("dashboard")}>
              <span className="brand-logo">
                <BookOpen size={24} />
              </span>
              <div>
                <strong>{data.settings.organization}</strong>
                <small>مدیریت وام و دفترچه اقساط</small>
              </div>
            </div>
            <div className="account">
              <div className="account-info">
                <b>{data.user.name}</b>
                <span>
                  {data.user.role === "ADMIN" ? "مدیر سیستم" : "اپراتور"}
                </span>
              </div>
              <span className="avatar header-avatar">{data.user.name[0]}</span>
              <span className="header-divider" />
              <button
                title="تغییر رمز"
                aria-label="تغییر رمز"
                onClick={() =>
                  setModal(
                    <PasswordForm
                      close={() => setModal(null)}
                      onSuccess={() => {
                        setModal(null);
                        setData(null);
                        setPassword("");
                        setLoginError("رمز تغییر کرد؛ با رمز جدید وارد شوید");
                      }}
                    />,
                  )
                }
              >
                <KeyRound size={18} />
              </button>
              <button
                title="خروج"
                aria-label="خروج"
                onClick={async () => {
                  try {
                    await api("/auth/logout");
                    setData(null);
                    setPassword("");
                  } catch (e) {
                    setToast({ message: (e as Error).message, error: true });
                  }
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>
        <div className="navigation-wrap">
          <nav aria-label="منوی اصلی">
            {nav.map((n) => (
              <button
                key={n.id}
                className={page === n.id ? "active" : ""}
                onClick={() => go(n.id)}
              >
                <n.icon size={19} />
                {n.title}
                {n.id === "inbox" && pending > 0 && (
                  <span className="nav-count">{fa(pending)}</span>
                )}
              </button>
            ))}
          </nav>
          <span className="today">
            <span className="live-dot" />
            {fa(toJalali(today()))}
            <button
              aria-label="به‌روزرسانی اطلاعات"
              title="به‌روزرسانی اطلاعات"
              onClick={() =>
                void run(async () => {}, "اطلاعات به‌روز شد", false)
              }
              disabled={busy}
            >
              <RefreshCw size={15} className={busy ? "spin" : ""} />
            </button>
          </span>
        </div>
        <main key={page}>
          {page === "members" ? (
            <Members />
          ) : page === "loans" ? (
            <Loans sub={sub} />
          ) : page === "inbox" ? (
            <InboxPage />
          ) : page === "collections" ? (
            <Collections />
          ) : page === "settings" && data.user.role === "ADMIN" ? (
            <Settings />
          ) : (
            <Dashboard />
          )}
        </main>
        <footer className="footer">
          <span>
            <BookOpen size={15} />
            {data.settings.organization}
          </span>
          <span>مبالغ به ریال · سررسیدها بر اساس تقویم شمسی</span>
        </footer>
      </div>
      {modal}
      {toast && (
        <div
          role={toast.error ? "alert" : "status"}
          className={"toast " + (toast.error ? "error" : "")}
        >
          <span>{toast.error ? <X size={19} /> : <Check size={19} />}</span>
          {toast.message}
          <button aria-label="بستن پیام" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      <div id="print-root">{printNode}</div>
    </AppContext.Provider>
  );
}
