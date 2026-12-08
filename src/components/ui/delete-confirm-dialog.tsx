'use client';

import * as React from 'react';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { AlertCircle, AlertTriangle, Trash2 } from 'lucide-react';

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  itemLabel?: string;
  confirmWord?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => Promise<void> | void;
}

export function DeleteConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  itemLabel,
  confirmWord = 'DELETE',
  busy = false,
  error = null,
  onConfirm,
}: DeleteConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <DeleteConfirmDialogInner
          key={`${title}-${itemLabel ?? ''}-${confirmWord}`}
          onOpenChange={onOpenChange}
          title={title}
          description={description}
          itemLabel={itemLabel}
          confirmWord={confirmWord}
          busy={busy}
          error={error}
          onConfirm={onConfirm}
        />
      )}
    </Dialog>
  );
}

function DeleteConfirmDialogInner({
  onOpenChange,
  title,
  description,
  itemLabel,
  confirmWord = 'DELETE',
  busy = false,
  error = null,
  onConfirm,
}: Omit<DeleteConfirmDialogProps, 'open'>) {
  const [typed, setTyped] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const normalizedTarget = confirmWord.trim().toUpperCase();
  const isMatched = typed.trim().toUpperCase() === normalizedTarget;
  const shownError = error || localError;

  async function handleConfirmSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isMatched || busy) {
      setLocalError(`Please type the exact spelling "${confirmWord}" to confirm.`);
      return;
    }
    setLocalError(null);
    await onConfirm();
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <div className="mb-1 flex items-center gap-2 text-rose-600">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <DialogTitle className="text-rose-900">{title}</DialogTitle>
        </div>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <form onSubmit={handleConfirmSubmit} className="space-y-4">
        {itemLabel && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
            {itemLabel}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="delete-confirm-spelling">
            Type{' '}
            <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold text-rose-700">
              {confirmWord}
            </code>{' '}
            to confirm delete
          </Label>
          <Input
            id="delete-confirm-spelling"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={`Type ${confirmWord}`}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            className="font-mono tracking-wider"
          />
          <p className="text-[11px] text-slate-500">
            Spelling match:{' '}
            <span className={isMatched ? 'font-bold text-emerald-600' : 'text-slate-500'}>
              {isMatched ? 'Matched' : `Enter exact word "${confirmWord}"`}
            </span>
          </p>
        </div>

        {shownError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{shownError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={!isMatched || busy}>
            <Trash2 className="h-4 w-4" />
            {busy ? 'Deleting...' : 'Confirm Delete'}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
