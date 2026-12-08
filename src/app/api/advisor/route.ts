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
import { buildFinanceAudit, formatAuditPromptContext } from '@/lib/finance-advisor';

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

  const composedInput = `${snapshotContext}

USER (${member?.name ?? 'Member'}) QUESTION:
${userQuestion}`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: composedInput,
      ...(body.previousInteractionId
        ? { previous_interaction_id: body.previousInteractionId }
        : {}),
      generation_config: {
        thinking_level: 'medium',
        max_output_tokens: 4096,
      },
    });

    const reply =
      interaction.output_text?.trim() ||
      'माफ़ कीजिए, अभी AI उत्तर तैयार नहीं हो पाया। कृपया दोबारा प्रयास करें।';

    return NextResponse.json({
      ok: true,
      reply,
      interactionId: interaction.id ?? null,
      model: 'gemini-4-hydrogen',
      audit,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini request failed.';
    return NextResponse.json(
      {
        ok: false,
        error: `AI Finance Guru temporarily unavailable: ${msg}`,
        audit,
      },
      { status: 502 }
    );
  }
}
