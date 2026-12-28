import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { recordRuntimeError } from '../../utils/monitoring';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    recordRuntimeError(error, 'react_error_boundary');
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#FBF9F5] text-[#262522] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E8E5DF] rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200/70 text-[#C87552] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#262522] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#77736D] leading-relaxed mb-6">
              An unexpected error interrupted this screen. Reloading the page usually fixes it right away.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#C87552] hover:bg-[#B56442] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-white hover:bg-[#F5F3EE] text-[#262522] border border-[#E8E5DF] text-sm font-medium transition-colors cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Go Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
