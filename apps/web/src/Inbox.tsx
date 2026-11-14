import { useState } from "react";
import { Check, Clock3, Undo2, UserRound, Wallet, X } from "lucide-react";
import { toJalali } from "@mehran/domain";
import { useApp } from "./state";
import { api, fa } from "./lib";
import { Badge, Button, Empty, Modal, TextArea } from "./ui";
import type { Approval } from "./types";
function Review({ request, status }: { request: Approval; status: string }) {
  const { run, close, busy } = useApp();
  const [note, setNote] = useState("");
  return (
    <Modal
      title={status === "APPROVED" ? "تأیید درخواست" : "رد درخواست"}
      onClose={close}
    >
      <div className="notice warning">
        {request.targetLabel}
        <br />
        {request.reason}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => api("/requests/" + request.id + "/review", { status, note }),
            "نتیجه بررسی ثبت شد",
          );
        }}
      >
        <TextArea
          label="توضیح مدیر (اختیاری)"
          value={note}
          onChange={setNote}
        />
        <p className="help-text">
          {status === "APPROVED"
            ? "با تأیید، عملیات درخواستی اعمال می‌شود و سابقه آن در سیستم می‌ماند."
            : "رد درخواست هیچ تغییری در پرداخت یا پرونده ایجاد نمی‌کند."}
        </p>
        <div className="form-actions">
          <Button
            type="submit"
            tone={status === "APPROVED" ? "success" : "danger"}
            disabled={busy}
          >
            {status === "APPROVED" ? "تأیید و اعمال" : "رد درخواست"}
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function Inbox() {
  const { data, modal } = useApp();
  const [status, setStatus] = useState("PENDING");
  const tabs = [
    { id: "PENDING", title: "در انتظار تأیید", icon: Clock3 },
    { id: "APPROVED", title: "تأییدشده", icon: Check },
    { id: "REJECTED", title: "ردشده", icon: X },
  ];
  const labels: Record<string, string> = {
    VOID_PAYMENT: "لغو دریافت",
    DELETE_MEMBER: "بایگانی فرد",
    DELETE_LOAN: "بایگانی وام",
    WAIVE_PENALTY: "بخشودگی دیرکرد",
    SETTLE_LOAN: "تسویه زودهنگام",
  };
  const rows = data.requests.filter((r) => r.status === status);
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>کارتابل درخواست‌ها</h2>
          <p>بررسی درخواست بایگانی پرونده و لغو دریافت با حفظ سابقه</p>
        </div>
        <Badge>
          {data.user.role === "ADMIN"
            ? "دسترسی بررسی مدیر"
            : "مشاهده وضعیت درخواست‌ها"}
        </Badge>
      </div>
      <div className="inbox-tabs">
        {tabs.map((t) => (
          <button
            className={status === t.id ? "active" : ""}
            key={t.id}
            onClick={() => setStatus(t.id)}
          >
            <t.icon size={18} />
            {t.title}
            <span>
              {fa(data.requests.filter((r) => r.status === t.id).length)}
            </span>
          </button>
        ))}
      </div>
      {rows.length ? (
        <div className="request-list">
          {rows.map((r) => (
            <div
              key={r.id}
              className={"panel request " + r.status.toLowerCase()}
            >
              <div className="section-heading">
                <div>
                  <h3>
                    {r.kind === "VOID_PAYMENT" ? (
                      <Undo2 size={20} />
                    ) : r.kind === "DELETE_MEMBER" ? (
                      <UserRound size={20} />
                    ) : (
                      <Wallet size={20} />
                    )}
                    درخواست {labels[r.kind]}
                  </h3>
                  <p>{r.targetLabel}</p>
                </div>
                <Badge
                  tone={
                    r.status === "PENDING"
                      ? "warning"
                      : r.status === "APPROVED"
                        ? "success"
                        : "danger"
                  }
                >
                  {tabs.find((t) => t.id === r.status)?.title}
                </Badge>
              </div>
              <p className="request-reason">{r.reason}</p>
              {r.payload?.quote && (
                <div className="notice blue">
                  مبلغ سند:{" "}
                  {Number(r.payload.quote.amount).toLocaleString("fa-IR")} ریال
                  · تاریخ: {fa(toJalali(r.payload.quote.effectiveOn))}
                </div>
              )}
              <div className="request-footer">
                <span>
                  درخواست‌دهنده: {r.requester.name} ·{" "}
                  {fa(toJalali(r.createdAt))}
                </span>
                {r.status === "PENDING" && data.user.role === "ADMIN" ? (
                  <div className="row-actions">
                    <Button
                      tone="success"
                      onClick={() =>
                        modal(<Review request={r} status="APPROVED" />)
                      }
                    >
                      <Check size={17} />
                      تأیید
                    </Button>
                    <Button
                      tone="danger-light"
                      onClick={() =>
                        modal(<Review request={r} status="REJECTED" />)
                      }
                    >
                      <X size={17} />
                      رد درخواست
                    </Button>
                  </div>
                ) : (
                  r.reviewer && (
                    <span>
                      بررسی توسط {r.reviewer.name} ·{" "}
                      {fa(toJalali(r.reviewedAt!))}
                    </span>
                  )
                )}
              </div>
              {r.reviewNote && (
                <div className="review-note">توضیح مدیر: {r.reviewNote}</div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="panel">
          <Empty>
            درخواستی در بخش «{tabs.find((t) => t.id === status)?.title}» وجود
            ندارد.
          </Empty>
        </div>
      )}
    </>
  );
}
