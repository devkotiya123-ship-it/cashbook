'use client';

import * as React from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { formatINR } from '@/lib/format';
import type { AdvisorFinding, FinanceAuditReport } from '@/lib/finance-advisor';
import {
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Send,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Landmark,
  CreditCard,
  Bot,
  User,
  KeyRound,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface AdvisorViewProps {
  memberName: string;
  initialAudit: FinanceAuditReport;
  hasGeminiKey: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const STARTER_PROMPTS = [
  {
    label: 'मेरा पूरा फाइनेंस ऑडिट + गलतियाँ बताओ',
    prompt:
      'मेरा पूरा फाइनेंस ऑडिट करो। मेरे लोन, EMI, क्रेडिट कार्ड, बचत दर और खर्च करने की सभी गलतियाँ विस्तार से हिंदी में बताओ और सुधार का प्लान दो।',
  },
  {
    label: 'कौन सा लोन पहले बंद करूँ?',
    prompt:
      'मेरे सभी एक्टिव लोन और क्रेडिट कार्ड देखकर बताओ कि ब्याज बचाने के लिए मुझे सबसे पहले कौन सा लोन या बिल चुकाना चाहिए और कितना एक्स्ट्रा प्रीपेमेंट करना सही रहेगा?',
  },
  {
    label: '90-दिन का सेविंग्स व बजट प्लान',
    prompt:
      'मेरी मौजूदा आय, खर्च और EMI के हिसाब से अगले 3 महीनों के लिए एक प्रैक्टिकल 50-30-20 बजट और इमरजेंसी फंड प्लान हिंदी में बनाओ।',
  },
  {
    label: 'क्या मेरा EMI और कार्ड लोड सेफ है?',
    prompt:
      'क्या मेरा कुल EMI लोड, क्रेडिट कार्ड उपयोग (%) और बैंक लिक्विडिटी सेफ जोन में है? CIBIL स्कोर सुधारने के लिए मुझे क्या कदम उठाने चाहिए?',
  },
];

function SeverityIcon({ severity }: { severity: AdvisorFinding['severity'] }) {
  if (severity === 'critical') {
    return <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />;
  }
  if (severity === 'warning') {
    return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />;
  }
  return <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />;
}

export function AdvisorView({
  memberName,
  initialAudit,
  hasGeminiKey,
}: AdvisorViewProps) {
  const [audit, setAudit] = useState<FinanceAuditReport>(initialAudit);
  const [language, setLanguage] = useState<'hindi' | 'hinglish'>('hindi');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [missingKeyBanner, setMissingKeyBanner] = useState(!hasGeminiKey);

  const s = audit.snapshot;

  async function askAdvisor(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || asking) return;

    setChatError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAsking(true);

    try {
      const res = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          language,
          previousInteractionId: interactionId ?? undefined,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const json = await res.json();

      if (json.audit) {
        setAudit(json.audit as FinanceAuditReport);
      }
      if (json.missingApiKey) {
        setMissingKeyBanner(true);
        setChatError(json.error ?? 'GEMINI_API_KEY server par set nahi hai.');
        return;
      }
      if (!res.ok || !json.ok) {
        setChatError(json.error ?? 'AI Advisor response failed.');
        return;
      }

      if (json.interactionId) {
        setInteractionId(json.interactionId as string);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: String(json.reply ?? ''),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setAsking(false);
    }
  }

  const scoreColor =
    audit.healthScore >= 80
      ? 'text-emerald-300'
      : audit.healthScore >= 60
      ? 'text-amber-300'
      : 'text-rose-300';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            AI Finance Guru (हिंदी फाइनेंस सलाहकार)
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            नमस्ते {memberName} — यह आपके लोन, EMI, कार्ड और खर्च की गलतियाँ देखकर पूरा मार्गदर्शन देता है
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setLanguage('hindi')}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              language === 'hindi'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            हिंदी
          </button>
          <button
            type="button"
            onClick={() => setLanguage('hinglish')}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              language === 'hinglish'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            Hinglish
          </button>
        </div>
      </div>

      {/* Health Score + Core Finance Ratios Hero */}
      <Card className="overflow-hidden border-0 bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white shadow-lg">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                Financial Health Score (वित्तीय स्वास्थ्य स्कोर)
              </p>
              <div className="mt-1 flex items-baseline gap-3">
                <span className={cn('tabular-nums text-4xl font-extrabold', scoreColor)}>
                  {audit.healthScore}/100
                </span>
                <span className="text-sm font-semibold text-white/90">
                  {audit.gradeLabelHindi}
                </span>
              </div>
              <p className="mt-1 text-xs text-indigo-200">
                Net Worth: {formatINR(s.netWorth)} · Liquid: {formatINR(s.totalAssets)} · Total Debt: {formatINR(s.totalLoanOutstanding + s.totalCardOutstanding)}
              </p>
            </div>

            <Button
              size="sm"
              variant="outline"
              className="self-start border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              onClick={() =>
                askAdvisor(
                  language === 'hinglish'
                    ? 'Mera complete finance audit karke meri sabhi loan, EMI, credit card aur cashflow galtiyan point-by-point samjhao aur exact plan do.'
                    : STARTER_PROMPTS[0].prompt
                )
              }
              disabled={asking || missingKeyBanner}
            >
              <Sparkles className="h-4 w-4" />
              {asking ? 'ऑडिट हो रहा है...' : 'AI से पूरा ऑडिट करवाएँ'}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-indigo-200">मासिक बचत दर</p>
              <p className="tabular-nums mt-0.5 text-base font-bold">
                {s.savingsRatePct !== null ? `${s.savingsRatePct}%` : 'डेटा कम है'}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-indigo-200">EMI / आय बोझ</p>
              <p className="tabular-nums mt-0.5 text-base font-bold">
                {s.emiToIncomePct !== null ? `${s.emiToIncomePct}%` : formatINR(s.monthlyEmiTotal)}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-indigo-200">कार्ड उपयोग</p>
              <p className="tabular-nums mt-0.5 text-base font-bold">
                {s.totalCardLimit > 0 ? `${s.overallCardUtilPct}%` : 'कोई कार्ड नहीं'}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-indigo-200">इमरजेंसी बैकअप</p>
              <p className="tabular-nums mt-0.5 text-base font-bold">
                {s.emergencyMonths !== null ? `${s.emergencyMonths} महीने` : 'डेटा कम है'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Instant Automated Audit: Mistakes, Loan Strategy & Action Plan */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              आपकी मुख्य वित्तीय गलतियाँ व चेतावनी ({audit.mistakes.length})
            </CardTitle>
            <CardDescription>
              लाइव CashBook, लोन, EMI और क्रेडिट कार्ड डेटा पर आधारित ऑटो-ऑडिट
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {audit.mistakes.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <span>
                  बधाई हो! अभी कोई बड़ी वित्तीय गलती नहीं मिली। नियमित एंट्री और 20%+ बचत जारी रखें।
                </span>
              </div>
            ) : (
              audit.mistakes.map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    'space-y-1.5 rounded-2xl border p-3.5 text-xs',
                    m.severity === 'critical'
                      ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                      : m.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                      : 'border-indigo-200 bg-indigo-50/60 text-indigo-950'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <SeverityIcon severity={m.severity} />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-bold">{m.titleHindi}</p>
                        <Badge
                          variant={
                            m.severity === 'critical'
                              ? 'danger'
                              : m.severity === 'warning'
                              ? 'warning'
                              : 'default'
                          }
                        >
                          {m.severity === 'critical'
                            ? 'तुरंत सुधारें'
                            : m.severity === 'warning'
                            ? 'ध्यान दें'
                            : 'सुझाव'}
                        </Badge>
                      </div>
                      <p className="leading-relaxed opacity-90">{m.detailHindi}</p>
                      <p className="pt-0.5 font-semibold">सुझाव: {m.actionHindi}</p>
                    </div>
                  </div>
                </div>
              ))
            )}

            {audit.strengthsHindi.length > 0 && (
              <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs text-emerald-900">
                <p className="flex items-center gap-1.5 font-bold">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  आपकी अच्छी आदतें:
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {audit.strengthsHindi.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Action Plan + Loan Priority */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Landmark className="h-4 w-4 text-indigo-600" />
                लोन प्राथमिकता (ब्याज बचाने का क्रम)
              </CardTitle>
              <CardDescription>
                सबसे ज्यादा ब्याज वाले लोन को पहले बंद करें (Debt Avalanche)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {s.loansRankedByInterest.length === 0 ? (
                <p className="text-slate-500">
                  अभी कोई सक्रिय लोन दर्ज नहीं है।{' '}
                  <Link href="/loans" className="font-semibold text-indigo-600 underline">
                    Loans पेज
                  </Link>{' '}
                  पर लोन जोड़ें।
                </p>
              ) : (
                s.loansRankedByInterest.map((l, idx) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">
                        #{idx + 1} {l.loanName} ({l.interestRate}% p.a.)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Paid: {formatINR(l.principalPaid)} / {formatINR(l.principal)} · EMI {formatINR(l.emiAmount)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tabular-nums font-bold text-rose-600">
                        {formatINR(l.remainingBalance)}
                      </p>
                      <p className="text-[10px] text-slate-400">बाकी मूलधन</p>
                    </div>
                  </div>
                ))
              )}

              {s.totalCardOutstanding > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <CreditCard className="h-3.5 w-3.5 text-rose-600" />
                    Card Debt First (~36%+ APR)
                  </span>
                  <span className="tabular-nums font-bold">
                    {formatINR(s.totalCardOutstanding)}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                कदम-दर-कदम फाइनेंस एक्शन प्लान
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-slate-700">
              {audit.stepByStepPlanHindi.map((step, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-slate-50 px-3 py-2 leading-relaxed"
                >
                  {step}
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/loans"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Loans संभालें <ArrowRight className="h-3 w-3" />
                </Link>
                <Link
                  href="/cards"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Card बिल चुकाएँ <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Live Gemini AI Chat in Hindi */}
      <Card className="border-indigo-200/80">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bot className="h-4 w-4 text-indigo-600" />
                AI Finance Coach से सवाल पूछें (Gemini AI)
              </CardTitle>
              <CardDescription>
                अपने लोन, EMI, टैक्स बचत, CIBIL या बजट से जुड़ा कोई भी सवाल हिंदी या Hinglish में पूछें
              </CardDescription>
            </div>
            {messages.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setMessages([]);
                  setInteractionId(null);
                  setChatError(null);
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                New Chat
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {missingKeyBanner && (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <p className="flex items-center gap-2 font-bold">
                <KeyRound className="h-4 w-4 text-amber-700" />
                Live AI Chat चालू करने के लिए 1 बार GEMINI_API_KEY सेट करें:
              </p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>
                  <code className="rounded bg-white px-1 py-0.5 font-mono">
                    https://aistudio.google.com/apikey
                  </code>{' '}
                  से फ्री Gemini API Key बनाएं।
                </li>
                <li>
                  अपनी <code>.env.local</code> फ़ाइल और Vercel Environment Variables में{' '}
                  <code>GEMINI_API_KEY=...</code> सेव करके री-डिप्लॉय करें।
                </li>
              </ol>
            </div>
          )}

          {/* Starter Quick Prompts */}
          <div className="flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                disabled={asking}
                onClick={() => askAdvisor(sp.prompt)}
                className="rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                {sp.label}
              </button>
            ))}
          </div>

          {/* Chat Thread */}
          {messages.length > 0 && (
            <div className="max-h-[460px] space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex gap-2.5',
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  )}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={cn(
                      'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap sm:text-sm',
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-800 shadow-xs'
                    )}
                  >
                    {msg.text}
                  </div>
                  {msg.role === 'user' && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-700 text-white">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))}
              {asking && (
                <div className="flex items-center gap-2 text-xs text-indigo-700">
                  <Sparkles className="h-4 w-4 animate-spin" />
                  आपका पूरा डेटा जांचकर हिंदी में सलाह तैयार की जा रही है...
                </div>
              )}
            </div>
          )}

          {chatError && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {chatError}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askAdvisor(input);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="अपना सवाल यहाँ लिखें (जैसे: मेरे कार लोन में हर महीने ₹3,000 ज्यादा जमा करने पर कितना ब्याज बचेगा?)..."
              className="flex-1"
            />
            <Button
              type="submit"
              disabled={asking || !input.trim()}
              className="sm:h-auto sm:px-5"
            >
              <Send className="h-4 w-4" />
              {asking ? 'सोच रहा है...' : 'पूछें'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
