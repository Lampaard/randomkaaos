import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Live-presentation safety net so an unexpected browser audio/MIDI/canvas error
 * never crashes the stage into a blank black screen.
 */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Unexpected runtime interruption.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ferroline stage error caught:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#090B0F] p-6 text-[#ECEFF4]">
          <div className="max-w-md space-y-4 rounded-2xl border border-[#282F3C] bg-[#11141A] p-6">
            <h1 className="font-display text-2xl font-semibold text-white">
              Stage recovery ready
            </h1>
            <p className="text-sm text-[#94A3B8]">
              An audio or graphics interruption was caught so your session stays recoverable.
            </p>
            <p className="rounded-lg bg-[#090B0F] p-3 font-mono text-xs text-[#FCA5A5]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-lg bg-[#E52521] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c81e1a]"
            >
              Restore Instrument
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
