import React from 'react';
import { 
  Heart, Download, Eye, MessageCircle, Pencil, Trash2, 
  Flag, CheckCircle, Loader2, X, Share2, MoreHorizontal, Link
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface FileCardProps {
  file: any;
  user: any;
  viewMode: "grid" | "list";
  isOwner: boolean;
  setPreviewFile: (file: any) => void;
  incrementViews: (id: number) => void;
  toggleFavorite: (id: number) => void;
  setFileToEdit: (file: any) => void;
  setFileToDelete: (id: number) => void;
  reportFile: (id: number) => void;
  setFileDetailsToShow: (file: any) => void;
  handleDownload: (id: number, fileName: string) => void;
}

const FILE_TYPE_LABELS: Record<string, string> = {
  exam_mid: 'نصفي',
  exam_final: 'نهائي',
  summary: 'ملخص',
  curriculum: 'منهج',
};

function fileShareUrl(file: any) {
  const slug = String(file.fileName || "file")
    .replace(/\.[^.]+$/, "")
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90) || "file";
  return `${window.location.origin}/files?file=${file.id}-${encodeURIComponent(slug)}`;
}

async function copyFileShareUrl(file: any) {
  try {
    await navigator.clipboard.writeText(fileShareUrl(file));
    toast.success("تم نسخ رابط الملف الخاص من المنصة");
  } catch {
    toast.error("تعذّر نسخ الرابط. جرّب من موقع آمن أو انسخه من شريط العنوان.");
  }
}

const FileCardComponent: React.FC<FileCardProps> = ({
  file, user, viewMode, isOwner, setPreviewFile, incrementViews, toggleFavorite,
  setFileToEdit, setFileToDelete, reportFile, setFileDetailsToShow, handleDownload
}) => {
  return (
    <article
      className={`bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5 hover:border-primary hover:bg-white/[0.08] transition-all duration-200 cursor-pointer flex flex-col gap-3 ${viewMode === 'list' ? 'md:flex-row md:items-center' : ''}`}
      style={{ direction: 'rtl' }}
      onClick={() => {
        setPreviewFile(file);
        incrementViews(file.id);
      }}
    >
      {/* TOP ROW */}
      <div className="flex justify-between items-start gap-2">
        {/* File Type Badge + Status */}
        <div className="flex flex-col gap-1.5">
          <div className="px-2.5 py-1 rounded-md flex items-center gap-1.5 text-xs font-bold whitespace-nowrap" style={{ backgroundColor: 'rgba(66,109,114,0.12)', color: 'var(--accent-secondary)' }}>
            {FILE_TYPE_LABELS[file.fileType] || 'ملف'}
          </div>
          {isOwner && (
            <div className="mt-0.5" onClick={(e) => e.stopPropagation()}>
              {file.status === 'pending' && (
                <div className="px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-500 border border-orange-500/20 text-xs font-bold flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />قيد المراجعة
                </div>
              )}
              {file.status === 'approved' && (
                <div className="px-2.5 py-1 rounded-full bg-green-500/10 text-green-500 border border-green-500/20 text-xs font-bold flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5" />منشور
                </div>
              )}
              {file.status === 'rejected' && (
                <div className="group relative">
                  <div className="px-2.5 py-1 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 text-xs font-bold flex items-center gap-1.5 cursor-help">
                    <X className="w-3.5 h-3.5" />مرفوض
                  </div>
                  <div className="hidden group-hover:block absolute top-full right-0 mt-1 w-52 p-2.5 bg-red-950/90 border border-red-500/50 rounded-xl text-xs text-white z-20 shadow-xl leading-relaxed">
                    <strong>سبب الرفض:</strong> {file.rejectionReason || 'غير محدد'}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* More Options */}
        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 transition-all min-touch-target">
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="min-w-[160px] border"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
              align="end"
            >
              <DropdownMenuItem onClick={() => void copyFileShareUrl(file)} className="hover:bg-muted cursor-pointer gap-2.5 text-sm py-2.5">
                <Link className="w-4 h-4 flex-shrink-0" /> نسخ الرابط
              </DropdownMenuItem>
              {isOwner ? (
                <>
                  <DropdownMenuItem onClick={() => setFileToEdit(file)} className="hover:bg-muted cursor-pointer gap-2.5 text-sm py-2.5">
                    <Pencil className="w-4 h-4 flex-shrink-0" /> تعديل
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setFileToDelete(file.id)} className="hover:bg-muted cursor-pointer gap-2.5 text-destructive text-sm py-2.5">
                    <Trash2 className="w-4 h-4 flex-shrink-0" /> حذف
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onClick={() => reportFile(file.id)} className="hover:bg-muted cursor-pointer gap-2.5 text-sm py-2.5" style={{ color: "var(--accent-primary)" }}>
                  <Flag className="w-4 h-4 flex-shrink-0" /> إبلاغ
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setFileDetailsToShow(file)} className="hover:bg-muted cursor-pointer gap-2.5 text-sm py-2.5">
                <CheckCircle className="w-4 h-4 flex-shrink-0" /> التحقق
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* CONTENT */}
      <div className={`flex flex-col justify-center gap-1 ${viewMode === 'grid' ? '' : 'flex-1'}`}>
        <h3 className="text-white font-bold text-base leading-snug line-clamp-2">
          {file.subject}
        </h3>
        <p className="text-gray-400 text-sm mt-0.5 truncate leading-relaxed">
          {file.fileName}
        </p>
        {file.doctorName && (
          <p className="text-gray-500 text-xs truncate">
            د. {file.doctorName}
          </p>
        )}
      </div>

      {/* BOTTOM ROW */}
      <div className="flex justify-between items-center mt-auto pt-1 border-t border-white/5">
        {/* Stats */}
        <div className="flex gap-3 items-center">
          <div className="flex items-center gap-1.5 text-sm text-gray-400">
            <Eye className="w-4 h-4" />
            <span>{file.views || 0}</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-gray-400">
            <Download className="w-4 h-4" />
            <span>{file.downloads || 0}</span>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(file.id);
            }}
            className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-primary transition-colors min-touch-target"
          >
            <Heart className={`w-4 h-4 ${file.isFavorite ? "fill-primary text-primary" : ""}`} />
            <span className={file.isFavorite ? "text-primary" : ""}>{file.favoritesCount || 0}</span>
          </button>
          <div className="flex items-center gap-1.5 text-sm text-gray-400">
            <MessageCircle className="w-4 h-4" />
            <span>{file.comments?.length || 0}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-1.5">
          <button
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all"
            onClick={(e) => {
              e.stopPropagation();
              handleDownload(file.id, file.fileName);
            }}
            title="تحميل"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all"
            onClick={(e) => {
              e.stopPropagation();
              void copyFileShareUrl(file);
            }}
            title="مشاركة"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all"
            onClick={(e) => {
              e.stopPropagation();
              setFileDetailsToShow(file);
            }}
            title="التفاصيل"
          >
            <MessageCircle className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
};

export const FileCard = React.memo(FileCardComponent);
export default FileCard;
