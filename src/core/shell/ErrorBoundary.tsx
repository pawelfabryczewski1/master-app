import { Component, type ReactNode } from 'react';
import { t } from '../i18n';
import { EmptyState } from '../ui/EmptyState';

/** A page that breaks shows a way out instead of an empty screen. A new address (`resetKey`) tries again. */
export class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { failedAt?: string }> {
  state: { failedAt?: string } = {};
  static getDerivedStateFromError() { return { failedAt: '' }; }
  componentDidCatch() { this.setState({ failedAt: this.props.resetKey }); }
  componentDidUpdate() {
    if (this.state.failedAt && this.state.failedAt !== this.props.resetKey) this.setState({ failedAt: undefined });
  }
  render() {
    if (this.state.failedAt === undefined) return this.props.children;
    return (
      <div className="pt-safe" role="alert">
        <EmptyState page icon="warning" title={t.ui.broken} text={t.ui.brokenText} actions={[{ label: t.ui.reload, onClick: () => window.location.reload() }]} />
      </div>
    );
  }
}
