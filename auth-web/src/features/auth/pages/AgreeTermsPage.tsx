// src/features/auth2/pages/AgreeTermsPage.tsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";

import { withBase } from "@/ui/Header";
import { PageShell } from "@/ui/PageShell";
import { usePageScale } from "@/ui/usePageScale";

const TERMS_VERSION   = import.meta.env.VITE_TERMS_VERSION   ?? "2025-09-01";
const PRIVACY_VERSION = import.meta.env.VITE_PRIVACY_VERSION ?? "2025-09-01";

const BASE = {
    W: 1264,
    MARGIN_X: 108,
    BLOCK_W: 1048,

    ROW_PAD_Y: 22,
    ROW_BORDER: 1,

    TITLE_FZ: 44,

    BTN_W: 848,
    BTN_H: 124,

    GAP_Y: 24,
} as const;

function useScale() {
    const { s, px } = usePageScale({ baseW: BASE.W, max: 1.2 });
    const spx = px;
    return { s, px, spx };
}

function CheckRow({
                      id, checked, onChange, label, right, padY, fontPx, borderTop,
                  }: {
    id: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    label: React.ReactNode;
    right?: React.ReactNode;
    padY: number;
    fontPx: number;
    borderTop?: boolean;
}) {
    return (
        <div
            style={{
                display: "flex",
                alignItems: "center",
                paddingTop: padY,
                paddingBottom: padY,
                borderTop: borderTop ? `${BASE.ROW_BORDER}px solid #e5e5e5` : "none",
            }}
        >
            <label
                htmlFor={id}
                style={{ display: "flex", alignItems: "center", cursor: "pointer", flex: 1, minWidth: 0 }}
            >
                <input
                    id={id}
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => onChange(e.target.checked)}
                    style={{ width: fontPx, height: fontPx }}
                />
                <span style={{ marginLeft: 12, fontSize: fontPx, fontWeight: 800 }}>{label}</span>
            </label>

            {right ? <div style={{ marginLeft: 12 }}>{right}</div> : null}
        </div>
    );
}

const SS_KEY = "bt.agree.checks";

function loadChecks() {
    try { return JSON.parse(sessionStorage.getItem(SS_KEY) || "{}"); } catch { return {}; }
}
function saveChecks(v: { terms: boolean; privacy: boolean; sms: boolean }) {
    sessionStorage.setItem(SS_KEY, JSON.stringify(v));
}

export default function AgreeTermsPage() {
    const nav = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const returnUrl = searchParams.get("return_url") || (location.state as any)?.returnUrl || "";
    const { s, spx } = useScale();

    const saved = loadChecks();
    const [terms, setTermsRaw] = useState<boolean>(!!saved.terms);
    const [privacy, setPrivacyRaw] = useState<boolean>(!!saved.privacy);
    const [sms, setSmsRaw] = useState<boolean>(!!saved.sms);

    const setTerms = (v: boolean) => { setTermsRaw(v); saveChecks({ terms: v, privacy, sms }); };
    const setPrivacy = (v: boolean) => { setPrivacyRaw(v); saveChecks({ terms, privacy: v, sms }); };
    const setSms = (v: boolean) => { setSmsRaw(v); saveChecks({ terms, privacy, sms: v }); };

    useEffect(() => {
        const agreed = (location.state as { agreed?: string } | null)?.agreed;
        if (agreed === "terms")   { setTermsRaw(true);   saveChecks({ terms: true,  privacy, sms }); }
        if (agreed === "privacy") { setPrivacyRaw(true); saveChecks({ terms, privacy: true,  sms }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.state]);

    const allOn = useMemo(() => terms && privacy && sms, [terms, privacy, sms]);
    const canNext = useMemo(() => terms && privacy, [terms, privacy]);

    const toggleAll = (next: boolean) => {
        setTermsRaw(next);
        setPrivacyRaw(next);
        setSmsRaw(next);
        saveChecks({ terms: next, privacy: next, sms: next });
    };

    const goNext = () => {
        const agreements = {
            terms_version: TERMS_VERSION,
            privacy_version: PRIVACY_VERSION,
            marketing_sms: sms,
        };
        const fromEvent = !!(location.state as any)?.fromEvent;
        sessionStorage.removeItem(SS_KEY);
        sessionStorage.setItem("bt.agreements", JSON.stringify(agreements));
        nav("/auth/register", { state: { agreements, fromEvent, returnUrl }, replace: true });
    };

    return (
        <PageShell
            title="이용 동의"
            onBack={() => nav(-1)}
            backIcon={withBase("icons/prev1.svg")}
            width={spx(BASE.W)}
        >
            <div style={{ width: spx(BASE.BLOCK_W), margin: "0 auto", paddingLeft: spx(BASE.MARGIN_X), paddingRight: spx(BASE.MARGIN_X) }}>
                <h1 style={{ fontSize: spx(BASE.TITLE_FZ), margin: 0, marginBottom: spx(16), fontWeight: 800 }}>이용 동의</h1>

                <CheckRow id="all" checked={allOn} onChange={toggleAll} label={"전체 동의"} padY={s(BASE.ROW_PAD_Y)} fontPx={s(32)} />
                <div style={{ height: 1, background: "#e5e5e5" }} />

                <CheckRow
                    id="terms" checked={terms} onChange={setTerms} borderTop
                    label={<span>[필수] 서비스 이용약관 동의</span>}
                    right={<button onClick={() => nav("/legal/terms")} style={{ fontSize: spx(18), textDecoration: "underline", background: "none", border: "none", cursor: "pointer", padding: 0 }}>전문보기</button>}
                    padY={s(BASE.ROW_PAD_Y)} fontPx={s(28)}
                />

                <CheckRow
                    id="privacy" checked={privacy} onChange={setPrivacy} borderTop
                    label={<span>[필수] 개인정보처리방침 동의</span>}
                    right={<button onClick={() => nav("/legal/privacy")} style={{ fontSize: spx(18), textDecoration: "underline", background: "none", border: "none", cursor: "pointer", padding: 0 }}>전문보기</button>}
                    padY={s(BASE.ROW_PAD_Y)} fontPx={s(28)}
                />

                <div style={{ display: "grid", placeItems: "center", marginTop: spx(BASE.GAP_Y * 2), marginBottom: spx(40) }}>
                    <button
                        disabled={!canNext}
                        onClick={goNext}
                        style={{
                            width: spx(BASE.BTN_W), height: spx(BASE.BTN_H), borderRadius: spx(12),
                            background: "#000", color: "#fff", fontWeight: 800, fontSize: spx(32),
                            opacity: canNext ? 1 : 0.5, border: "none",
                        }}
                    >
                        다음
                    </button>
                </div>
            </div>
        </PageShell>
    );
}
