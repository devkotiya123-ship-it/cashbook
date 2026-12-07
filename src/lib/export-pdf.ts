'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatINRPlain, formatISTDate, formatISTDateTime, formatISTTime } from '@/lib/format';
import type { TransactionRecord } from '@/lib/types';

export function exportCashbookPDF(params: {
  bookName: string;
  periodLabel: string;
  totalIn: number;
  totalOut: number;
  categoryBreakdown: { name: string; amount: number; pct: number }[];
  transactions: TransactionRecord[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(16);
  doc.setTextColor(79, 70, 229);
  doc.text(params.bookName, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${params.periodLabel}   |   Generated (IST): ${formatISTDateTime(new Date())}`, 14, 25);

  // Summary block
  autoTable(doc, {
    startY: 30,
    head: [['Income (Cash In)', 'Expense (Cash Out)', 'Net Savings', 'Entries']],
    body: [
      [
        formatINRPlain(params.totalIn),
        formatINRPlain(params.totalOut),
        formatINRPlain(params.totalIn - params.totalOut),
        String(params.transactions.length),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229] },
    styles: { fontSize: 9 },
  });

  // Category Breakdown
  if (params.categoryBreakdown.length > 0) {
    const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 52;
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Expense by Category', 14, afterSummaryY + 8);

    autoTable(doc, {
      startY: afterSummaryY + 11,
      head: [['Category', 'Amount', 'Share %']],
      body: params.categoryBreakdown.map((c) => [
        c.name,
        formatINRPlain(c.amount),
        `${c.pct.toFixed(1)}%`,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 8.5 },
    });
  }

  // Transactions Ledger
  const afterCatY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Cashbook Ledger', 14, afterCatY + 8);

  autoTable(doc, {
    startY: afterCatY + 11,
    head: [['Date (IST)', 'Type', 'Details / Category', 'Account', 'Amount', 'By']],
    body: params.transactions.map((tx) => [
      `${formatISTDate(tx.occurred_at)}\n${formatISTTime(tx.occurred_at)}`,
      tx.type === 'cash_in' ? 'IN' : tx.type === 'cash_out' ? 'OUT' : 'XFER',
      tx.type === 'transfer'
        ? `${tx.account?.name ?? ''} -> ${tx.to_account?.name ?? ''}`
        : [tx.category?.name, tx.party?.name, tx.note].filter(Boolean).join(' · ') || '-',
      tx.account?.name ?? '-',
      formatINRPlain(tx.amount),
      tx.creator?.full_name ?? '-',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229] },
    styles: { fontSize: 8, cellPadding: 2 },
  });

  const fileSlug = params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`cashbook-report-${fileSlug}.pdf`);
}
