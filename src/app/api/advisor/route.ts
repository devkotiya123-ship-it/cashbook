import { NextResponse, type NextRequest } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@/lib/supabase/server';
import { getAllowedMember, isEmailAllowed } from '@/lib/auth-constants';
import {
  fetchCoreLookups,
  fetchCreditCards,
  fetchLoansAndEmis,
  fetchPendingImportsCount,
  fetchTransactions,
} from '@/lib/data-queries';
import {
  buildFinanceAudit,
  buildOfflineAdvisorAnswer,
  formatAuditPromptContext,
} from '@/lib/finance-advisor';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isEmailAllowed(user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const member = getAllowedMember(user.email);
  let body: {
    message?: string;
    language?: 'hindi' | 'hinglish';
    previousInteractionId?: string;
    history?: { role: 'user' | 'assistant'; text: string }[];
  } = {};

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const userQuestion = (body.message ?? '').trim();
  if (!userQuestion) {
    return NextResponse.json({ error: 'Please write a question first.' }, { status: 400 });
  }

  const [lookups, transactions, loansData, cards, pendingImportsCount] = await Promise.all([
    fetchCoreLookups(),
    fetchTransactions(),
    fetchLoansAndEmis(),
    fetchCreditCards(),
    fetchPendingImportsCount(),
  ]);

  const audit = buildFinanceAudit({
    accounts: lookups.accounts,
    transactions,
    loans: loansData.loans,
    emis: loansData.emis,
    cards,
    pendingImportsCount,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({
      ok: false,
      missingApiKey: true,
      audit,
      error:
        'Live AI chat ke liye server par GEMINI_API_KEY add karni hogi (niche audit report abhi bhi poori tarah ready hai).',
    });
  }

  const langMode = body.language === 'hinglish' ? 'Hinglish' : 'Hindi (Devanagari + simple finance terms)';
  const snapshotContext = formatAuditPromptContext(audit);

  const systemInstruction = `You are "CashBook AI Finance Guru" — a highly skilled Indian Chartered Accountant & Personal Finance Mentor advising brothers Pawan and Dev on their shared INR finances.
Reply in ${langMode}, warm, direct, practical, and completely structured with clear headings & bullet points.
Rules:
1. Base EVERY number strictly on the LIVE SHARED FINANCE SNAPSHOT provided below — never invent accounts, balances, loans, or transactions. If a category has ₹0 or no loans/cards exist yet, clearly note it and still give actionable guidance.
2. Always highlight:
   - Exact financial mistakes ("गलतियाँ / सुधार") found in their Loans, EMIs, Credit Card utilization, Cashflow, Emergency Fund, and Expense tracking.
   - Loan repayment / interest-saving strategy (Credit Card > High-interest loan Avalanche order vs EMI load ratio).
   - Clear step-by-step action plan with exact ₹ INR figures (Indian number format like ₹1,65,728).
3. Keep answers practical and tailored to Indian banking (CIBIL score, NACH, Sweep FD, 50-30-20 rule, emergency fund, loan part-prepayment).`;

  const historyLines = Array.isArray(body.history)
    ? body.history
        .slice(-6)
        .filter((h) => h && typeof h.text === 'string' && h.text.trim())
        .map((h) => `${h.role === 'user' ? 'User' : 'Advisor'}: ${h.text.trim()}`)
        .join('\n')
    : '';

  const composedInput = [
    snapshotContext,
    historyLines ? `RECENT CONVERSATION:\n${historyLines}` : '',
    `USER (${member?.name ?? 'Member'}) QUESTION:\n${userQuestion}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  type AdvisorAttempt =
    | { kind: 'interaction'; model: string; timeoutMs: number; thinking?: 'medium' }
    | { kind: 'generate'; model: string; timeoutMs: number; inlineSystem?: boolean };

  const attempts: AdvisorAttempt[] = [
    { kind: 'interaction', model: 'gemini-4-hydrogen', timeoutMs: 6000, thinking: 'medium' },
    { kind: 'generate', model: 'gemini-3.5-flash-lite', timeoutMs: 10000 },
    { kind: 'generate', model: 'gemini-3.1-flash-lite', timeoutMs: 10000 },
    { kind: 'interaction', model: 'gemini-3.5-flash-lite', timeoutMs: 12000, thinking: 'medium' },
    { kind: 'generate', model: 'gemma-4-26b-a4b-it', timeoutMs: 12000, inlineSystem: true },
  ];

  const ai = new GoogleGenAI({ apiKey });

  for (const step of attempts) {
    try {
      if (step.kind === 'interaction') {
        const prevIds = body.previousInteractionId
          ? [body.previousInteractionId, undefined]
          : [undefined];

        for (const prevId of prevIds) {
          try {
            const interaction = await ai.interactions.create(
              {
                model: step.model,
                system_instruction: systemInstruction,
                input: composedInput,
                ...(prevId ? { previous_interaction_id: prevId } : {}),
                generation_config: {
                  ...(step.thinking ? { thinking_level: step.thinking } : {}),
                  max_output_tokens: 4096,
                },
              },
              { maxRetries: 0, timeout: step.timeoutMs }
            );
            const text = interaction.output_text?.trim();
            if (text) {
              return NextResponse.json({
                ok: true,
                reply: text,
                interactionId: interaction.id ?? null,
                model: step.model,
                audit,
              });
            }
          } catch (innerErr) {
            const status = (innerErr as { status?: number })?.status;
            if (status === 401 || status === 403) throw innerErr;
          }
        }
        continue;
      }

      const response = await ai.models.generateContent({
        model: step.model,
        contents: step.inlineSystem
          ? `${systemInstruction}\n\n${composedInput}`
          : composedInput,
        config: {
          ...(step.inlineSystem ? {} : { systemInstruction }),
          maxOutputTokens: 4096,
          httpOptions: { timeout: step.timeoutMs },
          abortSignal: AbortSignal.timeout(step.timeoutMs),
        },
      });
      const text = response.text?.trim();
      if (text) {
        return NextResponse.json({
          ok: true,
          reply: text,
          interactionId: null,
          model: step.model,
          audit,
        });
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        return NextResponse.json(
          {
            ok: false,
            error: 'Gemini API key invalid ya unauthorized hai. Kripya valid key check karein.',
            audit,
          },
          { status: 502 }
        );
      }
    }
  }

  return NextResponse.json({
    ok: true,
    reply: buildOfflineAdvisorAnswer(audit, userQuestion, body.language ?? 'hindi'),
    interactionId: null,
    model: 'cashbook-local-ca',
    fallbackOffline: true,
    audit,
  });
}
