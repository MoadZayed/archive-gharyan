import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import PermanentDeleteDialog from "@/components/admin/PermanentDeleteDialog";

const ROLE_LABELS: Record<string, string> = {
  student: "طالب",
  professor: "أستاذ",
  moderator: "مشرف",
  admin: "مدير",
};

export interface PersonHardDeleteDialogProps {
  person: { id: number; fullName: string; role?: string } | null;
  onClose: () => void;
  onDeleted: () => void;
}

export default function PersonHardDeleteDialog({
  person,
  onClose,
  onDeleted,
}: PersonHardDeleteDialogProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const summaryQuery = trpc.admin.getPersonDeletionSummary.useQuery(
    { personId: person?.id ?? 1 },
    { enabled: Boolean(person?.id), retry: false }
  );

  const hardDeleteMutation = trpc.admin.hardDeletePerson.useMutation({
    onSuccess: (res) => {
      setErrorMessage(null);
      toast.success(
        res.deletedFilesCount > 0
          ? `تم الحذف النهائي للحساب و${res.deletedFilesCount} ملف مرتبط به بنجاح`
          : "تم الحذف النهائي للحساب وبياناته بنجاح"
      );
      onClose();
      onDeleted();
    },
    onError: (err) => {
      setErrorMessage(err.message || "تعذّر إتمام الحذف النهائي، يرجى المحاولة مرة أخرى.");
    },
  });

  const summary = summaryQuery.data;

  const impactItems = useMemo(() => {
    if (!summary) return [];
    const items: string[] = [
      `الحساب الشخصي (${ROLE_LABELS[summary.person.role] || summary.person.role}) وجلساته النشطة ورموز الاستعادة والوصول.`,
    ];
    const c = summary.counts;
    if (c.publicFilesCount > 0) {
      items.push(
        `ملفات الأرشيف العامة المشتركة المرفوعة بواسطته: ${c.publicFilesCount} ملف (ستُحذف سجلاتها ونسخها الفعلية من التخزين).`
      );
    }
    if (c.privateFilesCount > 0) {
      items.push(`الملفات الخاصة: ${c.privateFilesCount} ملف (السجلات والنسخ الفعلية في التخزين).`);
    }
    if (c.otherFilesCount > 0) {
      items.push(`ملفات معلّقة أو مرفوضة أو محذوفة مؤقتاً: ${c.otherFilesCount} ملف.`);
    }
    if (c.commentsCount > 0 || c.reviewsCount > 0 || c.votesCount > 0) {
      items.push(
        `التفاعلات: ${c.commentsCount} تعليق، ${c.reviewsCount} تقييم، ${c.votesCount} تصويت.`
      );
    }
    if (c.collectionsCount > 0 || c.favoritesCount > 0 || c.coursesCount > 0) {
      items.push(
        `المقررات والمجموعات: ${c.coursesCount} مادة مسجلة، ${c.collectionsCount} مجموعة، ${c.favoritesCount} مفضلة.`
      );
    }
    if (c.notificationsCount > 0 || c.apiKeysCount > 0 || c.announcementsCount > 0) {
      items.push(
        `سجلات تابعة أخرى: ${c.notificationsCount} إشعار، ${c.apiKeysCount} مفتاح API، ${c.announcementsCount} إعلان.`
      );
    }
    if (c.totalFilesCount === 0) {
      items.push("لا توجد ملفات مرفوعة مرتبطة بهذا الحساب في الأرشيف.");
    }
    return items;
  }, [summary]);

  const warningNote =
    summary && summary.counts.publicFilesCount > 0
      ? `تنبيه مهم: هذا الحساب يملك ${summary.counts.publicFilesCount} ملفاً عاماً في الأرشيف المشترك. إذا كنت تريد إيقاف الحساب مع إبقاء ملفاته متاحة للطلاب، استخدم «إخفاء مؤقتاً» بدلاً من الحذف النهائي.`
      : null;

  const extraConsentLabel =
    summary && summary.counts.totalFilesCount > 0
      ? `أؤكد أيضاً حذف جميع الملفات التابعة لهذا الحساب (${summary.counts.totalFilesCount} ملف) من قاعدة البيانات والتخزين نهائياً.`
      : null;

  const itemDisplayName = summary
    ? `${summary.person.fullName} (${
        summary.person.studentID ||
        (summary.person.teacherUsername ? `@${summary.person.teacherUsername}` : `ID #${summary.person.id}`)
      })`
    : person?.fullName || "";

  return (
    <PermanentDeleteDialog
      open={Boolean(person)}
      onOpenChange={(open) => {
        if (!open) {
          setErrorMessage(null);
          onClose();
        }
      }}
      title="تأكيد الحذف النهائي للحساب"
      itemName={itemDisplayName}
      description="قبل الحذف النهائي، راجع ملخص البيانات والملفات المرتبطة بهذا الحساب. لن تُحذف أي ملفات أرشيف مشتركة بصمت."
      impactItems={impactItems}
      warningNote={warningNote}
      extraConsentLabel={extraConsentLabel}
      blockedReason={
        summaryQuery.isError
          ? summaryQuery.error.message || "تعذّر تحميل ملخص بيانات الحساب"
          : summary && !summary.canDelete
            ? summary.blockReason
            : null
      }
      isLoadingSummary={summaryQuery.isLoading}
      isSubmitting={hardDeleteMutation.isPending}
      errorMessage={errorMessage}
      onConfirm={({ extraConsentChecked }) => {
        if (!person) return;
        setErrorMessage(null);
        hardDeleteMutation.mutate({
          personId: person.id,
          deleteOwnedFiles: Boolean(summary && summary.counts.totalFilesCount > 0 ? extraConsentChecked : false),
        });
      }}
    />
  );
}
