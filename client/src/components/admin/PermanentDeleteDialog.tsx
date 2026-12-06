import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface PermanentDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  itemName: string;
  description?: string;
  impactItems: string[];
  warningNote?: string | null;
  extraConsentLabel?: string | null;
  blockedReason?: string | null;
  isLoadingSummary?: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onConfirm: (options: { extraConsentChecked: boolean }) => void;
}

export default function PermanentDeleteDialog({
  open,
  onOpenChange,
  title = "تأكيد الحذف النهائي",
  itemName,
  description = "سيؤدي هذا الإجراء إلى مسح العنصر نهائياً ولا يمكن التراجع عنه.",
  impactItems,
  warningNote,
  extraConsentLabel,
  blockedReason,
  isLoadingSummary = false,
  isSubmitting = false,
  errorMessage,
  onConfirm,
}: PermanentDeleteDialogProps) {
  const [understood, setUnderstood] = useState(false);
  const [extraConsent, setExtraConsent] = useState(false);

  useEffect(() => {
    if (!open) {
      setUnderstood(false);
      setExtraConsent(false);
    }
  }, [open, itemName]);

  const requiresExtra = Boolean(extraConsentLabel);
  const canConfirm =
    !isLoadingSummary &&
    !isSubmitting &&
    !blockedReason &&
    understood &&
    (!requiresExtra || extraConsent);

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent
        dir="rtl"
        className="max-w-lg rounded-2xl border border-border bg-card p-6 text-foreground shadow-lg"
      >
        <DialogHeader className="space-y-2 text-right">
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{title}</span>
          </DialogTitle>
          <DialogDescription className="text-sm leading-6 text-muted-foreground">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground">العنصر المحدد للحذف النهائي</p>
            <p className="mt-1 break-words text-sm font-semibold text-foreground">{itemName}</p>
          </div>

          {isLoadingSummary ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>جارٍ فحص البيانات والملفات المرتبطة...</span>
            </div>
          ) : (
            <>
              {blockedReason ? (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
                >
                  {blockedReason}
                </div>
              ) : (
                <>
                  {impactItems.length > 0 && (
                    <div className="rounded-xl border border-border bg-background p-4">
                      <p className="mb-2 text-xs font-semibold text-foreground">ما الذي سيُحذف فعلياً:</p>
                      <ul className="list-disc space-y-1.5 pr-5 text-xs leading-6 text-muted-foreground">
                        {impactItems.map((line, idx) => (
                          <li key={idx}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {warningNote && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium leading-6 text-amber-800 dark:text-amber-200">
                      {warningNote}
                    </div>
                  )}

                  <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    {requiresExtra && (
                      <label className="flex cursor-pointer items-start gap-3 text-xs leading-6 text-foreground">
                        <Checkbox
                          checked={extraConsent}
                          onCheckedChange={(v) => setExtraConsent(Boolean(v))}
                          className="mt-1"
                        />
                        <span className="font-medium">{extraConsentLabel}</span>
                      </label>
                    )}

                    <label className="flex cursor-pointer items-start gap-3 text-xs leading-6 text-foreground">
                      <Checkbox
                        checked={understood}
                        onCheckedChange={(v) => setUnderstood(Boolean(v))}
                        className="mt-1"
                      />
                      <span className="font-medium">
                        أفهم أن هذا الإجراء حذف نهائي ولا يمكن التراجع عنه أو استعادة البيانات بعده.
                      </span>
                    </label>
                  </div>
                </>
              )}
            </>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-medium leading-6 text-destructive"
            >
              {errorMessage}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            type="button"
            variant="destructive"
            disabled={!canConfirm}
            onClick={() => onConfirm({ extraConsentChecked: extraConsent })}
            className="gap-2 rounded-xl font-semibold"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : errorMessage ? (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{errorMessage ? "إعادة محاولة الحذف النهائي" : "حذف نهائي"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
            className="rounded-xl"
          >
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
