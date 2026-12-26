import { Component } from 'react'
import { t } from '../i18n'
import { Button, Empty } from './kit'

/** If a screen breaks, show a way out instead of a blank page. */
export default class ErrorBoundary extends Component {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch(error, info) { console.error(error, info?.componentStack) }
  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="center-screen">
        <Empty title={t('crash.title')} action={<Button variant="primary" onClick={() => window.location.reload()}>{t('crash.reload')}</Button>}>{t('crash.body')}</Empty>
      </div>
    )
  }
}
