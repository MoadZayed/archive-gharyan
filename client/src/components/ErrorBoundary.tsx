import { cn } from "@/lib/utils";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0d0d0f] flex items-center justify-center p-4 text-center">
          <div className="space-y-4">
            <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8 text-red-400" />
            </div>
            <h2 className="text-white text-xl font-bold">
              حدث خطأ غير متوقع
            </h2>
            <p className="text-gray-400 text-sm">
              يرجى تحديث الصفحة أو المحاولة مرة أخرى
            </p>
            <button
              onClick={() => window.location.reload()}
              className="bg-pink-600 hover:bg-pink-500 text-white px-6 py-2.5 rounded-xl font-medium transition-all shadow-lg shadow-pink-500/20">
              تحديث الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
