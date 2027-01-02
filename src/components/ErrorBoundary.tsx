import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: unknown): State {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'Unexpected interface error.',
    };
  }

  componentDidCatch(err: unknown, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught UI error:', err, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const isArabic =
        typeof document !== 'undefined' &&
        (document.documentElement.dir === 'rtl' ||
          document.documentElement.lang.toLowerCase().startsWith('ar'));
      return (
        <div
          dir={isArabic ? 'rtl' : 'ltr'}
          className={`app-root ${isArabic ? 'arabic-text' : ''}`}
          style={{ paddingTop: 48 }}
        >
          <div className="card stack-md" role="alert" aria-live="assertive">
            <h1 className="section-title">
              {isArabic ? 'حدث خلل مؤقت في الواجهة' : 'Something slipped out of sync'}
            </h1>
            <p className="muted bidi-auto" dir="auto">{this.state.message}</p>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => this.setState({ hasError: false, message: '' })}
              >
                {isArabic ? 'المحاولة مرة أخرى' : 'Try Again'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.href = '/?view=home';
                }}
              >
                {isArabic ? 'إعادة تحميل الصفحة الرئيسية' : 'Reload Home Studio'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
