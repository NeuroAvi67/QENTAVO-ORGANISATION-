import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#060911] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0B1120] border border-slate-800 rounded-xl p-6 space-y-4">
            <h1 className="text-xl font-semibold text-white">Command Centre Recovery</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              An unexpected error interrupted this view. No persisted data was lost.
            </p>
            <div className="p-3 bg-[#060911] border border-slate-800 rounded-lg text-xs font-mono-tabular text-red-400 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
              }}
              className="px-4 py-2.5 text-sm font-medium bg-slate-200 text-slate-950 rounded-lg hover:bg-white transition-colors"
            >
              Restore Workspace View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
